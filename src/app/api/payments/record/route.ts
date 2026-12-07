/**
 * PropertyPro - Payment Recording API
 * API endpoint for recording payments with automatic invoice linking
 */

import { NextRequest, NextResponse } from "next/server";
import { assertPaymentMethodEnabled } from "@/lib/payments/enabled-methods";
import { paymentInvoiceLinkingService } from "@/lib/services/payment-invoice-linking.service";
import { receiptGenerationService } from "@/lib/services/receipt-generation.service";
import {
  createSuccessResponse,
  createErrorResponse,
  handleApiError,
  withRoleAndDB,
} from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth/require-permission";
import {
  idOf,
  loadPaymentForStaff,
  staffCanAccessLease,
  staffCanAccessProperty,
  staffCanAccessTenant,
} from "@/lib/auth/payment-access";
import { Invoice } from "@/models";
import { UserRole } from "@/types";
import { Types } from "mongoose";

/**
 * Every handler here moves money records, so all four are staff-only (admin, or
 * a manager acting within their own properties). The tenant, lease, invoice and
 * payment ids in the request are each checked against the caller's property
 * scope BEFORE anything is recorded, applied or reversed, so knowing an id is
 * not enough. Out-of-scope ids answer 404, the same as a missing one.
 */
const STAFF = [UserRole.ADMIN, UserRole.MANAGER];
const NOT_FOUND = "Not found";

/** Reads a JSON object body, or null when it is missing, invalid or not an object. */
async function readJsonObject(request: NextRequest): Promise<Record<string, any> | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

/** A lease the caller may use for this tenant, or false. */
async function leaseOkForTenant(user: any, leaseId: string, tenantId: string): Promise<boolean> {
  const { ok, lease } = await staffCanAccessLease(user, leaseId);
  return ok && idOf(lease?.tenantId) === tenantId;
}

/** An invoice the caller may use for this tenant, or false. */
async function invoiceOkForTenant(user: any, invoiceId: string, tenantId: string): Promise<boolean> {
  const invoice: any = await Invoice.findById(invoiceId).select("tenantId propertyId").lean();
  if (!invoice || idOf(invoice.tenantId) !== tenantId) return false;
  return staffCanAccessProperty(user, invoice.propertyId);
}

