import { NextRequest } from "next/server";
import { z } from "zod";
import { requireErpSession } from "@/lib/auth/session";
import { apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { isGlobalSession } from "@/lib/permissions/middleware";
import { isCountryLevelRole } from "@/lib/permissions/enterprise-roles";
import { withReadPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeNames } from "@/lib/transfer-board/localize";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { listBoardRows, viewerFacts } from "@/lib/transfer-board/board-service";
import type { BoardViewer } from "@/lib/transfer-board/model";

/**
 * Transfer Payment board (Purchase Booking transport payment, Local Purchase, Sales Booking, Local Sales).
 *   GET ?kind=purchase_booking|local_purchase|sales_booking|local_sales   (&all=1 adds the bills not transferred yet)
 * Read only, scoped to the signed-in user. Names come back in the viewer's language.
 */
export const dynamic = "force-dynamic";

const Kind = z.enum(["purchase_booking", "local_purchase", "sales_booking", "local_sales"]);

export async function GET(req: NextRequest) {
  try {
    const session = await requireErpSession();
    const kind = Kind.parse(req.nextUrl.searchParams.get("kind"));
    authorizeApiScope(session, { resource: kind === "sales_booking" || kind === "local_sales" ? "sales" : "purchases", action: "read" });
    const all = req.nextUrl.searchParams.get("all") === "1";
    const lang = (await getRequestLanguage(z.enum(["en", "ur", "ar", "fa", "ps"]).optional().catch(undefined).parse(req.nextUrl.searchParams.get("lang") ?? undefined))) as SupportedLanguage;
    const viewer: BoardViewer = isGlobalSession(session) ? "super" : session.roles.some((r) => isCountryLevelRole(r)) ? "country" : "branch";
    const result = await withReadPg(async (sql) => ({ rows: await listBoardRows(sql, session, kind, undefined, all), me: await viewerFacts(sql, session) }));
    const rows = await localizeNames(result?.rows ?? [], lang);
    return apiOk({ kind, viewer, me: result?.me ?? null, rows });
  } catch (error) {
    return handleApiError(error);
  }
}
