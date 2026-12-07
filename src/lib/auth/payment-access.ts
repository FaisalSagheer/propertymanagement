/**
 * PropertyPro - Access checks for money routes
 *
 * Who may touch a tenant's payments, lease or ledger?
 *
 *   admin    everything
 *   manager  only what belongs to a property they own or are assigned to
 *            (the same scope the property routes use, see property-scope.ts),
 *            or hold `property_view_all` for
 *   tenant   only their own records (checked by the route: `id === user.id`)
 *
 * Every helper answers "yes" or "no". A route should answer a "no" with 404, not
 * 403, so an out-of-scope id looks the same as one that does not exist.
 *
 * These look up the PARENT PROPERTY of the record rather than trusting an id the
 * client sent, so a manager cannot reach another landlord's tenant by passing a
 * lease or payment id they happen to know.
 */

import { Types } from "mongoose";
import { Invoice, Lease, Payment } from "@/models";
import { UserRole } from "@/types";
import {
  accessiblePropertyIds,
  canAccessProperty,
  canViewAllProperties,
} from "@/lib/auth/property-scope";

export interface Actor {
  id: string;
  role: UserRole | string;
  permissions?: string[];
}

/** A plain id string from an ObjectId, a string, or a populated document. */
export const idOf = (v: unknown): string => {
  if (!v) return "";
  if (typeof v === "string") return v;
  const o = v as { _id?: unknown };
  return String(o._id ?? v);
};

export const isStaff = (u: Actor) =>
  u.role === UserRole.ADMIN || u.role === UserRole.MANAGER;

/** Admins always; managers only inside their property scope. */
export async function staffCanAccessProperty(
  user: Actor,
  propertyId: unknown
): Promise<boolean> {
  const id = idOf(propertyId);
  if (!isStaff(user) || !Types.ObjectId.isValid(id)) return false;
  if (user.role === UserRole.ADMIN) return true;
  return canAccessProperty(user as never, id);
}

/** Loads the lease and checks its property is in scope. */
export async function staffCanAccessLease(
  user: Actor,
  leaseId: unknown
): Promise<{ ok: boolean; lease: any | null }> {
  const id = idOf(leaseId);
  if (!Types.ObjectId.isValid(id)) return { ok: false, lease: null };
  const lease: any = await Lease.findById(id)
    .select("propertyId tenantId status endDate")
    .lean();
  if (!lease) return { ok: false, lease: null };
  return { ok: await staffCanAccessProperty(user, lease.propertyId), lease };
}

/**
 * A manager may act for a tenant who rents (or has been invoiced) in one of
 * their properties. A tenant with no lease or invoice in scope is out of reach.
 */
export async function staffCanAccessTenant(
  user: Actor,
  tenantUserId: unknown
): Promise<boolean> {
  const id = idOf(tenantUserId);
  if (!isStaff(user) || !Types.ObjectId.isValid(id)) return false;
  if (user.role === UserRole.ADMIN || canViewAllProperties(user as never)) {
    return true;
  }
  const ids = await accessiblePropertyIds(user as never);
  if (ids === null) return true; // unrestricted
  if (ids.length === 0) return false;
  const properties = ids.map((p) => new Types.ObjectId(p));
  const [lease, invoice] = await Promise.all([
    Lease.exists({ tenantId: id, propertyId: { $in: properties } }),
    Invoice.exists({ tenantId: id, propertyId: { $in: properties } }),
  ]);
  return Boolean(lease || invoice);
}

/**
 * Whether staff may act on a payment, from the payment document itself. Falls
 * back to its lease's property when the payment carries none; a payment with no
 * property link at all is admin-only.
 */
export async function staffCanAccessPaymentDoc(
  user: Actor,
  payment: { propertyId?: unknown; leaseId?: unknown } | null | undefined
): Promise<boolean> {
  if (!payment || !isStaff(user)) return false;
  if (user.role === UserRole.ADMIN) return true;
  if (payment.propertyId) return staffCanAccessProperty(user, payment.propertyId);
  if (payment.leaseId) return (await staffCanAccessLease(user, payment.leaseId)).ok;
  return false;
}

/** Loads a payment by id and checks staff scope in one step. */
export async function loadPaymentForStaff(
  user: Actor,
  paymentId: unknown
): Promise<{ ok: boolean; payment: any | null }> {
  const id = idOf(paymentId);
  if (!Types.ObjectId.isValid(id)) return { ok: false, payment: null };
  const payment: any = await Payment.findById(id)
    .select("tenantId propertyId leaseId invoiceId")
    .lean();
  if (!payment) return { ok: false, payment: null };
  return { ok: await staffCanAccessPaymentDoc(user, payment), payment };
}
