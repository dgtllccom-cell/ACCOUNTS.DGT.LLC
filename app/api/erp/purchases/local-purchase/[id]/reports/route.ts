export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError, ApiClientError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { writeRecordChangeHistory } from "@/lib/api/record-change-history";
import { withLocalPg } from "@/lib/db/local-postgres";
import { LP_REPORT_KEYS, MAX_REPORT_LENGTH, readReports, readReportTranslations, type LpReports } from "@/lib/purchases/local-purchase-wizard";
import { canCorrectPostedLocalPurchase } from "@/lib/services/local-purchase-correction";

/**
 * Save the four bill REPORTS of a Local Purchase (loading / payment / goods / final) — text plus its
 * other-language versions — and nothing else. Reports are display text: no amount, account, stock or
 * Roznamcha line is read or written, so a posted bill's reports are updated here without the
 * posted-bill correction (which re-writes the whole row and its ledger lines). Owner rule 31-Dec-2026:
 * every report reads A-to-Z in the selected language.
 */
const text = z.string().max(MAX_REPORT_LENGTH);
const reportSchema = z.object({
  text,
  translations: z.object({ ur: text.optional(), ar: text.optional(), fa: text.optional(), ps: text.optional() }).optional(),
});
const bodySchema = z.object({
  expectedUpdatedAt: z.string().datetime({ offset: true }),
  reports: z.object({
    loading: reportSchema.optional(), payment: reportSchema.optional(), goods: reportSchema.optional(), final: reportSchema.optional(),
  }).refine((r) => Object.keys(r).length > 0, "Send at least one report."),
});

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) throw new ApiClientError("Invalid bill id", { status: 400, code: "VALIDATION_ERROR" });
    const body = bodySchema.parse(await request.json());
    const savedBy = session.fullName || session.email || null;

    const result = await withLocalPg((sql) => sql.begin(async (tx) => {
      const [before] = await tx`
        select id, status, country_id, country_branch_id, city_branch_id, loading_details, updated_at
        from public.local_purchases where id = ${id}::uuid and deleted_at is null for update`;
      if (!before) throw new ApiClientError("Local purchase record not found", { status: 404, code: "NOT_FOUND" });
      authorizeApiScope(session, {
        resource: "purchases", action: "update", countryId: before.country_id,
        countryBranchId: before.country_branch_id, cityBranchId: before.city_branch_id ?? null,
      });
      const draft = String(before.status || "draft").toLowerCase() === "draft";
      if (!draft && !canCorrectPostedLocalPurchase(session)) {
        throw new ApiClientError("Only a Super Admin or the Country Admin can change the reports of a posted bill.", { status: 403, code: "FORBIDDEN" });
      }
      const [version] = await tx`
        select date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', ${body.expectedUpdatedAt}::timestamptz) as same
        from public.local_purchases where id = ${id}::uuid`;
      if (!version?.same) throw new ApiClientError("This bill changed after it was opened. Reload it and try again.", { status: 409, code: "LP_CHANGED" });

      const current = readReports(before.loading_details);
      const next: LpReports = { ...current };
      const now = new Date().toISOString();
      for (const key of LP_REPORT_KEYS) {
        const incoming = body.reports[key];
        if (!incoming) continue;
        const translations = readReportTranslations(incoming.translations);
        next[key] = { text: incoming.text, savedAt: now, savedBy, ...(translations ? { translations } : {}) };
      }
      // Only loading_details.reports changes; every other key of loading_details and every column stays as it was.
      const [after] = await tx`
        update public.local_purchases
        set loading_details = jsonb_set(coalesce(loading_details, '{}'::jsonb), '{reports}', ${tx.json(next as never)}::jsonb, true),
            updated_at = clock_timestamp()
        where id = ${id}::uuid
        returning id, status, country_id, city_branch_id, loading_details, updated_at`;
      return { before, after, previous: current, next };
    }));
    if (!result) throw new ApiClientError("Bill reports cannot be saved right now.", { status: 503, code: "WRITE_UNAVAILABLE" });

    await writeRecordChangeHistory({
      recordTable: "local_purchases", recordId: id, action: "update",
      countryId: result.after.country_id ?? null, cityBranchId: result.after.city_branch_id ?? null, actorId: session.userId,
      beforeData: { reports: result.previous }, afterData: { reports: result.next, change: "reports only" },
    });
    return apiOk({ id, updatedAt: result.after.updated_at, reports: readReports(result.after.loading_details) });
  } catch (error) {
    return handleApiError(error);
  }
}
