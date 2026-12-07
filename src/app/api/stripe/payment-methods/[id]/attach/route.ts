/**
 * PropertyPro - Stripe Payment Method Attach API
 * Attach payment methods to customers
 *
 * Signed-in only. A tenant may attach a payment method only to THEIR OWN Stripe
 * customer; an admin may attach to any. (This used to take any customer id from
 * any caller.)
 */

import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { withRoleAndDB } from "@/lib/api-utils";
import { ownStripeIdentity } from "@/lib/auth/stripe-access";
import { UserRole } from "@/types";

export const POST = withRoleAndDB([UserRole.ADMIN, UserRole.TENANT])(
  async (user, request: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    try {
      const paymentMethodId = (await params).id;

      let body: Record<string, any> | null = null;
      try {
        const parsed = await request.json();
        body = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
      } catch {
        body = null;
      }
      const customer = typeof body?.customer === "string" ? body.customer : "";
      if (!customer) {
        return NextResponse.json({ error: "Customer ID is required" }, { status: 400 });
      }

      // A tenant can only attach to their own Stripe customer.
      if (user.role === UserRole.TENANT) {
        const own = await ownStripeIdentity(user.id);
        if (!own.customerId || own.customerId !== customer) {
          return NextResponse.json({ error: "Not found" }, { status: 404 });
        }
      }

      const paymentMethod = await stripe.paymentMethods.attach(paymentMethodId, {
        customer,
      });

      return NextResponse.json({
        id: paymentMethod.id,
        type: paymentMethod.type,
        customer: paymentMethod.customer,
        card: paymentMethod.card,
        billing_details: paymentMethod.billing_details,
      });
    } catch (error) {
      console.error("Stripe payment method attach error:", error);

      if (error instanceof Stripe.errors.StripeError) {
        return NextResponse.json(
          { error: error.message, type: error.type, code: error.code },
          { status: 400 }
        );
      }

      return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
  }
);
