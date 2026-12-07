/**
 * PropertyPro - Payment Processing API
 *
 * Confirms a tenant's card payment and records it against the payment.
 *
 * SECURITY: this used to trust the browser. It had no login check, "simulated"
 * the card provider (a random 90% success), and then marked the payment PAID for
 * whatever amount the client sent, so anyone could mark any payment paid without
 * paying. Now:
 *   - the caller must be signed in: the tenant who owns the payment, or staff
 *     acting within their own properties (anyone else gets 404);
 *   - the Stripe PaymentIntent the server created for THIS payment must have
 *     actually succeeded: it is fetched from Stripe here, and its amount (not the
 *     client's) is what gets recorded;
 *   - repeating the call, or racing the Stripe webhook, is harmless.
 * Cash and other manual payments go through POST /api/payments/record instead.
 */

import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import mongoose from "mongoose";
import Stripe from "stripe";
import { connectToDatabase } from "@/lib/mongodb";
import { stripe } from "@/lib/stripe";
import { withRoleAndDB } from "@/lib/api-utils";
import { idOf, staffCanAccessPaymentDoc } from "@/lib/auth/payment-access";
import { UserRole } from "@/types";
import { triggerPaymentUpdate } from "../../stream/route";

const ALL = [UserRole.ADMIN, UserRole.MANAGER, UserRole.TENANT];

/**
 * The raw database handle. `connectToDatabase()` returns the Mongoose module, not
 * `{ db }`, so the old `const { db } = await connectToDatabase()` was `undefined`
 * and this route crashed on its first query.
 */
async function getDb() {
  await connectToDatabase();
  const db = mongoose.connection.db;
  if (!db) throw new Error("Database is not connected");
  return db;
}
const PAID = ["paid", "completed"];

const fail = (status: number, error: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ success: false, error, message: error, ...extra }, { status });

/** The owning tenant, or staff within their property scope. */
async function mayUse(user: { id: string; role: string; permissions?: string[] }, payment: any) {
  if (user.role === UserRole.TENANT) return idOf(payment.tenantId) === user.id;
  return staffCanAccessPaymentDoc(user, payment);
}

