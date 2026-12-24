"use client";

import { paymentSourceParam, withPaymentSource } from "@/lib/journal/payment-options";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PurchaseApprovedHeader, type PapCountryRow, type PapStageRow, type PapAdvanceCardsData } from "@/components/purchase-ui/purchase-approved-header";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { countryLabel } from "@/lib/purchase-ui/country-name";
import { fmtInt, fmtMoney, fmtPct, type MoneyUnit } from "@/lib/purchase-ui/money-unit";
import { postedSummary, sumVerified, type PaymentSource } from "@/lib/journal/posted-payment-summary";
import { usePostedPaymentRegister } from "@/lib/journal/use-posted-payment-register";

/**
 * Approved header (yellow summary · blue payment types · green countries) for the ten Journal payment pages:
 *   Purchase Payments — Advance, Endorsement, Credit, Remaining, Purchase Payment History, Final
 *   Sales Payments    — Advance / Receipt, Credit / Receipt, Remaining / Receipt, Sales Payment History
 *
 * PRESENTATION ONLY. The figures are plain sums of data the page already has (its RBAC-scoped order rows) and of the REAL payment records
 * from the read-only list APIs (/api/erp/purchases/payments, /api/erp/sales/payments). Nothing is posted, edited or converted here:
 * money follows lib/purchase-ui/money-unit (one currency as is; mixed → USD only when every currency has a rate; else "—").
 * Payment-type rows are links to the EXISTING routes — no new pages.
 */
/** A payment-type tab stays inside the Payment Option the user is on (Booking / Local, from ?source=). */
function keepPaymentOption(route: string): string {
  const current = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("source") : null;
  return withPaymentSource(route, paymentSourceParam(current));
}

export type PayModule = "purchase" | "sales";
export type ModuleRow = {
  id: string;
  country: string;
  currency: string;
  total: number;
  paid: number;
  due: number;
  settled: boolean;
  /** purchase only: the bill's payment condition is "endorsement" */
  endorsement?: boolean;
};
type ModulePayment = { orderId: string; kind: string; amount: number; currency: string };

const num = (v: unknown) => { const x = Number(v ?? 0); return Number.isFinite(x) ? x : 0; };

/** Real payment records of the module (posted entries; the system "booking" entry is not a user payment). `null` while loading / unavailable. */
export function useModulePayments(module: PayModule): ModulePayment[] | null {
  const [list, setList] = useState<ModulePayment[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    const url = module === "purchase" ? "/api/erp/purchases/payments?limit=500" : "/api/erp/sales/payments?limit=500";
    void fetch(url, { credentials: "include", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled || !j?.ok) return;
        const raw: any[] = j.data?.payments ?? [];
        setList(
          raw
            .filter((p) => String(p.status ?? "posted").toLowerCase() === "posted")
            .map((p) => module === "purchase"
              ? { orderId: String(p.purchase_order_id ?? p.local_purchase_id ?? ""), kind: String(p.kind ?? ""), amount: num(p.amount), currency: String(p.currency_code ?? "USD").toUpperCase() }
              : { orderId: String(p.sales_order_id ?? ""), kind: String(p.payment_kind ?? ""), amount: num(p.amount), currency: String(p.currency_code ?? "USD").toUpperCase() })
        );
      })
      .catch(() => { /* leave null → the payment-type amounts show "—" */ });
    return () => { cancelled = true; };
  }, [module]);
  return list;
}

type TypeDef = { key: string; labelEn: string; route: string; pick: (p: ModulePayment, ctx: { endorsement: Set<string>; settled: Set<string> }) => boolean; tone: PapStageRow["tone"]; valueTone: PapStageRow["valueTone"] };

