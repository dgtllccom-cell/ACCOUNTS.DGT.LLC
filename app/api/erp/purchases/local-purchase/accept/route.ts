export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { ApiClientError, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { z } from "zod";

const acceptSchema = z.object({
  purchaseId: z.string().uuid(),
});

/**
 * POST /api/erp/purchases/local-purchase/accept
 * Transitions a local purchase bill from 'draft' → 'accepted'.
 * Generates journal_serial_no, country_serial_no, and branch_serial_no.
 */
import { acquireIdempotencyLock, commitIdempotencySuccess, releaseIdempotencyLock, buildReplayedResponse } from "@/lib/api/idempotency";

export async function POST(request: NextRequest) {
  let idempotencyKey = "";
  let tenantHash = "";
  try {
    const session = await requireErpSession();
    const body = await request.json();
    const { purchaseId } = acceptSchema.parse(body);

    const lockRes = await acquireIdempotencyLock({
      req: request,
      scopeModule: "LOCAL_PURCHASE_ACCEPT",
      userId: session.userId,
      countryId: session.countryIds?.[0] ?? null,
      cityBranchId: session.cityBranchIds?.[0] ?? null,
      businessReference: purchaseId,
      payload: body
    });

    if (lockRes.isReplayed) {
      return buildReplayedResponse(lockRes.responseCode || 200, lockRes.responseBody);
    }

    if (!lockRes.acquired) {
      return NextResponse.json(
        { ok: false, error: { message: "A request with this idempotency key is currently being processed or duplicate submission detected. Please wait." } },
        { status: 409 }
      );
    }

    idempotencyKey = lockRes.idempotencyKey;
    tenantHash = lockRes.tenantHash;

    const supabase = createSupabaseAdminClient();

    // Fetch the purchase record
    const { data: purchase, error: fetchErr } = await supabase
      .from("local_purchases")
      .select("*")
      .eq("id", purchaseId)
      .is("deleted_at", null)
      .single();

    if (fetchErr || !purchase) {
      throw new ApiClientError("Purchase record not found.", { status: 404 });
    }

    // Authorize scope
    authorizeApiScope(session, {
      resource: "purchases",
      action: "update",
      countryId: purchase.country_id,
      countryBranchId: purchase.country_branch_id,
      cityBranchId: purchase.city_branch_id ?? null,
    });

    // Retrying the first transfer must keep the same queued bill and serials.
    // Acceptance never creates a Roznamcha entry or posts a ledger.
    if (purchase.status === "accepted") {
      const response = { ok: true, data: { purchase } };
      if (idempotencyKey && tenantHash) {
        await commitIdempotencySuccess(idempotencyKey, tenantHash, 200, response);
      }
      return NextResponse.json(response);
    }
    if (purchase.status !== "draft" || purchase.roznamcha_entry_id || purchase.journal_entry_id) {
      throw new ApiClientError("Only an unposted draft can be transferred for review.", { status: 409 });
    }
    // Older single-line bills keep their goods in the flat columns, so goods_name + amount is the rule.
    if (!(Number(purchase.final_cost) > 0) || !String(purchase.goods_name || "").trim()) {
      throw new ApiClientError("Add at least one goods line with an amount before transferring this bill.", { status: 409 });
    }

    // Generate serial numbers using RPC or fallback
    let journalSerialNo: string;
    let countrySerialNo: string;
    let branchSerialNo: string;
    let debitJournalSerial: string;
    let creditJournalSerial: string;

    try {
      const { data: globalSerial } = await supabase.rpc("next_entity_serial", {
        p_scope_type: "global",
        p_scope_key: "global",
        p_entity_type: "local_purchase_global",
        p_prefix: "LP-JRN"
      });
      journalSerialNo = globalSerial ? String(globalSerial) : `LP-JRN-${Date.now().toString(36).toUpperCase()}`;
    } catch {
      journalSerialNo = `LP-JRN-${Date.now().toString(36).toUpperCase()}`;
    }

    try {
      const { data: ctySerial } = await supabase.rpc("next_entity_serial", {
        p_scope_type: "country",
        p_scope_key: purchase.country_id || "global",
        p_entity_type: "local_purchase_country",
        p_prefix: "LP-CTY"
      });
      countrySerialNo = ctySerial ? String(ctySerial) : `LP-CTY-${Date.now().toString(36).toUpperCase()}`;
    } catch {
      countrySerialNo = `LP-CTY-${Date.now().toString(36).toUpperCase()}`;
    }

    try {
      const { data: brSerial } = await supabase.rpc("next_entity_serial", {
        p_scope_type: "branch",
        p_scope_key: purchase.country_branch_id || "global",
        p_entity_type: "local_purchase_branch",
        p_prefix: "LP-BR"
      });
      branchSerialNo = brSerial ? String(brSerial) : `LP-BR-${Date.now().toString(36).toUpperCase()}`;
    } catch {
      branchSerialNo = `LP-BR-${Date.now().toString(36).toUpperCase()}`;
    }

    try {
      const { data: drSerial } = await supabase.rpc("next_entity_serial", {
        p_scope_type: "branch",
        p_scope_key: purchase.country_branch_id || "global",
        p_entity_type: "local_purchase_debit",
        p_prefix: "LP-DR"
      });
      debitJournalSerial = drSerial ? String(drSerial) : `LP-DR-${Date.now().toString(36).toUpperCase()}`;
    } catch {
      debitJournalSerial = `LP-DR-${Date.now().toString(36).toUpperCase()}`;
    }

    try {
      const { data: crSerial } = await supabase.rpc("next_entity_serial", {
        p_scope_type: "branch",
        p_scope_key: purchase.country_branch_id || "global",
        p_entity_type: "local_purchase_credit",
        p_prefix: "LP-CR"
      });
      creditJournalSerial = crSerial ? String(crSerial) : `LP-CR-${Date.now().toString(36).toUpperCase()}`;
    } catch {
      creditJournalSerial = `LP-CR-${Date.now().toString(36).toUpperCase()}`;
    }

    // Update the purchase record
    const { data: updated, error: updateErr } = await supabase
      .from("local_purchases")
      .update({
        status: "accepted",
        journal_serial_no: journalSerialNo,
        country_serial_no: countrySerialNo,
        branch_serial_no: branchSerialNo,
        debit_journal_serial: debitJournalSerial,
        credit_journal_serial: creditJournalSerial,
        accepted_at: new Date().toISOString(),
        accepted_by: session.userId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", purchaseId)
      .eq("status", "draft")
      .select()
      .single();

    if (updateErr) throw updateErr;

    // Synchronous 5-language database storage across dedicated tables
    try {
      const { syncRecordTranslations } = await import("@/lib/i18n/record-translation-sync");
      await syncRecordTranslations({
        table: "local_purchases",
        recordId: updated.id,
        record: updated,
      });
    } catch (i18nErr) {
      console.warn("Multilingual sync notice:", i18nErr);
    }

    const resPayload = {
      ok: true,
      data: {
        purchase: updated,
        serials: {
          journalSerialNo,
          countrySerialNo,
          branchSerialNo,
          debitJournalSerial,
          creditJournalSerial
        }
      }
    };

    if (idempotencyKey && tenantHash) {
      await commitIdempotencySuccess(idempotencyKey, tenantHash, 200, resPayload);
    }

    return NextResponse.json(resPayload);
  } catch (err: any) {
    if (idempotencyKey && tenantHash) {
      await releaseIdempotencyLock(idempotencyKey, tenantHash);
    }
    return handleApiError(err);
  }
}
