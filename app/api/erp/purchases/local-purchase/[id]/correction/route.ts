export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ApiClientError, handleApiError } from "@/lib/api/response";
import { assertBusinessCityBranch } from "@/lib/api/branch-scope-guard";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { localPurchaseUpdateSchema } from "@/lib/purchases/local-purchase-update-schema";
import { writeRecordChangeHistory } from "@/lib/api/record-change-history";
import { correctPostedLocalPurchase } from "@/lib/services/local-purchase-correction";

const meta = z.object({ reason: z.string().trim().min(3, "Write the reason for the change.").max(500), expectedUpdatedAt: z.string().min(10) });

/** Saves a change to a posted bill and updates its existing Roznamcha entry, ledgers and stock together. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;
    const body = await request.json();
    const { reason, expectedUpdatedAt } = meta.parse(body);
    const input = localPurchaseUpdateSchema.parse(body);
    await assertBusinessCityBranch(input.cityBranchId ?? null);

    const purchaseId = z.string().uuid().parse(id);
    // The bill as it stood before this save, for the Edit & Version History page.
    const beforeRows = await withLocalPg((sql) => sql`select * from public.local_purchases where id = ${purchaseId}::uuid and deleted_at is null limit 1`);
    const purchase = await withLocalPg((sql) => sql.begin((tx) =>
      correctPostedLocalPurchase(tx, { session, purchaseId, input, reason, expectedUpdatedAt }),
    ));
    if (!purchase) throw new ApiClientError("Posted bills cannot be changed right now.", { status: 503, code: "WRITE_UNAVAILABLE" });
    await writeRecordChangeHistory({
      recordTable: "local_purchases", recordId: purchaseId, action: "update",
      countryId: (purchase as any).country_id ?? null, cityBranchId: (purchase as any).city_branch_id ?? null, actorId: session.userId,
      beforeData: beforeRows?.[0] ?? null, afterData: { ...(purchase as Record<string, unknown>), correctionReason: reason },
    });

    try {
      const { syncRecordTranslations } = await import("@/lib/i18n/record-translation-sync");
      await syncRecordTranslations({ table: "local_purchases", recordId: id, record: purchase as Record<string, unknown> });
    } catch (i18nErr) {
      console.warn("Multilingual sync notice:", i18nErr);
    }
    return NextResponse.json({ ok: true, data: { purchase } });
  } catch (err) {
    return handleApiError(err);
  }
}
