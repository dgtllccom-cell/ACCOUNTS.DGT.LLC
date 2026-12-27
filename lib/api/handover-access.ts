import { authorizeApiScope } from "@/lib/api/scope-middleware";
import type { ErpSession } from "@/lib/auth/session";
import { sessionRecordSides } from "@/lib/api/tracking-access";
import { ErpPermissionError, hasRolePermission } from "@/lib/permissions/middleware";
import type { HandoverScope } from "@/lib/services/business-shipping-handover-service";

/** The reach of a login for the requests between Business and Shipping. */
export function handoverScope(session: ErpSession): HandoverScope {
  const global = session.isSuperAdmin || (session.roles ?? []).includes("super_admin_reports");
  return {
    isSuperAdmin: !!session.isSuperAdmin,
    isShippingScoped: !!session.isShippingScoped,
    countryIds: global ? null : (session.countryIds ?? []),
    countryBranchIds: global ? null : (session.countryBranchIds ?? []),
    cityBranchIds: global ? null : (session.cityBranchIds ?? []),
    clearingAgentIds: session.clearingAgentIds ?? [],
  };
}
/** No role holds a "write" right, so it is asked for as what it means: whoever may enter or change such a record. */
const either = (session: ErpSession, resource: string) => authorizeApiScope(session, { resource, action: hasRolePermission(session, resource, "create") ? "create" : "update" });
/** The business side sends a request about its own purchase or sale, and may take it back. */
export const maySend = (session: ErpSession, module: "purchase_orders" | "sales_orders" = "purchase_orders") => either(session, module === "sales_orders" ? "sales" : "purchases");
/** The shipping side answers it: the same right as entering a shipping record. A Business-only login never answers its own request. */
export function mayReceive(session: ErpSession) {
  either(session, "shipping_records");
  if (!sessionRecordSides(session).shipping) throw new ErpPermissionError("This request is answered by the Shipping & Clearing side.");
}
