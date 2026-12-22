export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError, ApiClientError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { readLocalPurchaseWarehouseStages } from "@/lib/purchases/local-purchase-warehouse-status";
import { postingStage } from "@/lib/purchases/local-purchase-wizard";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordNames } from "@/lib/i18n/localize-records";

/**
 * Transfer & posting history of ONE Local Purchase bill, read from the database only (Step 4 card).
 * Before transfer every reference is null; nothing here is invented or generated. Read-only.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;
    z.string().uuid().parse(id);
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    const out = await withLocalPg(async (sql) => {
      const [p] = await sql`
        select id, status, country_id, country_branch_id, city_branch_id, created_by, created_at,
               accepted_at, accepted_by, transferred_at, roznamcha_entry_id, journal_entry_id,
               journal_serial_no, country_serial_no, branch_serial_no, super_admin_serial, country_serial, branch_serial,
               debit_journal_serial, credit_journal_serial, manual_bill_no, payment_mode, shipping_mode,
               loading_status, loading_completed_at, warehouse_transfer_status, warehouse_transferred_at, export_status
        from public.local_purchases where id = ${id}::uuid and deleted_at is null`;
      if (!p) throw new ApiClientError("Purchase not found.", { status: 404, code: "PURCHASE_NOT_FOUND" });
      authorizeApiScope(session, {
        resource: "purchases", action: "read",
        countryId: p.country_id, countryBranchId: p.country_branch_id, cityBranchId: p.city_branch_id ?? null,
      });

      const [entryRows, lineRows, journalRows, paymentRows, warehouseStages] = await Promise.all([
        p.roznamcha_entry_id
          ? sql`select id, type, voucher_no, journal_no, reference_no, status, posted_at, created_by, approved_by,
                       super_admin_serial_number, country_transaction_serial_number, branch_transaction_serial_number
                from public.roznamcha_entries where id = ${p.roznamcha_entry_id}::uuid and deleted_at is null`
          : Promise.resolve([] as any[]),
        p.roznamcha_entry_id
          ? sql`select rl.payment_entry_type, rl.entry_serial_number, rl.debit::float8 as debit, rl.credit::float8 as credit, rl.currency,
                       rl.description,
                       coalesce(nullif(trim(ea.code), ''), nullif(trim(rl.account_number), ''), l.code) as account_code,
                       ea.id as account_id, coalesce(ea.name, l.name) as account_name
                from public.roznamcha_lines rl
                left join public.ledgers l on l.id = rl.ledger_id
                left join public.enterprise_accounts ea on ea.id = coalesce(l.enterprise_account_id, rl.enterprise_account_id)
                where rl.roznamcha_entry_id = ${p.roznamcha_entry_id}::uuid order by rl.id`
          : Promise.resolve([] as any[]),
        p.journal_entry_id
          ? sql`select id, entry_no, status, posted_at from public.journal_entries where id = ${p.journal_entry_id}::uuid`
          : Promise.resolve([] as any[]),
        sql`select id, kind, status, amount::float8 as amount, currency_code, reference_no, roznamcha_entry_id, created_at, created_by
            from public.purchase_order_payments
            where local_purchase_id = ${id}::uuid and coalesce(status::text, '') <> 'cancelled'
            order by created_at desc limit 5`.catch(() => [] as any[]),
        readLocalPurchaseWarehouseStages(sql, [id]),
      ]);
      // Every admin correction of the posted bill (same Roznamcha entry updated in place): when, who, why, and what moved.
      const correctionRows: any[] = await sql`
        select created_at, actor_id, before->'purchase' as before_p, after->'purchase' as after_p, after->>'reason' as reason
        from public.audit_logs
        where entity_table = 'local_purchases' and entity_id = ${id}::uuid and action = 'local_purchase.correct_posted'
        order by created_at`.catch(() => [] as any[]);
      const wh = warehouseStages.get(id);
      const entry = entryRows[0] ?? null;
      const journal = journalRows[0] ?? null;
      const debitLine = lineRows.find((l: any) => String(l.payment_entry_type) === "debit" || Number(l.debit) > 0) ?? null;
      const creditLine = lineRows.find((l: any) => String(l.payment_entry_type) === "credit" || Number(l.credit) > 0) ?? null;

      const userIds = [p.created_by, p.accepted_by, entry?.created_by, entry?.approved_by, ...paymentRows.map((r: any) => r.created_by), ...correctionRows.map((r: any) => r.actor_id)]
        .filter((v: unknown): v is string => typeof v === "string" && v.length > 0);
      const rawNames: Array<{ id: string; full_name: string | null }> = userIds.length
        ? await sql`select id, full_name from public.profiles where id = any(${userIds}::uuid[])`
        : [];
      // User names follow the viewer's language (approved record translations); the raw name is the fallback.
      const names = await localizeRecordNames<any>(rawNames as any[], "profiles", "full_name", lang).catch(() => rawNames);
      const nameOf = (uid: unknown) => (uid ? (names.find((n: any) => n.id === uid)?.full_name ?? null) : null);

      // Voucher lines (Step 5 "Posting Record"): account names follow the viewer's language.
      const accountRows = lineRows.filter((l: any) => l.account_id).map((l: any) => ({ id: l.account_id, name: l.account_name }));
      const accountNames = accountRows.length
        ? await localizeRecordNames<any>(accountRows as any[], "enterprise_accounts", "name", lang).catch(() => accountRows)
        : [];
      const accountNameOf = (aid: unknown, raw: unknown) => (aid ? (accountNames.find((a: any) => a.id === aid)?.name ?? raw ?? null) : (raw ?? null));

      const roznamchaPath = entry
        ? `/dashboard/roznamcha/${entry.type === "super_admin" ? "super-admin" : entry.type === "country" ? "country" : "branch"}?entryId=${entry.id}`
        : null;

      return {
        stage: postingStage(p),
        status: p.status,
        createdAt: p.created_at,
        createdBy: nameOf(p.created_by),
        transferredForReviewAt: p.accepted_at,
        transferredBy: nameOf(p.accepted_by),
        postedAt: entry?.posted_at ?? p.transferred_at ?? null,
        postedBy: nameOf(entry?.approved_by) ?? nameOf(entry?.created_by),
        bookingSerials: {
          journal: p.journal_serial_no, country: p.country_serial_no, branch: p.branch_serial_no,
          debit: p.debit_journal_serial, credit: p.credit_journal_serial,
        },
        roznamcha: entry
          ? {
              id: entry.id, voucherNo: entry.voucher_no, journalNo: entry.journal_no, referenceNo: entry.reference_no,
              status: entry.status, path: roznamchaPath,
              superAdminSerial: entry.super_admin_serial_number, countrySerial: entry.country_transaction_serial_number,
              branchSerial: entry.branch_transaction_serial_number,
              debitSerial: debitLine?.entry_serial_number ?? null, creditSerial: creditLine?.entry_serial_number ?? null,
              amount: debitLine ? Number(debitLine.debit) : null, currency: debitLine?.currency ?? null,
            }
          : null,
        voucherLines: lineRows.map((l: any) => ({
          side: String(l.payment_entry_type) === "credit" || (Number(l.credit) > 0 && !(Number(l.debit) > 0)) ? "credit" : "debit",
          serial: l.entry_serial_number ?? null, accountCode: l.account_code ?? null, accountName: accountNameOf(l.account_id, l.account_name),
          narration: l.description ?? null, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0, currency: l.currency ?? null,
        })),
        generalLedger: journal ? { id: journal.id, entryNo: journal.entry_no, status: journal.status, postedAt: journal.posted_at } : null,
        payments: paymentRows.map((r: any) => ({
          id: r.id, kind: r.kind, status: r.status, amount: r.amount, currency: r.currency_code, referenceNo: r.reference_no,
          roznamchaEntryId: r.roznamcha_entry_id, createdAt: r.created_at, createdBy: nameOf(r.created_by),
        })),
        corrections: correctionRows.map((r: any, i: number) => {
          const b = r.before_p || {};
          const a = r.after_p || {};
          const pick = (o: any) => ({
            purchaseAccountNo: o.purchase_account_no ?? null, salesAccountNo: o.sales_account_no ?? o.broker_account_no ?? null,
            amount: o.final_cost != null ? Number(o.final_cost) : null,
          });
          return { no: i + 1, at: r.created_at, by: nameOf(r.actor_id), reason: r.reason ?? null, before: pick(b), after: pick(a) };
        }),
        loading: {
          shippingMode: p.shipping_mode, loadingStatus: p.loading_status, loadingCompletedAt: p.loading_completed_at,
          warehouseTransferStatus: wh ? wh.state : p.warehouse_transfer_status,
          warehouseTransferredAt: wh ? wh.completed_at : p.warehouse_transferred_at,
          exportStatus: p.export_status,
        },
      };
    });
    return apiOk(out);
  } catch (error) {
    return handleApiError(error);
  }
}
