import type { ErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { isClearingMenu } from "@/lib/permissions/clearing-menu";
import { isBusinessDomainOnly, isShippingDomainOnly } from "@/lib/permissions/shipping-explicit-gate";

export type TrackingDomain = "business" | "shipping" | "both";

/**
 * A Business-only login for tracking. A clearing agent whose assignment was saved without an operational domain falls back to
 * 'business' in the session; it is still a shipping login here, so it keeps its own shipments.
 */
export function isBusinessTrackingLogin(session: ErpSession): boolean {
  if (!isBusinessDomainOnly(session)) return false;
  return !session.isShippingScoped && !isClearingMenu(session) && !session.roles?.includes("agent_user");
}

/**
 * Which side's records a login may see. A clearing agent saved without a domain is a shipping login (see above); Super Admin and
 * the read-only network auditor (super_admin_reports) see both. Permissions and country / branch scope are checked separately.
 */
export function sessionRecordSides(session: ErpSession): { business: boolean; shipping: boolean } {
  if (session.isSuperAdmin || session.roles?.includes("super_admin_reports")) return { business: true, shipping: true };
  if (isShippingDomainOnly(session)) return { business: false, shipping: true };
  if (isBusinessDomainOnly(session)) return isBusinessTrackingLogin(session) ? { business: true, shipping: false } : { business: false, shipping: true };
  return { business: true, shipping: true };
}

/**
 * Shipping & Clearing records (customer orders, loadings, transit, customs) are refused to a Business-only login, exactly as the
 * route policy already refuses it their pages. Returns null when allowed: `const denied = shippingRecordsDenied(session); if (denied) return denied;`
 */
export function shippingRecordsDenied(session: ErpSession): Response | null {
  if (sessionRecordSides(session).shipping) return null;
  const message = "This is Shipping & Clearing data and your login belongs to the Business domain.";
  return Response.json({ ok: false, success: false, error: { code: "DOMAIN_FORBIDDEN", message } }, { status: 403 });
}

/** The requested domain, capped to the login's own: a one-domain login cannot ask for the other side's records. */
export function effectiveTrackingDomain(session: ErpSession, requested: string | null | undefined): TrackingDomain {
  if (isBusinessTrackingLogin(session)) return "business";
  if (isShippingDomainOnly(session)) return "shipping";
  return requested === "business" || requested === "shipping" ? requested : "both";
}

/**
 * Tracking reads one register, clearing_customer_orders (the shipping side's own entries; purchase / sales loadings are never in it).
 * The Business view is the part of it that came from a Business handover; the shipping view is the whole register.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function trackingDomainCondition(sql: any, domain: TrackingDomain, orderIdColumn: string) {
  return domain === "business"
    ? sql`EXISTS (SELECT 1 FROM public.business_shipping_handovers dh WHERE dh.shipping_request_id = ${sql.unsafe(orderIdColumn)} AND dh.deleted_at IS NULL)`
    : sql`TRUE`;
}

/**
 * Tracking is read through three existing pages (Shipping Line, Business cargo, Portal) whose route policy
 * accepts shipping_records:read, purchases:read or dashboard:read respectively. The API accepts exactly the
 * same set, so a login that cannot open a tracking page cannot call its data either. Row visibility is
 * still limited to the caller's country / branch scope inside the service.
 */
export function authorizeTrackingRead(session: ErpSession) {
  const attempts = [
    { resource: "shipping_records", action: "read" },
    { resource: "purchases", action: "read" },
    { resource: "dashboard", action: "read" },
  ];
  let firstError: unknown = null;
  for (const a of attempts) {
    try {
      authorizeApiScope(session, a);
      return;
    } catch (e) {
      firstError ??= e;
    }
  }
  throw firstError;
}

/** Recording a milestone changes the shipment's vessel / voyage / container / ETA: operational write access. */
export function authorizeTrackingWrite(session: ErpSession) {
  authorizeApiScope(session, { resource: "shipping_records", action: "update" });
}
