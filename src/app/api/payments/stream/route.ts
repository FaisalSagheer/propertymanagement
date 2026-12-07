/**
 * PropertyPro - Real-time Payment Updates API
 * Server-Sent Events endpoint for real-time payment status updates
 *
 * SECURITY. This used to be open to anyone, ignored the filters it was given,
 * and sent every payment event to every connected client (so a stranger could
 * watch every tenant's payments), plus random fake "paid / overdue" events every
 * ten seconds. Now:
 *   - the caller must be signed in;
 *   - each event is delivered only to people entitled to that payment: the
 *     tenant it belongs to, an admin, or a manager whose own properties include
 *     it (their property scope is read once, when they connect);
 *   - the fake updates are gone: only real events, pushed by the code that
 *     changes payments (triggerPaymentUpdate / Created / Deleted below);
 *   - a signed-in user may hold at most MAX_PER_USER streams open, and the server
 *     at most MAX_TOTAL, so connections cannot be used to exhaust it.
 *
 * NOTE: connections live in this process's memory. On a serverless host each
 * instance has its own set, so an event only reaches clients connected to the
 * instance that handled the change. For reliable delivery use a shared channel
 * (Redis pub/sub or similar) instead.
 */

import { NextRequest, NextResponse } from "next/server";
import { withRoleAndDB } from "@/lib/api-utils";
import { accessiblePropertyIds } from "@/lib/auth/property-scope";
import { idOf } from "@/lib/auth/payment-access";
import { UserRole } from "@/types";

const MAX_PER_USER = 5;
const MAX_TOTAL = 500;
const HEARTBEAT_MS = 25_000;

// A response body carries bytes, not strings: enqueueing a string makes the
// stream throw as soon as anything reads it.
const encoder = new TextEncoder();
const send = (c: ReadableStreamDefaultController<Uint8Array>, text: string) =>
  c.enqueue(encoder.encode(text));

interface Connection {
  controller: ReadableStreamDefaultController<Uint8Array>;
  userId: string;
  role: string;
  /** null = no property restriction (admin, or `property_view_all`). */
  propertyIds: Set<string> | null;
  /** Optional narrowing the client asked for; it can only reduce what it gets. */
  filters: { tenantId?: string; leaseId?: string; propertyId?: string };
}

const connections = new Map<string, Connection>();
let heartbeat: NodeJS.Timeout | null = null;

export const GET = withRoleAndDB([UserRole.ADMIN, UserRole.MANAGER, UserRole.TENANT])(
  async (user, request: NextRequest) => {
    const { searchParams } = new URL(request.url);
    const filters = {
      tenantId: searchParams.get("tenantId") || undefined,
      leaseId: searchParams.get("leaseId") || undefined,
      propertyId: searchParams.get("propertyId") || undefined,
    };

    // Cap open streams.
    let mine = 0;
    for (const c of connections.values()) if (c.userId === user.id) mine++;
    if (mine >= MAX_PER_USER || connections.size >= MAX_TOTAL) {
      return NextResponse.json(
        { success: false, error: "Too many open connections" },
        { status: 429, headers: { "Retry-After": "30" } }
      );
    }

    // A manager sees events only for their own properties; resolved once here.
    let propertyIds: Set<string> | null = null;
    if (user.role === UserRole.MANAGER) {
      const ids = await accessiblePropertyIds(user);
      propertyIds = ids === null ? null : new Set(ids);
    }

    const connectionId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        connections.set(connectionId, {
          controller,
          userId: user.id,
          role: user.role,
          propertyIds,
          filters,
        });
        send(
          controller,
          `data: ${JSON.stringify({
            type: "connection_established",
            timestamp: new Date().toISOString(),
            connectionId,
          })}\n\n`
        );
        startHeartbeat();
      },
      cancel() {
        connections.delete(connectionId);
        if (connections.size === 0) stopHeartbeat();
      },
    });

    return new NextResponse(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  }
);

/** A comment line every 25 s so idle connections are not dropped by proxies. */
function startHeartbeat() {
  if (heartbeat) return;
  heartbeat = setInterval(() => {
    for (const [id, c] of connections.entries()) {
      try {
        send(c.controller, ": keep-alive\n\n");
      } catch {
        connections.delete(id);
      }
    }
    if (connections.size === 0) stopHeartbeat();
  }, HEARTBEAT_MS);
}

function stopHeartbeat() {
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
}

/** Whether this connection may see an event about this payment. */
function canReceive(conn: Connection, payment: any): boolean {
  if (!payment) return false;
  const tenantId = idOf(payment.tenantId);
  const propertyId = idOf(payment.propertyId);
  const leaseId = idOf(payment.leaseId);

  // The client's own narrowing filters can only remove events.
  const f = conn.filters;
  if (f.tenantId && f.tenantId !== tenantId) return false;
  if (f.propertyId && f.propertyId !== propertyId) return false;
  if (f.leaseId && f.leaseId !== leaseId) return false;

  if (conn.role === UserRole.ADMIN) return true;
  if (conn.role === UserRole.TENANT) return tenantId !== "" && tenantId === conn.userId;
  if (conn.role === UserRole.MANAGER) {
    if (conn.propertyIds === null) return true;
    return propertyId !== "" && conn.propertyIds.has(propertyId);
  }
  return false;
}

/** Sends to each connection that is entitled to the payment, and no one else. */
function broadcastUpdate(update: { payment?: unknown }) {
  const message = `data: ${JSON.stringify(update)}\n\n`;
  for (const [id, conn] of connections.entries()) {
    if (!canReceive(conn, update.payment)) continue;
    try {
      send(conn.controller, message);
    } catch {
      connections.delete(id);
    }
  }
}

// Called by the code that changes payments (payment processing, the Stripe webhook).
export function triggerPaymentUpdate(paymentData: any) {
  broadcastUpdate({
    type: "payment_status_change",
    payment: paymentData,
    timestamp: new Date().toISOString(),
  } as any);
}

export function triggerPaymentCreated(paymentData: any) {
  broadcastUpdate({
    type: "payment_created",
    payment: paymentData,
    timestamp: new Date().toISOString(),
  } as any);
}

export function triggerPaymentDeleted(paymentData: any) {
  broadcastUpdate({
    type: "payment_deleted",
    payment: paymentData,
    timestamp: new Date().toISOString(),
  } as any);
}
