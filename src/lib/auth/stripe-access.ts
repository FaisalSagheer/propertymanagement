/**
 * PropertyPro - Who may touch which Stripe customer
 *
 * The Stripe card routes take a raw Stripe customer id (`cus_...`) or payment
 * method id (`pm_...`) from the client. Stripe itself does not know which of our
 * users a customer belongs to, so ownership is decided here: a tenant may only
 * use the Stripe customer saved on their own Tenant profile; an admin may use
 * any. Everyone else is refused.
 */

import { Tenant } from "@/models";

export interface OwnStripeIdentity {
  /** The ids that identify this tenant: their user id and Tenant profile id. */
  identifiers: Set<string>;
  /** Their Stripe customer id (`cus_...`), if they have one. */
  customerId: string | null;
}

export async function ownStripeIdentity(userId: string): Promise<OwnStripeIdentity> {
  const tenant: any = await Tenant.findOne({ userId })
    .select("_id stripeCustomerId")
    .lean();
  const identifiers = new Set<string>([userId]);
  if (tenant?._id) identifiers.add(String(tenant._id));
  const customerId: string | null = tenant?.stripeCustomerId || null;
  if (customerId) identifiers.add(customerId);
  return { identifiers, customerId };
}

/** The Stripe customer id on a payment method (it may be an id or an object). */
export function customerOf(paymentMethod: { customer?: unknown } | null | undefined): string | null {
  const c = paymentMethod?.customer as any;
  if (!c) return null;
  return typeof c === "string" ? c : c.id ?? null;
}
