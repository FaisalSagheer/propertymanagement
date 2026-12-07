/**
 * PropertyPro - Stripe Payment Method Detach API
 * Detach payment methods from customers
 *
 * Signed-in only. A tenant may detach only a payment method that is attached to
 * THEIR OWN Stripe customer; an admin may detach any. (This used to detach any
 * payment method id from any caller.)
 */

import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { withRoleAndDB } from "@/lib/api-utils";
import { customerOf, ownStripeIdentity } from "@/lib/auth/stripe-access";
import { UserRole } from "@/types";

export const POST = withRoleAndDB([UserRole.ADMIN, UserRole.TENANT])(
  async (user, _request: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    try {
      const paymentMethodId = (await params).id;

      // A tenant can only detach a method that sits on their own customer.
      if (user.role === UserRole.TENANT) {
        const own = await ownStripeIdentity(user.id);
        let existing;
        try {
          existing = await stripe.paymentMethods.retrieve(paymentMethodId);
        } catch (lookupError: any) {
          // An unknown id looks exactly like someone else's.
          if (lookupError?.code === "resource_missing") {
            return NextResponse.json({ error: "Not found" }, { status: 404 });
          }
          throw lookupError;
        }
        if (!own.customerId || customerOf(existing) !== own.customerId) {
          return NextResponse.json({ error: "Not found" }, { status: 404 });
        }
      }

      const paymentMethod = await stripe.paymentMethods.detach(paymentMethodId);

      return NextResponse.json({
        id: paymentMethod.id,
        type: paymentMethod.type,
        detached: true,
      });
    } catch (error) {
      console.error("Stripe payment method detach error:", error);

      if (error instanceof Stripe.errors.StripeError) {
        // An unknown payment method id looks the same as someone else's.
        const status = error.code === "resource_missing" ? 404 : 400;
        return NextResponse.json(
          { error: status === 404 ? "Not found" : error.message, type: error.type, code: error.code },
          { status }
        );
      }

      return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
  }
);
