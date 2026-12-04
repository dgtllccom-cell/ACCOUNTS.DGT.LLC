import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError, ApiClientError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorize, resolveReportScope, enforceScopeFilters, canAccessCityBranch } from "@/lib/permissions/middleware";
import { expensesDenied } from "@/lib/permissions/expenses-access";
import { withLocalPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeJoinedNames } from "@/lib/i18n/localize-records";

export const dynamic = "force-dynamic";

const idList = z.array(z.string().uuid()).max(500);

/**
 * GET /api/erp/bill-expenses/purchase-expense-bills?billExpenseIds=a,b,c
 *
 * Purchase Expenses — Bill Flow: the Expenses Bills (public.expenses_bills) raised against purchase bills, for the nested
 * "Expense bills of <bill no>" rows. Read-only. Country/branch scope is enforced server-side; without `billExpenseIds`
 * every linked bill in the caller's scope is returned.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorize(session, { resource: "reports", action: "read" });
    const scope = resolveReportScope(session);
    const sp = request.nextUrl.searchParams;
    const lang = await getRequestLanguage(sp.get("lang"));
    const { effectiveCountryId, effectiveBranchId } = enforceScopeFilters(scope, null, null);
    const oneId = sp.get("id") ? z.string().uuid().parse(sp.get("id")) : null;
    const ids = idList.parse((sp.get("billExpenseIds") || "").split(",").map((s) => s.trim()).filter(Boolean));

    const rows = await withLocalPg(async (sql) => sql`
      select
        b.id, b.serial_no, b.bill_date, b.bill_mode, b.bill_title, b.reference_no, b.expense_kind, b.bill_expense_id,
        b.transferred_to_roznamcha, b.roznamcha_entry_id, b.debit_ledger_id, b.credit_ledger_id, b.created_at, b.updated_at,
        upper(coalesce(b.base_currency, nullif(cb.local_currency, ''), c.currency_code)) as base_currency,
        cb.id as city_branch_id, cb.name as city_branch_name, cb.country_id, c.name as country_name,
        p.full_name as created_by_name,
        re.journal_no, re.voucher_no, re.entry_date, re.entry_serial,
        dl.name as debit_ledger_name, cl.name as credit_ledger_name,
        coalesce((select sum(l.grand_amount) from public.expenses_bill_lines l where l.bill_id = b.id), 0) as grand_total,
        (select count(*) from public.expenses_bill_lines l where l.bill_id = b.id)::int as line_count,
        ${oneId ? sql`coalesce((select jsonb_agg(l order by l.row_serial asc) from public.expenses_bill_lines l where l.bill_id = b.id), '[]'::jsonb)` : sql`null::jsonb`} as lines
      from public.expenses_bills b
      join public.bill_expenses be on be.id = b.bill_expense_id and be.deleted_at is null
      left join public.city_branches cb on cb.id = b.branch_id
      left join public.countries c on c.id = cb.country_id
      left join public.profiles p on p.id = b.created_by
      left join public.roznamcha_entries re on re.id = b.roznamcha_entry_id
      left join public.ledgers dl on dl.id = b.debit_ledger_id
      left join public.ledgers cl on cl.id = b.credit_ledger_id
      where b.deleted_at is null
        and b.bill_expense_id is not null
        ${oneId ? sql`and b.id = ${oneId}::uuid` : sql``}
        ${ids.length ? sql`and b.bill_expense_id = any(${ids}::uuid[])` : sql``}
        ${effectiveCountryId ? sql`and be.country_id = ${effectiveCountryId}` : sql``}
        ${effectiveBranchId ? sql`and be.city_branch_id = ${effectiveBranchId}` : sql``}
      order by b.bill_date desc nulls last, b.created_at desc
      limit 2000
    `);
    if (rows === undefined) throw new ApiClientError("A direct database connection is required.", { status: 503, code: "NO_DB" });

    let localized: any[] = rows;
    try {
      localized = await localizeJoinedNames(localized, lang, [
        { idField: "city_branch_id", nameField: "city_branch_name", table: "city_branches" },
        { idField: "country_id", nameField: "country_name", table: "countries" }
      ]);
    } catch {
      // keep original names
    }

    return apiOk({
      rows: localized.map((r: any) => ({
        id: r.id,
        billExpenseId: r.bill_expense_id,
        serialNo: r.serial_no,
        billDate: r.bill_date,
        billName: r.bill_title,
        expenseKind: r.expense_kind || "other",
        referenceNo: r.reference_no,
        baseCurrency: r.base_currency || "",
        grandTotal: Number(r.grand_total || 0),
        lineCount: Number(r.line_count || 0),
        transferred: !!r.transferred_to_roznamcha,
        roznamchaEntryId: r.roznamcha_entry_id,
        journalNo: r.journal_no ?? null,
        voucherNo: r.voucher_no ?? null,
        entrySerial: r.entry_serial ?? null,
        transferredOn: r.transferred_to_roznamcha ? r.entry_date || r.updated_at : null,
        debitLedgerId: r.debit_ledger_id,
        creditLedgerId: r.credit_ledger_id,
        debitLedgerName: r.debit_ledger_name ?? null,
        creditLedgerName: r.credit_ledger_name ?? null,
        cityBranchId: r.city_branch_id,
        branchName: r.city_branch_name || "—",
        countryName: r.country_name || "",
        createdByName: r.created_by_name || "",
        createdAt: r.created_at,
        lines: Array.isArray(r.lines)
          ? r.lines.map((l: any) => ({
              rowSerial: Number(l.row_serial),
              details: l.details,
              qty: Number(l.qty || 0),
              unitPrice: Number(l.unit_price || 0),
              amount: Number(l.amount || 0),
              currency: l.currency,
              operation: l.operation,
              exchangeRate: Number(l.exchange_rate || 0),
              finalAmount: Number(l.final_amount || 0),
              taxOn: !!l.tax_on,
              taxMode: l.tax_mode || (l.tax_on ? "exclusive" : "exempt"),
              taxCode: l.tax_code ?? null,
              taxPct: Number(l.tax_pct || 0),
              taxAmt: Number(l.tax_amt || 0),
              grandAmount: Number(l.grand_amount || 0)
            }))
          : undefined
      }))
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * DELETE /api/erp/bill-expenses/purchase-expense-bills?id=<expenses_bills id>
 *
 * Removes (soft-deletes) a purchase expense bill that has NOT been transferred to the journal. A transferred bill is
 * never removed — its ledger entry stays; reverse it through the journal instead.
 */
