/**
 * The history of ONE purchase booking for the Transfer screen: who saved it, who posted it and under which serials, its last payment
 * dates, its loadings and its expense bills. Read-only. The caller has already checked that the user may read this bill.
 */
import type { ErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { ledgerReportService } from "@/lib/services/ledger-report-service";
import { buildTransferEvidenceMap, legacyClaimFromOrderRow } from "@/lib/purchases/transfer-evidence";
import { loadBookingTransferEvidenceRows } from "@/lib/services/purchase-transfer-evidence-service";
import type { AccountCard, BookingTransferHistory } from "@/lib/purchases/booking-position";

const iso = (v: unknown) => { if (!v) return null; const d = new Date(v as string); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };

/** The two accounts with their saved details. The ledger service applies the session's own scope, so an account the user may not open stays null. */
async function accountCards(session: ErpSession, debitId: string | null, creditId: string | null, language: SupportedLanguage) {
  const ids = [debitId, creditId].filter((x): x is string => Boolean(x));
  const rows = ids.length ? await ledgerReportService.listLedgers({ session, reportScope: "super_admin", ledgerId: ids, includeAllScopes: true, language }).catch(() => []) : [];
  const card = (id: string | null): AccountCard | null => {
    const a = rows.find((r) => r.ledgerId === id);
    return a ? { number: a.accountCode, reference: a.manualReferenceNumber ?? null, category: a.accountCategory ?? null, company: a.companyName, phone: a.accountPhone ?? null, email: a.accountEmail ?? null, address: a.accountAddress ?? a.address, city: a.cityName, branch: a.cityBranchName ?? a.countryBranchName, country: a.countryName, currency: a.ledgerCurrency } : null;
  };
  return { debit: card(debitId), credit: card(creditId) };
}

export async function loadBookingTransferHistory(input: { session: ErpSession; orderId: string; debitId: string | null; creditId: string | null; lang: SupportedLanguage }): Promise<BookingTransferHistory | null> {
  const { session, orderId, debitId, creditId, lang } = input;
  const row = await withLocalPg(async (sql) => {
    const rows = await sql`
      select po.id, po.country_id, po.created_at, po.form_data, po.ledger_posting_status, po.is_edited_since_transfer, po.currency_code, pr.full_name as created_by_name,
             po.super_admin_serial_number as bill_global, po.country_transaction_serial_number as bill_country, po.branch_transaction_serial_number as bill_branch,
             post.posted_at, post.posted_by, post.super_admin_serial_number, post.country_transaction_serial_number, post.branch_transaction_serial_number,
             pay.last_advance::text as last_advance, pay.last_payment::text as last_payment,
             ld.list as loadings, pl.list as payments, ex.bills as expense_bills
      from public.purchase_orders po
      left join public.profiles pr on pr.id = po.created_by
      left join lateral (
        select re.posted_at, u.full_name as posted_by, re.super_admin_serial_number, re.country_transaction_serial_number, re.branch_transaction_serial_number
        from public.purchase_order_payments p
        join public.roznamcha_entries re on re.id = p.roznamcha_entry_id and re.deleted_at is null
        left join public.profiles u on u.id = re.created_by
        where p.purchase_order_id = po.id and p.kind::text = 'booking' and p.deleted_at is null
        order by p.created_at desc limit 1
      ) post on true
      left join lateral (
        select max(p.entry_date) filter (where p.kind::text = 'advance') as last_advance, max(p.entry_date) as last_payment
        from public.purchase_order_payments p
        where p.purchase_order_id = po.id and p.kind::text <> 'booking' and p.status::text = 'posted' and p.deleted_at is null
      ) pay on true
      left join lateral (
        select coalesce(jsonb_agg(jsonb_build_object('no', l.loading_record_no, 'container', l.container_number, 'on', coalesce(l.loaded_at, l.created_at)::date::text,
                 'quantity', l.loaded_quantity, 'goods', to_jsonb(l)->'report_payload'->>'goodsName', 'gross', to_jsonb(l)->'gross_weight', 'net', to_jsonb(l)->'net_weight', 'reference', coalesce(to_jsonb(l)->>'bl_number', to_jsonb(l)->'report_payload'->>'blNumber'), 'received', l.loading_status = 'received' or (l.loaded_quantity > 0 and l.received_quantity >= l.loaded_quantity), 'receivedOn', l.received_at::date::text) order by l.created_at), '[]'::jsonb) as list
        from public.purchase_loading_records l
        where l.purchase_order_id = po.id and l.deleted_at is null and l.loading_status <> 'cancelled'
      ) ld on true
      left join lateral (
        select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'on', p.entry_date::text, 'kind', p.kind::text, 'serial', coalesce(re.branch_transaction_serial_number, re.country_transaction_serial_number, re.super_admin_serial_number),
                 'debit', dl.name, 'debitCode', dl.code, 'credit', cl.name, 'creditCode', cl.code,
                 'amount', p.amount, 'currency', coalesce(to_jsonb(p)->>'original_currency_code', p.currency_code), 'applied', (to_jsonb(p)->>'applied_purchase_amount')::numeric, 'base', p.base_currency_amount) order by p.entry_date, p.created_at), '[]'::jsonb) as list
        from public.purchase_order_payments p
        left join public.roznamcha_entries re on re.id = p.roznamcha_entry_id and re.deleted_at is null
        left join public.ledgers dl on dl.id = p.debit_ledger_id
        left join public.ledgers cl on cl.id = p.credit_ledger_id
        where p.purchase_order_id = po.id and p.kind::text <> 'booking' and p.status::text = 'posted' and p.deleted_at is null
      ) pl on true
      left join lateral (
        select count(distinct eb.id)::int as bills
        from public.bill_expenses be
        join public.expenses_bills eb on eb.bill_expense_id = be.id and eb.deleted_at is null
        where be.source_table = 'purchase_orders' and be.source_id = po.id and be.deleted_at is null
      ) ex on true
      where po.id = ${orderId}::uuid and po.deleted_at is null
      limit 1`;
    return rows[0] ?? null;
  });
  if (!row) return null;
  const evidence = buildTransferEvidenceMap([{ id: String(row.id), legacy: legacyClaimFromOrderRow(row) }], await loadBookingTransferEvidenceRows([{ id: String(row.id), countryId: row.country_id ?? null }], null)).get(String(row.id));
  return {
    evidence: evidence?.state ?? "unverified",
    createdAt: iso(row.created_at),
    createdBy: row.created_by_name || row.form_data?.form?.userName || null,
    editedAfterTransfer: Boolean(row.is_edited_since_transfer),
    posting: row.posted_at || row.branch_transaction_serial_number ? {
      postedAt: iso(row.posted_at), postedBy: row.posted_by ?? null, superAdminSerial: row.super_admin_serial_number ?? null,
      countrySerial: row.country_transaction_serial_number ?? null, branchSerial: row.branch_transaction_serial_number ?? null,
    } : null,
    lastAdvanceOn: row.last_advance ?? null,
    lastPaymentOn: row.last_payment ?? null,
    loadings: (row.loadings as any[]).map((l) => ({ ...l, quantity: Number(l.quantity || 0), gross: Number(l.gross) || null, net: Number(l.net) || null, received: Boolean(l.received) })),
    // a payment made in the bill's own currency settles exactly its amount; otherwise only a saved applied amount is shown, never a guess
    payments: (row.payments as any[]).map((p) => ({ ...p, amount: Number(p.amount || 0), currency: String(p.currency || ""), base: p.base == null ? null : Number(p.base), applied: p.applied != null ? Number(p.applied) : p.currency === row.currency_code ? Number(p.amount || 0) : null })),
    billSerials: { superAdmin: row.bill_global ?? null, country: row.bill_country ?? null, branch: row.bill_branch ?? null },
    accounts: await accountCards(session, debitId, creditId, lang),
    expenseBills: Number(row.expense_bills || 0),
  };
}