const PURCHASE_TYPES: TypeDef[] = [
  { key: "advance", labelEn: "Advance Payment", route: "/dashboard/journal/purchase-order-payment/advance", pick: (p) => p.kind === "advance", tone: "purple", valueTone: "blue" },
  { key: "endorsement", labelEn: "Endorsement Payment", route: "/dashboard/journal/purchase-order-payment/endorsement", pick: (p, c) => p.kind === "advance" && c.endorsement.has(p.orderId), tone: "blue", valueTone: "blue" },
  { key: "credit", labelEn: "Credit Payment", route: "/dashboard/journal/purchase-order-payment/credit", pick: (p) => p.kind === "credit", tone: "red", valueTone: "red" },
  { key: "remaining", labelEn: "Remaining Payment", route: "/dashboard/journal/purchase-order-payment/remaining", pick: (p) => p.kind === "remaining", tone: "green", valueTone: "green" },
  { key: "history", labelEn: "Purchase Payment History", route: "/dashboard/journal/purchase-order-payment/history", pick: () => true, tone: "purple", valueTone: "blue" },
  { key: "final", labelEn: "Final Payment", route: "/dashboard/journal/purchase-order-payment/final", pick: (p, c) => c.settled.has(p.orderId), tone: "green", valueTone: "green" },
];
const SALES_TYPES: TypeDef[] = [
  { key: "advance", labelEn: "Advance Payment / Receipt", route: "/dashboard/journal/sales-order-payment/advance", pick: (p) => p.kind === "advance", tone: "purple", valueTone: "blue" },
  { key: "credit", labelEn: "Credit Payment / Receipt", route: "/dashboard/journal/sales-order-payment/credit", pick: (p) => p.kind === "credit", tone: "blue", valueTone: "blue" },
  { key: "remaining", labelEn: "Remaining Payment / Recovery", route: "/dashboard/journal/sales-order-payment/remaining", pick: (p) => p.kind === "remaining", tone: "red", valueTone: "red" },
  { key: "history", labelEn: "Sales Payment History", route: "/dashboard/journal/sales-order-payment/history", pick: () => true, tone: "green", valueTone: "green" },
  { key: "final", labelEn: "Final Payment", route: "/dashboard/journal/sales-order-payment/final", pick: (p, c) => c.settled.has(p.orderId), tone: "green", valueTone: "green" },
];

