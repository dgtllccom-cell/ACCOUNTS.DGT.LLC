export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError, ApiClientError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { localizeRecordNames } from "@/lib/i18n/localize-records";
import { localPurchaseBillNo, localPurchaseContractRef } from "@/lib/purchases/local-purchase-number";
import { classifyLocalPurchaseCondition } from "@/lib/purchases/local-purchase-payment-routing";
<<<<<<< HEAD
import { buildPaymentStatement, nextPaymentKind } from "@/lib/purchases/local-purchase-payment-statement";
=======
import { buildPaymentStatement, countsForCurrency, localPaymentEntryLimit, localPaymentStatementMoney, nextPaymentKind } from "@/lib/purchases/local-purchase-payment-statement";
>>>>>>> origin/main

/**
 * Payment statement of ONE Local Purchase bill (View page, Payment Entry page, A4 Payment Statement). Read-only.
 * Every value is read from the saved bill, its booking Roznamcha voucher and its purchase_order_payments rows.
 */
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown) => (v == null ? "" : String(v).trim());

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const { id } = await context.params;
    z.string().uuid().parse(id);
    const lang = await getRequestLanguage(request.nextUrl.searchParams.get("lang"));

    const out = await withLocalPg(async (sql) => {
      const [p] = await sql`
<<<<<<< HEAD
        select lp.*, c.name as country_name, cb.name as branch_name, cib.name as city_name
=======
        select lp.*, c.name as country_name, cb.name as branch_name, cib.name as city_name,
               exists (select 1 from public.purchase_order_payments px where px.local_purchase_id = lp.id and px.deleted_at is null) as has_payment_rows
>>>>>>> origin/main
        from public.local_purchases lp
        left join public.countries c on c.id = lp.country_id
        left join public.country_branches cb on cb.id = lp.country_branch_id
        left join public.city_branches cib on cib.id = lp.city_branch_id
        where lp.id = ${id}::uuid and lp.deleted_at is null`;
      if (!p) throw new ApiClientError("Purchase not found.", { status: 404, code: "PURCHASE_NOT_FOUND" });
      authorizeApiScope(session, {
        resource: "purchases", action: "read",
        countryId: p.country_id, countryBranchId: p.country_branch_id, cityBranchId: p.city_branch_id ?? null,
      });

      const [voucherLines, paymentRows] = await Promise.all([
        p.roznamcha_entry_id
          ? sql`select rl.payment_entry_type, rl.entry_serial_number, rl.debit::float8 as debit, rl.credit::float8 as credit, rl.currency,
                       coalesce(ea.code, rl.account_number) as account_code, ea.id as account_id, ea.name as account_name
                from public.roznamcha_lines rl
                left join public.enterprise_accounts ea on ea.id = rl.enterprise_account_id
                where rl.roznamcha_entry_id = ${p.roznamcha_entry_id}::uuid order by rl.id`
          : Promise.resolve([] as any[]),
        sql`select p.id, p.kind::text as kind, p.status, p.entry_date, p.created_at, p.amount::float8 as amount, p.currency_code,
                   p.reference_no, p.source_transaction_type, p.created_by, p.posted_to_journal,
                   p.roznamcha_entry_id, p.debit_ledger_id, p.credit_ledger_id,
                   coalesce(p.super_admin_serial, re.super_admin_serial_number) as super_admin_serial,
                   coalesce(p.branch_serial, re.branch_transaction_serial_number) as branch_serial,
                   re.status as roznamcha_status,
                   dl.code as debit_code, dl.name as debit_name, cl.code as credit_code, cl.name as credit_name
            from public.purchase_order_payments p
            left join public.roznamcha_entries re on re.id = p.roznamcha_entry_id and re.deleted_at is null
            left join public.ledgers dl on dl.id = p.debit_ledger_id
            left join public.ledgers cl on cl.id = p.credit_ledger_id
            where p.local_purchase_id = ${id}::uuid and p.deleted_at is null and coalesce(p.status::text, '') <> 'cancelled'
            order by p.entry_date, p.created_at`,
      ]);

      const userIds = [p.created_by, ...paymentRows.map((r: any) => r.created_by)]
        .filter((v: unknown): v is string => typeof v === "string" && v.length > 0);
      const rawNames: Array<{ id: string; full_name: string | null }> = userIds.length
        ? await sql`select id, full_name from public.profiles where id = any(${userIds}::uuid[])`
        : [];
      const names = await localizeRecordNames<any>(rawNames as any[], "profiles", "full_name", lang).catch(() => rawNames);
      const nameOf = (uid: unknown) => (uid ? (names.find((n: any) => n.id === uid)?.full_name ?? null) : null);

      // Localized location names (approved record translations; the saved name is the fallback)
      const loc = async (table: string, rid: unknown, raw: unknown) => {
        if (!rid || !raw) return str(raw) || null;
        const [row] = await localizeRecordNames<any>([{ id: rid, name: raw }], table, "name", lang).catch(() => [{ name: raw }]);
        return str(row?.name) || str(raw) || null;
      };
      const [countryName, branchName, cityName] = await Promise.all([
        loc("countries", p.country_id, p.country_name),
        loc("country_branches", p.country_branch_id, p.branch_name),
        loc("city_branches", p.city_branch_id, p.city_name),
      ]);

      const accountRows = voucherLines.filter((l: any) => l.account_id).map((l: any) => ({ id: l.account_id, name: l.account_name }));
      const accountNames = accountRows.length
        ? await localizeRecordNames<any>(accountRows as any[], "enterprise_accounts", "name", lang).catch(() => accountRows)
        : [];
      const accountNameOf = (aid: unknown, raw: unknown) => (aid ? (accountNames.find((a: any) => a.id === aid)?.name ?? raw ?? null) : (raw ?? null));
      const drLine = voucherLines.find((l: any) => String(l.payment_entry_type) === "debit" || (num(l.debit) > 0 && !(num(l.credit) > 0)));
      const crLine = voucherLines.find((l: any) => String(l.payment_entry_type) === "credit" || (num(l.credit) > 0 && !(num(l.debit) > 0)));

      // The supplier ledger a payment debits (ledgers row for the booking's CR account; the payment API resolves the same way).
      const supplierCode = str(crLine?.account_code ?? p.sales_account_no);
      const [supplierLedger] = supplierCode
        ? await sql`select id from public.ledgers where code = ${supplierCode} and deleted_at is null
                    order by case when country_id = ${p.country_id} then 0 else 1 end limit 1`.catch(() => [] as any[])
        : [];

<<<<<<< HEAD
      const currency = str(p.purchase_currency || p.local_currency).toUpperCase() || "AED";
      const total = num(p.final_cost ?? p.purchase_cost);
=======
      const debitAmount = num(drLine?.debit);
      const bookingCcy = str(drLine?.currency).toUpperCase();
      const bookingPosting = debitAmount > 0 && debitAmount === num(crLine?.credit) &&
        /^[A-Z]{3}$/.test(bookingCcy) && bookingCcy === str(crLine?.currency).toUpperCase()
        ? { amount: debitAmount, currency: bookingCcy } : null;

      const { total, ...currency } = localPaymentStatementMoney(p);
>>>>>>> origin/main
      const billNo = localPurchaseBillNo(p);

      const verifiedOf = (r: any) =>
        r.status === "posted" && r.posted_to_journal === true && !!r.roznamcha_entry_id && !!r.debit_ledger_id && !!r.credit_ledger_id && r.kind !== "booking";
      const payments = paymentRows.map((r: any) => ({
        id: String(r.id),
        kind: String(r.kind || ""),
        status: r.status ?? null,
        entryDate: r.entry_date ? new Date(r.entry_date).toISOString().slice(0, 10) : null,
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : null,
        amount: num(r.amount),
        currency: r.currency_code ?? null,
        referenceNo: r.reference_no ?? null,
        method: null, // source_transaction_type is an internal code (local_purchase_payment), not a payment method
        roznamchaSerial: r.super_admin_serial ?? r.branch_serial ?? null,
        debitAccount: [r.debit_code, r.debit_name].filter(Boolean).join(" — ") || null,
        creditAccount: [r.credit_code, r.credit_name].filter(Boolean).join(" — ") || null,
        createdBy: nameOf(r.created_by),
        verified: verifiedOf(r),
      }));
      const statement = buildPaymentStatement({
        billNo,
        billDate: p.loading_date ? new Date(p.loading_date).toISOString().slice(0, 10) : p.created_at ? new Date(p.created_at).toISOString().slice(0, 10) : null,
        total,
<<<<<<< HEAD
        currency,
        payments,
      });
      const verifiedAdvance = payments.filter((x) => x.verified && x.kind === "advance" && (!x.currency || x.currency.toUpperCase() === currency)).reduce((s, x) => s + x.amount, 0);

      const items = Array.isArray(p.line_items) && p.line_items.length
        ? p.line_items
        : [{ goodsName: p.goods_name, brand: p.brand, size: p.size, quantityCount: p.quantity_kgs, quantityName: p.quantity_name, totalGrossWeight: p.total_gross_weight, netWeight: p.net_weight, purchaseRate: p.purchase_rate, priceType: p.rate_type, finalCost: total }];
=======
        currency: currency.purchase,
        payments,
      });
      const verifiedAdvance = payments.filter((x) => x.kind === "advance" && countsForCurrency(x, currency.purchase)).reduce((s, x) => s + x.amount, 0);

      const items = Array.isArray(p.line_items) && p.line_items.length
        ? p.line_items
        : [{ goodsName: p.goods_name, brand: p.brand, size: p.size, quantityCount: p.quantity_kgs, quantityName: p.quantity_name, totalGrossWeight: p.total_gross_weight, netWeight: p.net_weight, purchaseRate: p.purchase_rate, priceType: p.rate_type, purchaseCost: p.purchase_cost }];