export async function DELETE(request: NextRequest) {
  try {
    const session = await requireErpSession();
    if (expensesDenied(session, "create")) throw new ApiClientError("Forbidden", { status: 403, code: "FORBIDDEN" });
    const id = z.string().uuid().parse(request.nextUrl.searchParams.get("id"));

    const result = await withLocalPg(async (sql) =>
      sql.begin(async (tx: any) => {
        const [b] = await tx`
          select id, branch_id, transferred_to_roznamcha, roznamcha_entry_id, bill_expense_id
          from public.expenses_bills where id = ${id}::uuid and deleted_at is null for update`;
        if (!b) throw new ApiClientError("Expense bill not found.", { status: 404, code: "NOT_FOUND" });
        if (!b.bill_expense_id) throw new ApiClientError("Only purchase expense bills can be removed here.", { status: 422, code: "NOT_PURCHASE_EXPENSE" });
        if (!canAccessCityBranch(session, b.branch_id)) throw new ApiClientError("This bill belongs to a branch outside your assigned scope.", { status: 403, code: "FORBIDDEN" });
        if (b.transferred_to_roznamcha || b.roznamcha_entry_id) {
          throw new ApiClientError("This bill is already transferred to the journal and cannot be removed.", { status: 409, code: "ALREADY_TRANSFERRED" });
        }
        await tx`update public.expenses_bills set deleted_at = now(), updated_at = now() where id = ${id}::uuid`;
        return { id };
      })
    );
    if (!result) throw new ApiClientError("A direct database connection is required.", { status: 503, code: "NO_DB" });
    return apiOk(result);
  } catch (error) {
    return handleApiError(error);
  }
}