export function PaymentModuleHeader({
  module, title, activeKey, scopeCountry, scopeBranch, fromDate, toDate, source, refreshOn, toolbar, onCountryOpen, translateLabel,
  branchScopeInfo,
}: {
  module: PayModule;
  /** page title, already translated */
  title: string;
  /** which of the module's pages is open (used only to mark it) */
  activeKey?: string;
  rows: readonly ModuleRow[];
  payments: ModulePayment[] | null;
  rates?: Record<string, number>;
  scopeCountry?: string;
  scopeBranch?: string;
  fromDate?: string | null;
  toDate?: string | null;
  source?: PaymentSource;
  refreshOn?: unknown;
  toolbar: ReactNode;
  onCountryOpen?: (country: string) => void;
  /** translates a menu/page label with the ERP's existing header/menu dictionary (the same words as the sidebar) */
  translateLabel: (label: string) => string;
  summaryBillCounts?: {
    total: { totalBills: number; paidBills: number; remainingBills: number; onFilterTotal?: () => void; onFilterPaid?: () => void; onFilterRemaining?: () => void };
    booking: { totalBills: number; paidBills: number; remainingBills: number; onFilterTotal?: () => void; onFilterPaid?: () => void; onFilterRemaining?: () => void };
    local: { totalBills: number; paidBills: number; remainingBills: number; onFilterTotal?: () => void; onFilterPaid?: () => void; onFilterRemaining?: () => void };
  };
  branchScopeInfo?: {
    countryCode?: string;
    branchCode?: string;
    userCode?: string;
    userName?: string;
    role?: string;
  };
  advanceCards?: PapAdvanceCardsData;
}) {
  const s = useErpScreen("pap");
  const router = useRouter();
  const types = module === "purchase" ? PURCHASE_TYPES : SALES_TYPES;

  // The four options share this report, not the cached order totals or today's FX.
  // A missing/unverified register must never fall back to credit_amount or a fabricated zero.
  const register = usePostedPaymentRegister(module, source, refreshOn);
  const norm = (value: string) => value.trim().toLowerCase();
  const m = useMemo(() => {
    const showUsd = register.data?.showUsd === true;
    const scopeRows = (register.data?.rows ?? []).filter(r =>
      (!scopeCountry || scopeCountry === "All Countries" || norm(r.country) === norm(scopeCountry)) &&
      (!scopeBranch || scopeBranch === "All Branches" || norm(r.branch) === norm(scopeBranch)));
    const billRows = scopeRows.filter(r =>
      (!fromDate || !r.postingDate || r.postingDate >= fromDate) &&
      (!toDate || !r.postingDate || r.postingDate <= toDate));
    const summarized = postedSummary(billRows, showUsd);
    const known = register.data !== null;
    const unit: MoneyUnit = !known ? { kind: "none" } : summarized.currency === "USD" && showUsd ? { kind: "usd" } :
      summarized.currency ? { kind: "native", cur: summarized.currency } : { kind: "none" };
    const context = {
      endorsement: new Set(scopeRows.filter(r => r.endorsement).map(r => r.id)),
      settled: new Set(scopeRows.filter(r => r.due === 0 && r.total !== null).map(r => r.id)),
    };
    const mine = scopeRows.flatMap(bill => bill.payments.filter(p => (!fromDate || !p.date || p.date >= fromDate) && (!toDate || !p.date || p.date <= toDate)).map(p => ({ ...p, orderId: bill.id,
      amount: (showUsd ? p.usd : p.local) ?? 0, currency: showUsd ? "USD" : bill.currency,
      verifiedAmount: showUsd ? p.usd : p.local })));
    const uncertain = scopeRows.some(r => r.issues.includes("Unverified voucher"));
    const stageCurrencies = new Set(mine.map(p => p.currency).filter(Boolean));
    const pUnit: MoneyUnit = known && stageCurrencies.size === 1 && !showUsd ? { kind: "native", cur: [...stageCurrencies][0] } : unit;
    const typeTotals = types.map(def => {
      const list = mine.filter(p => def.pick(p, context));
      return { def, count: known && !uncertain ? list.length : null,
        value: known && !uncertain && pUnit.kind !== "none" ? sumVerified(list.map(p => p.verifiedAmount)) : null };
    });
    const byCountry = new Map<string, typeof billRows>();
    billRows.forEach(r => { (byCountry.get(r.country) ?? byCountry.set(r.country, []).get(r.country)!).push(r); });
    const countries = Array.from(byCountry.entries()).map(([name, list]) => {
      const v = postedSummary(list, showUsd);
      const u: MoneyUnit = showUsd ? { kind: "usd" } : v.currency ? { kind: "native", cur: v.currency } : { kind: "none" };
      return { name, count: list.length, text: fmtMoney(u, v.total) };
    }).sort((a,b) => b.count-a.count);
    return { unit, total: known ? summarized.total : null, paid: known ? summarized.paid : null,
      due: known ? summarized.due : null, pUnit, typeTotals, countries, count: billRows.length, issues: summarized.issues };
  }, [register.data, scopeCountry, scopeBranch, fromDate, toDate, types]);

  const scope = (scopeCountry ? countryLabel(scopeCountry, s.t) : "") ||
    (m.countries.length === 1 && m.countries[0].name !== "—" ? countryLabel(m.countries[0].name, s.t) : "") || s.t("allCountries", "All Countries");
  const f = (v: number | null) => fmtMoney(m.unit, v);
  const isPurchase = module === "purchase";
  const note = register.failed ? translateLabel("Report unavailable") : !register.data ? translateLabel("Loading") : m.issues ? `${fmtInt(m.issues)} ${translateLabel("Requires review")}` : `${fmtInt(m.count)} ${s.t("records", "Records")}`;

  const stageRows: PapStageRow[] = m.typeTotals.map(({ def, count, value }) => ({
    key: def.key,
    label: translateLabel(def.labelEn),
    value: fmtMoney(m.pUnit, value),
    count: count === null ? "—" : fmtInt(count),
    tone: def.tone,
    valueTone: def.valueTone,
    onClick: def.key === activeKey ? undefined : () => router.push(keepPaymentOption(def.route)),
  }));
  const countryRows: PapCountryRow[] = m.countries.map((c) => ({
    key: c.name, name: /^unknown country$/i.test(c.name) ? translateLabel("Unknown Country") : countryLabel(c.name, s.t), value: c.text, count: fmtInt(c.count),
    onClick: onCountryOpen && c.name !== "—" ? () => onCountryOpen(c.name) : undefined,
  }));

    const isGlobalViewer = !branchScopeInfo || /SUPER/i.test(String(branchScopeInfo.role ?? "")) || branchScopeInfo.countryCode === "ALL";
    return (
      <PurchaseApprovedHeader
        page="payment-module"
        title={title}
        crumbModule={isPurchase ? s.t("purchase", "Purchase") : s.t("sales", "Sales")}
        toolbar={<>{toolbar}<a className="dgt-pa-ctrl" href={"/dashboard/journal/posted-payment-spreadsheet?" + new URLSearchParams({ area: module, source: source || "all" })}>{translateLabel("Posting Spreadsheet")}</a></>}
        summary={{
          title: `${isPurchase ? s.t("paymentSummary", "Purchase Summary") : s.t("salesSummary", "Sales Summary")} (${scope})`,
          subtitle: s.t("currentPeriod", "Current period"),
          metrics: [
            { label: isPurchase ? s.t("totalPurchaseBills", "Total Purchase Bills") : s.t("totalSalesBills", "Total Sales Bills"), value: f(m.total), note, tone: "dark" },
            { label: isPurchase ? s.t("totalPaid", "Total Paid Payments") : s.t("totalReceived", "Total Received"), value: f(m.paid), note: fmtPct(m.paid, m.total) ? `${fmtPct(m.paid, m.total)} ${s.t("paid", "Paid Payment")}` : undefined, tone: "green" },
            { label: isPurchase ? s.t("remainingBalance", "Remaining Balance") : s.t("receivableBalance", "Receivable Balance"), value: f(m.due), note: fmtPct(m.due, m.total) ? `${fmtPct(m.due, m.total)} ${s.t("outstanding", "Outstanding")}` : undefined, tone: "red" },
          ],
          // Owner-approved flat design (Dec 2026): the summary card shows the three totals only — no table inside the card.
          summaryRows: undefined,
        }}
        // Payment Type = one flat row per payment page with its real total and count (no nested two-currency table).
        stages={{ title: `${s.t("paymentType", "Payment Type")} (${scope})`, subtitle: s.t("currentPeriod", "Current period"), rows: stageRows }}
        // Third card follows the role: Super Admin sees the countries list, everyone else sees their own branch / user.
        countries={{ title: `${s.t("countries", "Countries")} (${countryRows.length})`, subtitle: scope, rows: countryRows, emptyLabel: "—", branchScopeInfo: isGlobalViewer ? undefined : branchScopeInfo }}
        advanceCards={undefined}
      />
    );
}

/** Module rows from the Purchase order rows the Journal pages already load (same fields the journal's own table reads). */
export function purchaseOrdersToModuleRows(orders: readonly any[]): ModuleRow[] {
  return orders.map((o) => {
    const total = num(o.order_total);
    const paid = num(o.advance_paid) + num(o.remaining_paid) + (o.order_type === "local_purchase" ? 0 : num(o.credit_amount));
    const due = o.remaining_due === null || o.remaining_due === undefined ? Math.max(0, total - paid) : Math.max(0, num(o.remaining_due));
    const status = String(o.payment_status || "").toLowerCase();
    const form = o.form_data?.form || {};
    return {
      id: String(o.id),
      country: String(o.countryName || o.country_name || o.countries?.name || "—"),
      currency: String(o.currency_code || o.purchase_currency || "USD").toUpperCase(),
      total, paid, due,
      settled: status === "paid" || status === "completed" || (total > 0 && due <= 0.01),
      endorsement: String(form.paymentType || form.paymentCondition || "").toLowerCase().includes("endorsement"),
    };
  });
}
