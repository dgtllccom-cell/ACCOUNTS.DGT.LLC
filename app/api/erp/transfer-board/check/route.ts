import { NextRequest } from "next/server";
import { z } from "zod";
import { requireErpSession } from "@/lib/auth/session";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withReadPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { localizeNames } from "@/lib/transfer-board/localize";
import { readBillCheck } from "@/lib/bill-check/service";

/**
 * Journal Bill Checking: one bill of a transfer page with its goods, loadings, posted entry and payments.
 *   GET ?kind=purchase_booking|local_purchase|sales_booking|local_sales&id=<bill id>
 * Read only, scoped to the signed-in user.
 */
export const dynamic = "force-dynamic";

const Query = z.object({ kind: z.enum(["purchase_booking", "local_purchase", "sales_booking", "local_sales"]), id: z.string().uuid() });

export async function GET(req: NextRequest) {
  try {
    const session = await requireErpSession();
    const { kind, id } = Query.parse({ kind: req.nextUrl.searchParams.get("kind"), id: req.nextUrl.searchParams.get("id") });
    authorizeApiScope(session, { resource: kind === "sales_booking" || kind === "local_sales" ? "sales" : "purchases", action: "read" });
    const check = await withReadPg((sql) => readBillCheck(sql, session, kind, id));
    if (check) [check.row] = await localizeNames([check.row], (await getRequestLanguage(req.nextUrl.searchParams.get("lang") ?? undefined)) as SupportedLanguage);
    return check ? apiOk({ check }, { headers: { "Cache-Control": "private, no-store" } }) : apiError("NOT_FOUND", "Bill not found", 404);
  } catch (error) {
    return handleApiError(error);
  }
}