export const POST = withRoleAndDB(ALL)(
  async (user, request: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    try {
      const paymentId = (await params).id;
      if (!ObjectId.isValid(paymentId)) return fail(400, "Invalid payment ID");

      let body: Record<string, any> | null = null;
      try {
        const parsed = await request.json();
        body = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
      } catch {
        body = null;
      }
      const intentId = typeof body?.stripePaymentIntentId === "string" ? body.stripePaymentIntentId : "";
      if (!body || !intentId) return fail(400, "Missing required fields");

      const db = await getDb();
      const payment = await db.collection("payments").findOne({ _id: new ObjectId(paymentId) });
      // 404 for "not yours" as well as "not there".
      if (!payment || !(await mayUse(user, payment))) return fail(404, "Payment not found");

      // Only the intent this server created for this payment can settle it.
      if (!payment.stripePaymentIntentId || payment.stripePaymentIntentId !== intentId) {
        return fail(400, "That payment intent does not belong to this payment");
      }

      // Already settled (e.g. the Stripe webhook got there first): not an error.
      if (PAID.includes(payment.status)) {
        return NextResponse.json({
          success: true,
          alreadyProcessed: true,
          data: { payment, transaction: { id: payment.transactionId ?? intentId, amount: payment.paidAmount ?? payment.amountPaid, status: "completed" } },
        });
      }

      // Ask Stripe. Never take the client's word that it paid.
      let intent: Stripe.PaymentIntent;
      try {
        intent = await stripe.paymentIntents.retrieve(intentId);
      } catch (error) {
        console.error("[payments/process] Stripe lookup failed:", error);
        return fail(502, "Could not verify the payment with Stripe. Please try again.");
      }
      if (intent.metadata?.paymentId && intent.metadata.paymentId !== paymentId) {
        return fail(400, "That payment intent does not belong to this payment");
      }
      if (intent.status !== "succeeded") {
        return fail(409, "The payment has not completed yet", { stripeStatus: intent.status });
      }

      const amount = (intent.amount_received ?? intent.amount) / 100;
      const transactionId =
        typeof intent.latest_charge === "string" ? intent.latest_charge : intent.id;
      const card = (intent.payment_method_types ?? []).includes("card");

      // Conditional update: if a concurrent request or the webhook settled it
      // first, this matches nothing and we answer with their result.
      const result = await db.collection("payments").findOneAndUpdate(
        { _id: new ObjectId(paymentId), status: { $nin: PAID } },
        {
          $set: {
            status: "paid",
            paidAmount: amount,
            paidDate: new Date(),
            ...(card ? { paymentMethod: "credit_card" } : {}),
            paymentMethodId: typeof intent.payment_method === "string" ? intent.payment_method : undefined,
            transactionId,
            stripeChargeId: transactionId,
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after", includeResultMetadata: true }
      );
      const updated = result?.value;
      if (!updated) {
        const settled = await db.collection("payments").findOne({ _id: new ObjectId(paymentId) });
        return NextResponse.json({
          success: true,
          alreadyProcessed: true,
          data: { payment: settled, transaction: { id: transactionId, amount, status: "completed" } },
        });
      }

      if (payment.type === "rent" && payment.leaseId) {
        await updateLeasePaymentStatus(db, payment.leaseId, paymentId, amount);
      }

      triggerPaymentUpdate(updated);

      await db.collection("payment_logs").insertOne({
        paymentId: new ObjectId(paymentId),
        action: "payment_processed",
        amount,
        paymentMethod: card ? "credit_card" : undefined,
        transactionId,
        processedBy: user.id,
        timestamp: new Date(),
      });

      return NextResponse.json({
        success: true,
        data: { payment: updated, transaction: { id: transactionId, amount, status: "completed" } },
      });
    } catch (error) {
      console.error("[payments/process] error:", error);
      return fail(500, "Internal server error");
    }
  }
);

// Update lease payment status when a payment is processed
async function updateLeasePaymentStatus(
  db: any,
  leaseId: string,
  paymentId: string,
  amount: number
) {
  try {
    // Find the lease
    const lease = await db.collection("leases").findOne({
      _id: new ObjectId(leaseId),
    });

    if (!lease) {
      console.warn("Lease not found for payment update:", leaseId);
      return;
    }

    // Update lease payment history
    await db.collection("leases").updateOne(
      { _id: new ObjectId(leaseId) },
      {
        $push: {
          paymentHistory: {
            paymentId: new ObjectId(paymentId),
            paidDate: new Date(),
            amount,
            status: "paid",
          },
        },
        $set: {
          "status.lastPaymentDate": new Date(),
          updatedAt: new Date(),
        },
      }
    );


  } catch (error) {
    console.error("Error updating lease payment status:", error);
  }
}

// GET: processing status and log for one payment (same access rule as POST).
export const GET = withRoleAndDB(ALL)(
  async (user, _request: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    try {
      const paymentId = (await params).id;
      if (!ObjectId.isValid(paymentId)) return fail(400, "Invalid payment ID");

      const db = await getDb();
      const payment = await db.collection("payments").findOne({ _id: new ObjectId(paymentId) });
      if (!payment || !(await mayUse(user, payment))) return fail(404, "Payment not found");

      const logs = await db
        .collection("payment_logs")
        .find({ paymentId: new ObjectId(paymentId) })
        .sort({ timestamp: -1 })
        .limit(10)
        .toArray();

      return NextResponse.json({
        success: true,
        data: { payment, logs, canProcess: !PAID.includes(payment.status) },
      });
    } catch (error) {
      console.error("[payments/process] status error:", error);
      return fail(500, "Internal server error");
    }
  }
);