>>>>>>> origin/main
      const goods = items.map((it: any) => ({
        name: str(it.goodsName || it.goods_name || p.goods_name) || null,
        brand: str(it.brand) || null,
        size: str(it.size) || null,
        qty: num(it.quantityCount ?? it.quantityKgs ?? it.quantity),
        unit: str(it.quantityName || p.quantity_name) || null,
        grossKg: num(it.totalGrossWeight),
        netKg: num(it.netWeight),
        rate: num(it.purchaseRate),
        rateType: str(it.priceType || p.rate_type) || null,
<<<<<<< HEAD
        amount: num(it.finalCost ?? it.purchaseCost),
=======
        amount: num(it.purchaseCost ?? it.amount),
>>>>>>> origin/main
      }));
      const charges = (Array.isArray(p.extra_charges) ? p.extra_charges : []).map((c: any) => ({ name: str(c.name || c.label || c.type) || null, amount: num(c.amount) }));
      const condition = classifyLocalPurchaseCondition(p.payment_mode);
      const dueMatch = str(p.payment_mode).match(/(?:Due|Bal Due):\s*(\d{4}-\d{2}-\d{2})/i);

      return {
        id: p.id,
        billNo,
        contractNo: localPurchaseContractRef(p) || null,
        status: p.status,
        posted: !!p.roznamcha_entry_id,
        createdAt: p.created_at,
        createdBy: nameOf(p.created_by),
        billDate: statement.rows[0].date,
        location: {
          countryId: p.country_id, countryBranchId: p.country_branch_id, cityBranchId: p.city_branch_id,
          country: countryName, branch: branchName, city: cityName,
        },
        supplierName: p.supplier_name ?? null,
        purchaseAccount: {
          code: drLine?.account_code ?? p.purchase_account_no ?? null,
          name: accountNameOf(drLine?.account_id, drLine?.account_name),
          accountId: drLine?.account_id ?? null,
        },
        supplierAccount: {
          code: crLine?.account_code ?? p.sales_account_no ?? null,
          name: accountNameOf(crLine?.account_id, crLine?.account_name) ?? p.supplier_name ?? null,
          accountId: crLine?.account_id ?? null,
          ledgerId: supplierLedger?.id ?? null,
        },
        bookingSerials: {
          journal: p.journal_serial_no, debit: p.debit_journal_serial, credit: p.credit_journal_serial,
          superAdmin: p.super_admin_serial, country: p.country_serial, branch: p.branch_serial,
          debitLine: drLine?.entry_serial_number ?? null, creditLine: crLine?.entry_serial_number ?? null,
        },
<<<<<<< HEAD
=======
        bookingPosting,
>>>>>>> origin/main
        goods,
        charges,
        tax: { apply: str(p.apply_tax).toLowerCase() === "yes", type: p.tax_type ?? null, percent: num(p.tax_percentage), amount: num(p.tax_amount) },
        transport: {
          shippingMode: p.shipping_mode ?? null, truckNo: p.truck_no ?? null, driverName: p.driver_name ?? null, driverPhone: p.driver_phone ?? null,
          route: str(p.loading_details?.route) || null, loadingDate: p.loading_date ? new Date(p.loading_date).toISOString().slice(0, 10) : null,
          warehouse: p.warehouse_name ?? null, loadingStatus: p.loading_status ?? null,
          totalGrossKg: num(p.total_gross_weight), totalNetKg: num(p.net_weight),
        },
<<<<<<< HEAD
        currency: {
          purchase: currency, local: str(p.local_currency).toUpperCase() || currency, rate: num(p.exchange_rate) || 1,
          purchaseCost: num(p.purchase_cost), finalCost: total,
        },
=======
        currency,
>>>>>>> origin/main
        terms: {
          condition, paymentMode: p.payment_mode ?? null, dueDate: dueMatch?.[1] ?? null,
          advancePercent: num(p.advance_percentage),
        },
        remarks: p.remarks ?? null,
        paymentReport: str(p.loading_details?.reports?.payment?.text) || null,
        statement,
<<<<<<< HEAD
=======
        paymentEntryLimit: localPaymentEntryLimit(p, payments, p.has_payment_rows === true, statement),
>>>>>>> origin/main
        payments,
        nextKind: nextPaymentKind(p, verifiedAdvance),
      };
    });
    return apiOk(out);
  } catch (error) {
    return handleApiError(error);
  }
}
