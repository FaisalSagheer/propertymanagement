import { NextRequest, NextResponse } from "next/server";
import Lease from "@/models/Lease";
import { LeaseStatus, UserRole } from "@/types";
import mongoose from "mongoose";
import { withRoleAndDB } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth/require-permission";
import { staffCanAccessLease } from "@/lib/auth/payment-access";

/**
 * POST /api/leases/[id]/renew
 *
 * Staff only: it creates a new lease and marks the old one renewed. The caller
 * must be a signed-in admin, or a manager whose own properties include this
 * lease; an out-of-scope lease answers 404, the same as a missing one. A lease
 * can only be renewed once.
 */
export const POST = withRoleAndDB([UserRole.ADMIN, UserRole.MANAGER])(
  async (user, req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    try {
      const denied = requirePermission(user, "lease_create");
      if (denied) return denied;

      const { id } = await params;
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return NextResponse.json({ success: false, error: "Invalid lease ID" }, { status: 400 });
      }

      let body: Record<string, any> | null = null;
      try {
        const parsed = await req.json();
        body = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
      } catch {
        body = null;
      }
      if (!body) {
        return NextResponse.json(
          { success: false, error: "A JSON object body is required" },
          { status: 400 }
        );
      }
      const { newStartDate, newEndDate, newTerms, notes } = body;

      // 1. Find the existing lease, and make sure it is the caller's to renew
      const access = await staffCanAccessLease(user, id);
      const oldLease = access.ok ? await Lease.findById(id) : null;
      if (!oldLease) {
        return NextResponse.json({ success: false, error: "Lease not found" }, { status: 404 });
      }
      if (oldLease.status === LeaseStatus.RENEWED || oldLease.renewedLeaseId) {
        return NextResponse.json(
          { success: false, error: "This lease has already been renewed" },
          { status: 409 }
        );
      }

      // 2. Create the new lease object
      // Default start date is day after old end date
      const defaultStartDate = new Date(oldLease.endDate);
      defaultStartDate.setDate(defaultStartDate.getDate() + 1);

      const startDate = newStartDate ? new Date(newStartDate) : defaultStartDate;
      const endDate = new Date(newEndDate);
      if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
        return NextResponse.json(
          { success: false, error: "A valid new end date after the start date is required" },
          { status: 400 }
        );
      }

      const newLeaseData = {
        propertyId: oldLease.propertyId,
        unitId: oldLease.unitId,
        tenantId: oldLease.tenantId,
        startDate,
        endDate,
        status: LeaseStatus.DRAFT, // Start as draft for review/signing
        terms: {
          ...oldLease.terms,
          // Override with new terms if provided
          ...(newTerms && typeof newTerms === "object" ? newTerms : {}),
        },
        parentLeaseId: oldLease._id,
        paymentStatus: "pending",
        documents: [], // Don't copy signed docs
        renewalOptions: {
          available: true,
        },
        notes: notes || `Renewed from lease ${oldLease._id}`,
      };

      // 3. Save the new lease
      const newLease = await Lease.create(newLeaseData);

      // 4. Update the old lease
      // We mark it as RENEWED and link to the new lease
      oldLease.status = LeaseStatus.RENEWED;
      oldLease.renewedLeaseId = newLease._id as mongoose.Types.ObjectId;
      await oldLease.save();

      return NextResponse.json({
        success: true,
        message: "Lease renewed successfully",
        data: {
          oldLease,
          newLease,
        },
      });
    } catch (error: any) {
      console.error("Error renewing lease:", error);
      return NextResponse.json(
        { success: false, error: "Failed to renew lease" },
        { status: 500 }
      );
    }
  }
);