// ============================================================================
// POST /api/payments/record - Record a new payment with invoice linking
// ============================================================================
export const POST = withRoleAndDB(STAFF)(async (user, request: NextRequest) => {
  try {
    const denied = requirePermission(user, "payment_processing");
    if (denied) return denied;

    const body = await readJsonObject(request);
    if (!body) return createErrorResponse("A JSON object body is required", 400);
    const {
      tenantId,
      leaseId,
      amount,
      paymentMethod,
      paymentDate = new Date(),
      notes,
      specificInvoiceId,
      transactionId,
    } = body;

    // Validate required fields
    if (!tenantId) {
      return createErrorResponse("Tenant ID is required", 400);
    }

    if (!amount || amount <= 0) {
      return createErrorResponse("Valid payment amount is required", 400);
    }

    if (!paymentMethod) {
      return createErrorResponse("Payment method is required", 400);
    }

    // Rent is cash-only. The selector already hides the other methods; this is
    // what makes it true for a request that bypasses the UI.
    const methodError = assertPaymentMethodEnabled(paymentMethod);
    if (methodError) {
      return createErrorResponse(methodError, 400);
    }

    // Validate tenant ID format
    if (!Types.ObjectId.isValid(tenantId)) {
      return createErrorResponse("Invalid tenant ID format", 400);
    }

    // Validate lease ID format if provided
    if (leaseId && !Types.ObjectId.isValid(leaseId)) {
      return createErrorResponse("Invalid lease ID format", 400);
    }

    // Validate specific invoice ID if provided
    if (specificInvoiceId && !Types.ObjectId.isValid(specificInvoiceId)) {
      return createErrorResponse("Invalid invoice ID format", 400);
    }

    // The tenant, the lease and any named invoice must all belong to this
    // caller's properties, and the lease and invoice must be this tenant's.
    if (!(await staffCanAccessTenant(user, tenantId))) {
      return createErrorResponse(NOT_FOUND, 404);
    }
    if (leaseId && !(await leaseOkForTenant(user, leaseId, tenantId))) {
      return createErrorResponse(NOT_FOUND, 404);
    }
    if (specificInvoiceId && !(await invoiceOkForTenant(user, specificInvoiceId, tenantId))) {
      return createErrorResponse(NOT_FOUND, 404);
    }

    // Record the payment and link to invoices
    const result = await paymentInvoiceLinkingService.recordManualPayment({
      tenantId,
      leaseId,
      amount: parseFloat(amount),
      paymentMethod,
      paymentDate: new Date(paymentDate),
      notes,
      specificInvoiceId,
    });

    if (!result.success) {
      return createErrorResponse(
        `Payment recording failed: ${result.errors.join(", ")}`,
        400
      );
    }

    // Generate receipt automatically
    let receiptResult = null;
    try {
      receiptResult = await receiptGenerationService.generateReceiptForPayment(
        result.paymentId,
        true // Auto-email receipt
      );
    } catch (error) {
      console.error("Failed to generate receipt:", error);
      // Don't fail the payment if receipt generation fails
    }

    // Get updated payment allocation for the tenant
    const allocation = await paymentInvoiceLinkingService.getPaymentAllocation(
      tenantId,
      leaseId
    );

    return createSuccessResponse(
      {
        payment: {
          id: result.paymentId,
          amount: amount,
          amountApplied: result.totalAmountApplied,
          remainingAmount: result.remainingPaymentAmount,
        },
        invoiceApplications: result.applicationsApplied,
        receipt: receiptResult?.success
          ? {
              receiptId: receiptResult.receiptId,
              receiptNumber: receiptResult.receiptNumber,
              emailSent: receiptResult.emailSent,
            }
          : null,
        tenantBalance: {
          totalOutstanding: allocation.totalOutstanding,
          invoiceCount: allocation.invoices.length,
        },
        warnings: result.errors.length > 0 ? result.errors : undefined,
      },
      "Payment recorded and applied to invoices successfully",
      201
    );
  } catch (error) {
    return handleApiError(error, "Failed to record payment");
  }
});

// ============================================================================
// GET /api/payments/record - Get payment allocation preview
// ============================================================================
export const GET = withRoleAndDB(STAFF)(async (user, request: NextRequest) => {
  try {
    const denied = requirePermission(user, "payment_history");
    if (denied) return denied;

    const { searchParams } = new URL(request.url);
    const tenantId = searchParams.get("tenantId");
    const leaseId = searchParams.get("leaseId");
    const amount = searchParams.get("amount");

    if (!tenantId) {
      return createErrorResponse("Tenant ID is required", 400);
    }

    if (!Types.ObjectId.isValid(tenantId)) {
      return createErrorResponse("Invalid tenant ID format", 400);
    }

    if (leaseId && !Types.ObjectId.isValid(leaseId)) {
      return createErrorResponse("Invalid lease ID format", 400);
    }
    if (!(await staffCanAccessTenant(user, tenantId))) {
      return createErrorResponse(NOT_FOUND, 404);
    }
    if (leaseId && !(await leaseOkForTenant(user, leaseId, tenantId))) {
      return createErrorResponse(NOT_FOUND, 404);
    }

    // Get current payment allocation
    const allocation = await paymentInvoiceLinkingService.getPaymentAllocation(
      tenantId,
      leaseId || undefined
    );

    // If amount is provided, calculate how it would be applied
    let paymentPreview = null;
    if (amount && parseFloat(amount) > 0) {
      const paymentAmount = parseFloat(amount);
      let remainingAmount = paymentAmount;
      const applications = [];

      for (const invoice of allocation.invoices) {
        if (remainingAmount <= 0) break;

        const amountToApply = Math.min(
          remainingAmount,
          invoice.balanceRemaining
        );
        applications.push({
          invoiceId: invoice.invoiceId,
          invoiceNumber: invoice.invoiceNumber,
          dueDate: invoice.dueDate,
          currentBalance: invoice.balanceRemaining,
          amountToApply,
          newBalance: invoice.balanceRemaining - amountToApply,
          willBePaid: invoice.balanceRemaining - amountToApply === 0,
        });

        remainingAmount -= amountToApply;
      }

      paymentPreview = {
        paymentAmount,
        totalApplied: paymentAmount - remainingAmount,
        remainingAmount,
        applications,
      };
    }

    return createSuccessResponse(
      {
        tenantId,
        leaseId,
        currentAllocation: allocation,
        paymentPreview,
      },
      "Payment allocation retrieved successfully"
    );
  } catch (error) {
    return handleApiError(error, "Failed to get payment allocation");
  }
});

