import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { hasRolePermission } from "@/lib/permissions/middleware";
import { shippingAccountingDenied } from "@/lib/permissions/shipping-explicit-gate";
import { waitingBills } from "@/lib/services/clearing-order-flow-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Shipping & Clearing bills transferred to the Roznamcha and not posted yet, of the login's own branches. A login without shipping rights gets an empty list, so its Roznamcha stays as it is. */
export async function GET() {
  try {
    const session = await requireErpSession();
    if (shippingAccountingDenied(session) || !hasRolePermission(session, "shipping_records", "read")) return apiOk({ waiting: [] });
    return apiOk({ waiting: await waitingBills(session) });
  } catch (error) {
    return handleApiError(error);
  }
}
