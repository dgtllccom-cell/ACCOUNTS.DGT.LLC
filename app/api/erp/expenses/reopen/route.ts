import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireErpSession } from "@/lib/auth/session";
import { authorize, canAccessCityBranch } from "@/lib/permissions/middleware";
import { assertCanReopenTransferredExpense } from "@/lib/permissions/bill-expense-domain";
import { auditApiAction } from "@/lib/api/audit";
import { withLocalPg } from "@/lib/db/local-postgres";
import { withKeyedLock } from "@/lib/db/keyed-lock";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ApiClientError, handleApiError } from "@/lib/api/response";
import { normalizeReopenReason } from "@/lib/expenses/linked-expense-kinds";

export const dynamic = "force-dynamic";

const payloadSchema = z.object({ billId: z.string().uuid(), reason: z.string() });

/**
 * POST /api/erp/expenses/reopen — reopen ONE transferred stand-alone expense bill (expenses_bills).
 *
 * Global Super Admin only. The original accounting entry is NEVER deleted: it is reversed through the ERP's existing controlled
 * reversal (`reverse_roznamcha_entry`, a balanced contra entry), the bill goes back to "not transferred" so it can be corrected and
 * transferred again, and the audit log keeps who / when / why plus both entry ids. A reason is mandatory.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await requireErpSession();
    authorize(session, { resource: "roznamcha", action: "post" });
    assertCanReopenTransferredExpense(session);
    const body = payloadSchema.parse(await req.json());
    const reason = normalizeReopenReason(body.reason);
    if (!reason) throw new ApiClientError("Write the reason for reopening this bill (at least 5 characters).", { status: 422, code: "REASON_REQUIRED" });

    return await withKeyedLock(`expense-bill-transfer:${body.billId}`, async () => {
      const bill = await withLocalPg(async (sql) => {
        const [b] = await sql`select id, serial_no, bill_title, branch_id, transferred_to_roznamcha, roznamcha_entry_id from public.expenses_bills where id = ${body.billId}::uuid and deleted_at is null limit 1`;
        return b ?? null;
      });
      if (bill === undefined) throw new ApiClientError("Reopening a bill needs a direct database connection.", { status: 503, code: "NO_DB" });
      if (!bill) throw new ApiClientError("Bill not found.", { status: 404, code: "NOT_FOUND" });
      if (!canAccessCityBranch(session, bill.branch_id)) throw new ApiClientError("This bill belongs to a branch outside your assigned scope.", { status: 403, code: "FORBIDDEN" });
      if (!bill.transferred_to_roznamcha || !bill.roznamcha_entry_id) throw new ApiClientError("This bill is not transferred.", { status: 409, code: "NOT_TRANSFERRED" });

      const admin = createSupabaseAdminClient() as any;
      if (session.userId) {
        try { await admin.rpc("set_config", { setting: "request.jwt.claims", value: JSON.stringify({ sub: session.userId, role: "authenticated" }), is_local: true }); } catch { /* best effort */ }
      }
      const { data: reversalId, error } = await admin.rpc("reverse_roznamcha_entry", {
        p_original_entry_id: bill.roznamcha_entry_id,
        p_reason: `Expense bill ${bill.serial_no} reopened: ${reason}`,
        p_approval_request_id: null
      });
      if (error) throw new ApiClientError(error.message || "Reversal failed", { status: 500, code: "REVERSAL_FAILED" });

      // The reversal is booked; only now does the bill go back to editable. If this step failed the reversal still stands (audited below).
      await withLocalPg(async (sql) => {
        await sql`update public.expenses_bills set transferred_to_roznamcha = false, roznamcha_entry_id = null, updated_at = now() where id = ${body.billId}::uuid`;
      });

      await auditApiAction(req, {
        action: "expense_bill.reopen",
        entityTable: "expenses_bills",
        entityId: body.billId,
        after: { serialNo: bill.serial_no, billTitle: bill.bill_title, reason, reversedEntryId: bill.roznamcha_entry_id, reversalId, reopenedBy: session.userId, reopenedAt: new Date().toISOString() }
      });
      return NextResponse.json({ ok: true, reversalId });
    }, { busyMessage: "This expense bill is being transferred or reopened right now. Please wait a moment and refresh." });
  } catch (error) {
    return handleApiError(error);
  }
}