// ============================================================================
// PATCH /api/payments/record - Apply existing payment to invoices
// ============================================================================
export const PATCH = withRoleAndDB(STAFF)(async (user, request: NextRequest) => {
  try {
    const denied = requirePermission(user, "payment_processing");
    if (denied) return denied;

    const body = await readJsonObject(request);
    if (!body) return createErrorResponse("A JSON object body is required", 400);
    const { paymentId, tenantId, amount, leaseId } = body;

    // Validate required fields
    if (!paymentId) {
      return createErrorResponse("Payment ID is required", 400);
    }

    if (!tenantId) {
      return createErrorResponse("Tenant ID is required", 400);
    }

    if (!amount || amount <= 0) {
      return createErrorResponse("Valid payment amount is required", 400);
    }

    // Validate ID formats
    if (!Types.ObjectId.isValid(paymentId)) {
      return createErrorResponse("Invalid payment ID format", 400);
    }

    if (!Types.ObjectId.isValid(tenantId)) {
      return createErrorResponse("Invalid tenant ID format", 400);
    }

    // The payment must be in the caller's properties AND be this tenant's.
    const { ok, payment } = await loadPaymentForStaff(user, paymentId);
    if (!ok || idOf(payment?.tenantId) !== String(tenantId)) {
      return createErrorResponse(NOT_FOUND, 404);
    }
    if (leaseId && !(await leaseOkForTenant(user, String(leaseId), String(tenantId)))) {
      return createErrorResponse(NOT_FOUND, 404);
    }

    // Apply payment to invoices
    const result = await paymentInvoiceLinkingService.applyPaymentToInvoices(
      paymentId,
      tenantId,
      parseFloat(amount),
      leaseId
    );

    if (!result.success) {
      return createErrorResponse(
        `Payment application failed: ${result.errors.join(", ")}`,
        400
      );
    }

    return createSuccessResponse(
      {
        paymentId: result.paymentId,
        totalAmountApplied: result.totalAmountApplied,
        remainingAmount: result.remainingPaymentAmount,
        invoiceApplications: result.applicationsApplied,
        warnings: result.errors.length > 0 ? result.errors : undefined,
      },
      "Payment applied to invoices successfully"
    );
  } catch (error) {
    return handleApiError(error, "Failed to apply payment to invoices");
  }
});

// ============================================================================
// DELETE /api/payments/record - Reverse payment application
// ============================================================================
export const DELETE = withRoleAndDB(STAFF)(async (user, request: NextRequest) => {
  try {
    const denied = requirePermission(user, "payment_processing");
    if (denied) return denied;

    const { searchParams } = new URL(request.url);
    const paymentId = searchParams.get("paymentId");

    if (!paymentId) {
      return createErrorResponse("Payment ID is required", 400);
    }

    if (!Types.ObjectId.isValid(paymentId)) {
      return createErrorResponse("Invalid payment ID format", 400);
    }

    // Reversing a payment changes invoice balances: only for payments in the
    // caller's own properties.
    const { ok } = await loadPaymentForStaff(user, paymentId);
    if (!ok) return createErrorResponse(NOT_FOUND, 404);

    // Reverse the payment application
    const result = await paymentInvoiceLinkingService.reversePaymentApplication(
      paymentId
    );

    if (!result.success) {
      return createErrorResponse(
        `Payment reversal failed: ${result.errors.join(", ")}`,
        400
      );
    }

    return createSuccessResponse(
      {
        paymentId,
        reversedAmount: result.reversedAmount,
        affectedInvoices: result.affectedInvoices,
        warnings: result.errors.length > 0 ? result.errors : undefined,
      },
      "Payment application reversed successfully"
    );
  } catch (error) {
    return handleApiError(error, "Failed to reverse payment application");
  }
});
