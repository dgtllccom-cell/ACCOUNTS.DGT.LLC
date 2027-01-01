export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError, ApiClientError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withReadPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordNames } from "@/lib/i18n/localize-records";

const uuid = z.string().uuid();
const asUuid = (value: unknown) => (uuid.safeParse(value).success ? String(value) : null);

/**
 * Transfer → Business Roznamcha record of ONE Sales Booking (Step 5), read from the database only.
 * Before the booking is posted every field is null and voucherLines is empty; nothing is generated here. Read-only.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;
    uuid.parse(id);
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    const out = await withReadPg(async (sql) => {
      const [o] = await sql`
        select id, sales_order_no, country_id, country_branch_id, city_branch_id, ledger_posting_status, sales_status,
               form_data, created_by, created_at
        from public.sales_orders where id = ${id}::uuid and deleted_at is null`;
      if (!o) throw new ApiClientError("Sales booking not found.", { status: 404, code: "SALES_ORDER_NOT_FOUND" });
      authorizeApiScope(session, {
        resource: "sales", action: "read",
        countryId: o.country_id, countryBranchId: o.country_branch_id, cityBranchId: o.city_branch_id ?? null,
      });

      const fd = (o.form_data ?? {}) as any;
      const posted = ["posted", "transferred"].includes(String(o.ledger_posting_status ?? "").toLowerCase())
        || fd.workflow?.transferStatus === "transferred";

      // the transfer's own journal first: "last payment" and "last journal" are overwritten by every receipt
      let entryId = asUuid(fd.transferTrace?.roznamchaEntryId);
      const paymentId = asUuid(fd.workflow?.transferPostedPaymentId) ?? asUuid(fd.transferTrace?.paymentId);
      if (posted && !entryId && paymentId) {
        const [pay] = await sql`select roznamcha_entry_id from public.sales_order_payments
          where id = ${paymentId}::uuid and sales_order_id = ${id}::uuid`;
        entryId = asUuid(pay?.roznamcha_entry_id);
      }
      entryId ??= asUuid(fd.lastPaymentTrace?.roznamchaEntryId) ?? asUuid(fd.workflow?.lastRoznamchaEntryId);

      const [entry] = posted && entryId
        ? await sql`select id, type, voucher_no, reference_no, status, entry_date, posted_at, created_at, created_by, approved_by,
                           super_admin_serial_number, country_transaction_serial_number, branch_transaction_serial_number
                    from public.roznamcha_entries where id = ${entryId}::uuid and deleted_at is null`
        : [];
      const lineRows: any[] = entry
        // Sales postings keep the account on ledger_id (ledgers.enterprise_account_id is the 1:1 link to the account);
        // older rows may carry enterprise_account_id directly.
        ? await sql`select rl.payment_entry_type, rl.entry_serial_number, rl.debit::float8 as debit, rl.credit::float8 as credit,
                           rl.currency, rl.description, coalesce(ea.code, lg.code, rl.account_number) as account_code,
                           ea.id as account_id, coalesce(ea.name, lg.name) as account_name
                    from public.roznamcha_lines rl
                    left join public.ledgers lg on lg.id = rl.ledger_id
                    left join public.enterprise_accounts ea on ea.id = coalesce(rl.enterprise_account_id, lg.enterprise_account_id)
                    where rl.roznamcha_entry_id = ${entry.id}::uuid order by rl.debit desc, rl.id`
        : [];

      const userIds = [entry?.created_by, entry?.approved_by].filter((v: unknown): v is string => typeof v === "string" && v.length > 0);
      const rawNames: Array<{ id: string; full_name: string | null }> = userIds.length
        ? await sql`select id, full_name from public.profiles where id = any(${userIds}::uuid[])`
        : [];
      const names = await localizeRecordNames<any>(rawNames as any[], "profiles", "full_name", lang).catch(() => rawNames);
      const nameOf = (uid: unknown) => (uid ? (names.find((n: any) => n.id === uid)?.full_name ?? null) : null);

      const accountRows = lineRows.filter((l) => l.account_id).map((l) => ({ id: l.account_id, name: l.account_name }));
      const accountNames = accountRows.length
        ? await localizeRecordNames<any>(accountRows as any[], "enterprise_accounts", "name", lang).catch(() => accountRows)
        : [];
      const accountNameOf = (aid: unknown, raw: unknown) => (aid ? (accountNames.find((a: any) => a.id === aid)?.name ?? raw ?? null) : (raw ?? null));

      const lines = lineRows.map((l) => ({
        side: String(l.payment_entry_type) === "credit" || (Number(l.credit) > 0 && !(Number(l.debit) > 0)) ? "credit" : "debit",
        serial: l.entry_serial_number ?? null,
        accountCode: l.account_code ?? null,
        accountName: accountNameOf(l.account_id, l.account_name),
        narration: l.description ?? null,
        debit: Number(l.debit) || 0,
        credit: Number(l.credit) || 0,
        currency: l.currency ?? null,
      }));
      const debit = lines.find((l) => l.side === "debit") ?? null;
      const credit = lines.find((l) => l.side === "credit") ?? null;
      const userName = nameOf(entry?.approved_by) ?? nameOf(entry?.created_by) ?? fd.form?.transferAudit?.userName ?? null;

      return {
        posted: Boolean(posted && entry),
        salesOrderNo: o.sales_order_no,
        roznamcha: entry
          ? {
              id: entry.id,
              type: entry.type,
              voucherNo: entry.voucher_no,
              referenceNo: entry.reference_no,
              status: entry.status,
              entryDate: entry.entry_date,
              postedAt: entry.posted_at ?? entry.created_at,
              userName,
              debitSerial: debit?.serial ?? null,
              creditSerial: credit?.serial ?? null,
              superAdminSerial: entry.super_admin_serial_number,
              countrySerial: entry.country_transaction_serial_number,
              branchSerial: entry.branch_transaction_serial_number,
            }
          : null,
        voucherLines: lines,
      };
    });
    return apiOk(out);
  } catch (error) {
    return handleApiError(error);
  }
}
