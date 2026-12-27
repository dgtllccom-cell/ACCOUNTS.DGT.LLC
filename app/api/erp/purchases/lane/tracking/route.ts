import { NextRequest } from "next/server";
import { z } from "zod";
import { requireErpSession } from "@/lib/auth/session";
import { assertNotShippingOnly } from "@/lib/permissions/shipping-explicit-gate";
import { ErpPermissionError } from "@/lib/permissions/middleware";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { listBusinessTracking, readBusinessTracking, trackingReaders } from "@/lib/services/business-tracking-service";
import { getRequestLanguage } from "@/lib/i18n/server";
export const dynamic = "force-dynamic";
const query = z.object({ id: z.string().uuid().optional(), line: z.string().regex(/^[a-z]+:[0-9a-f-]{36}(:.{1,80})?$/i).optional(), q: z.string().trim().max(200).optional() });
/** Business tracking, read only. `q` searches the list; `line` (or `id`, a load of the P/S lane) opens one load with its messages. */
export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    // purchase_logistics is a shared operational permission, so the domain has to be checked here: loads are Business data
    assertNotShippingOnly(session, "Business load tracking");
    const who = trackingReaders(session);
    if (!who.buy && !who.sales) throw new ErpPermissionError("Missing permission: purchase_logistics:read");
    void await getRequestLanguage(request.nextUrl.searchParams.get("lang")); // Names, codes, dates and quantities only: the page words them.
    const input = query.parse(Object.fromEntries(request.nextUrl.searchParams));
    if (!input.id && !input.line) return apiOk(await listBusinessTracking(session, { q: input.q }));
    const open = await readBusinessTracking(session, { line: input.line, laneId: input.id });
    return open ? apiOk(open) : apiError("NOT_FOUND", "Load not found in your scope.", 404);
  } catch (error) { return handleApiError(error); }
}
