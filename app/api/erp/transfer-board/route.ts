import { NextRequest } from "next/server";
import { z } from "zod";
import { requireErpSession } from "@/lib/auth/session";
import { apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { isGlobalSession } from "@/lib/permissions/middleware";
import { isCountryLevelRole } from "@/lib/permissions/enterprise-roles";
import { withReadPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordNames } from "@/lib/i18n/localize-records";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { listBoardRows, viewerFacts } from "@/lib/transfer-board/board-service";
import type { BoardRow, BoardViewer } from "@/lib/transfer-board/model";

/**
 * Transfer Payment board (Purchase Booking transport payment, Local Purchase, Sales Booking, Local Sales).
 *   GET ?kind=purchase_booking|local_purchase|sales_booking|local_sales
 * Read only, scoped to the signed-in user. Names come back in the viewer's language.
 */
export const dynamic = "force-dynamic";

const Kind = z.enum(["purchase_booking", "local_purchase", "sales_booking", "local_sales"]);

/** Country / branch / user names in the viewer's language (business codes and amounts stay as stored). */
async function localizeNames(rows: BoardRow[], lang: SupportedLanguage) {
  if (lang === "en" || !rows.length) return rows;
  const uniq = (pick: (r: BoardRow) => [string, string]) => [...new Map(rows.map(pick).filter(([id]) => id).map(([id, name]) => [id, { id, name }])).values()];
  const [countries, branches, users] = await Promise.all([
    localizeRecordNames(uniq((r) => [r.countryId, r.countryName]), "countries", "name", lang),
    localizeRecordNames(uniq((r) => [r.branchId, r.branchName]), "city_branches", "name", lang),
    localizeRecordNames(uniq((r) => [r.userId, r.userName]).map((x) => ({ id: x.id, full_name: x.name })), "profiles", "full_name", lang),
  ]);
  const map = (list: { id: string; name: string }[]) => new Map(list.map((x) => [x.id, x.name]));
  const [c, b, u] = [map(countries), map(branches), new Map(users.map((x) => [x.id, x.full_name]))];
  return rows.map((r) => ({ ...r, countryName: c.get(r.countryId) || r.countryName, branchName: b.get(r.branchId) || r.branchName, userName: u.get(r.userId) || r.userName }));
}

export async function GET(req: NextRequest) {
  try {
    const session = await requireErpSession();
    const kind = Kind.parse(req.nextUrl.searchParams.get("kind"));
    authorizeApiScope(session, { resource: kind === "sales_booking" || kind === "local_sales" ? "sales" : "purchases", action: "read" });
    const lang = (await getRequestLanguage(z.enum(["en", "ur", "ar", "fa", "ps"]).optional().catch(undefined).parse(req.nextUrl.searchParams.get("lang") ?? undefined))) as SupportedLanguage;
    const viewer: BoardViewer = isGlobalSession(session) ? "super" : session.roles.some((r) => isCountryLevelRole(r)) ? "country" : "branch";
    const result = await withReadPg(async (sql) => ({ rows: await listBoardRows(sql, session, kind), me: await viewerFacts(sql, session) }));
    const rows = await localizeNames(result?.rows ?? [], lang);
    return apiOk({ kind, viewer, me: result?.me ?? null, rows });
  } catch (error) {
    return handleApiError(error);
  }
}
