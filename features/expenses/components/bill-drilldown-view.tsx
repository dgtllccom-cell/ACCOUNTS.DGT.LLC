"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, RefreshCw, Printer, Package, FileText, Receipt, Coins, Layers,
  TrendingUp, TrendingDown, BookCheck, CreditCard, ScrollText, History, Loader2
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { openScopedGenericReport, type GenericReportColumn } from "@/lib/reports/open-scoped-report";
import { Th } from "@/components/ui/translated-th";

type Money = {
  originalCurrency: string;
  originalAmount: number;
  effectiveRate: number;
  convertedAmount: number;
  functionalCurrency: string;
};

function fmt(n: number | null | undefined) {
  return Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function qtyFmt(n: number | null | undefined) {
  return Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 4 });
}
function dt(v: string | null | undefined) {
  return v ? new Date(v).toLocaleDateString("en-GB") : "—";
}

export function BillDrilldownView({ id, lang: langProp, focusExpenseBillId }: { id: string; lang?: string; focusExpenseBillId?: string | null }) {
  const s = useErpScreen("bexp", langProp);
  const scope = useErpScope();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/erp/bill-expenses/${id}/drilldown`);
      const j = await res.json();
      if (!res.ok || !j?.ok) throw new Error(j?.error?.message || `HTTP ${res.status}`);
      setData(j.data);
    } catch (e: any) {
      setError(e?.message || "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!loading && focusExpenseBillId) document.getElementById("bill-expense-lines")?.scrollIntoView?.({ block: "start" });
  }, [loading, focusExpenseBillId]);

  const money = (m: Money | null | undefined) => {
    if (!m) return "—";
    if (m.originalCurrency === m.functionalCurrency || m.effectiveRate === 1) {
      return `${m.functionalCurrency} ${fmt(m.convertedAmount)}`;
    }
    return `${m.originalCurrency} ${fmt(m.originalAmount)} × ${m.effectiveRate} = ${m.functionalCurrency} ${fmt(m.convertedAmount)}`;
  };

  function printA4() {
    if (!data) return;
    const fc = data.functionalCurrency;
    const cols: GenericReportColumn[] = [
      { key: "rowSerial", label: s.t("dd_col_sr", "Sr"), align: "center" },
      { key: (r: any) => r.expenseBill?.serialNo || "—", label: s.t("dd_col_serial", "Serial No.") },
      { key: (r: any) => [r.branchName, r.userName].filter(Boolean).join(" · ") || "—", label: `${s.t("dd_branch", "Branch")} / ${s.t("dd_col_user", "User")}` },
      { key: (r: any) => s.t(`etype_${r.expenseType}`, r.expenseType), label: s.t("dd_col_type", "Expense Type") },
      { key: (r: any) => r.details || "—", label: s.t("dd_col_details", "Details") },
      { key: (r: any) => money(r.amount), label: s.t("dd_col_amount", "Amount") },
      { key: (r: any) => `${r.taxPct}%`, label: s.t("dd_col_tax", "Tax"), align: "right" },
      { key: (r: any) => `${fc} ${fmt(r.grandAmount)}`, label: s.t("dd_col_grand", "Grand (Functional)"), align: "right" },
      { key: (r: any) => (r.postingStatus === "posted" ? (r.roznamcha?.journalNo || s.t("posting_posted", "Posted")) : s.t("posting_unposted", "Not posted")), label: s.t("dd_col_posting", "Accounting") },
      { key: (r: any) => [r.expenseAccount?.code, r.expenseAccount?.name].filter(Boolean).join(" — ") || "—", label: s.t("dd_col_dr", "DR Account (Debit)") },
      { key: (r: any) => [r.counterAccount?.code, r.counterAccount?.name].filter(Boolean).join(" — ") || "—", label: s.t("dd_col_cr", "CR Account (Credit)") }
    ];
    void openScopedGenericReport({
      title: s.t("dd_report_title", "Bill Cost & Profit — Drill-down"),
      subtitle: `${data.bill.billNo || "—"} · ${data.bill.branchLabel}`,
      lang: langProp,
      columns: cols,
      rows: (data.expenseLines || []) as Record<string, unknown>[],
      orientation: "landscape",
      countryId: scope.lockedCountryId ?? data.bill.country?.id ?? null,
      countryBranchId: scope.lockedCountryBranchId,
      cityBranchId: scope.lockedCityBranchId,
      countryName: scope.countryName ?? data.bill.country?.name,
      branchName: scope.branchDisplayName ?? data.bill.branchLabel,
      printedBy: scope.userName,
      filters: [
        { label: s.t("dd_bill_no", "Bill No."), value: data.bill.billNo || "—" },
        { label: s.t("dd_source", "Source"), value: s.t(`tab_${data.bill.sourceModule}`, data.bill.sourceModule) },
        { label: s.t("dd_party", "Party"), value: data.bill.party?.name || "—" },
        { label: s.t("dd_date", "Bill Date"), value: dt(data.bill.billDate) }
      ],
      summary: {
        [s.t("dd_original_cost", "Original Bill (Functional)")]: `${fc} ${fmt(data.cost.originalBillFunctional)}`,
        [s.t("dd_expense_total", "Posted Expense Total")]: `${fc} ${fmt(data.cost.postedExpenseTotal)}`,
        ...(data.expenseTotals.draft > 0 ? { [s.t("dd_unposted_total", "Expenses not yet posted")]: `${fc} ${fmt(data.expenseTotals.draft)}` } : {}),
        [s.t("dd_final_total", "Final Total (Bill + all expenses)")]: `${fc} ${fmt(data.cost.originalBillFunctional + data.expenseTotals.all)}`,
        [s.t("dd_landed_cost", "Landed / Final Cost")]: `${fc} ${fmt(data.cost.landedCost)}`,
        [s.t("dd_qty_purchased", "Qty Purchased")]: qtyFmt(data.quantity.purchased),
        [s.t("dd_qty_sold", "Qty Sold")]: qtyFmt(data.quantity.sold),
        [s.t("dd_qty_remaining", "Qty Remaining")]: qtyFmt(data.quantity.remaining),
        [s.t("dd_remaining_value", "Remaining Value")]: `${fc} ${fmt(data.quantity.remainingValue)}`,
        [s.t("dd_revenue", "Revenue")]: `${fc} ${fmt(data.profitAndLoss.revenue)}`,
        [s.t("dd_profit", "Profit / Loss")]: data.profitAndLoss.profit == null ? "—" : `${fc} ${fmt(data.profitAndLoss.profit)}`
      }
    });
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> {s.t("loading", "Loading…")}
      </div>
    );
  }
  if (error || !data) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-rose-600">
          {error || s.t("dd_not_found", "Bill not found.")}
          <div className="mt-4">
            <Button variant="outline" size="sm" onClick={() => void load()}>
              <RefreshCw className="me-1 h-4 w-4" /> {s.t("retry", "Retry")}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const fc = data.functionalCurrency;
  const b = data.bill;
  const loadingHistory = data.loadingHistory || [];
  const pnl = data.profitAndLoss;
  const paidTotal = (data.payments || []).filter((p: any) => p.status === "posted").reduce((sum: number, p: any) => sum + Number(p.amount?.convertedAmount || 0), 0);
  const account = (a: any) => a ? [a.code, a.name].filter(Boolean).join(" — ") : "—";
  const profitPositive = (pnl.profit ?? 0) >= 0;

  const Section = ({ n, icon: Icon, title, children }: any) => (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {n}
          </span>
          <Icon className="h-4 w-4 text-slate-400" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-sm">{children}</CardContent>
    </Card>
  );

  const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
    <div className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-1.5 last:border-0 dark:border-slate-800">
      <span className="text-slate-500">{k}</span>
      <span className="font-medium text-slate-800 dark:text-slate-200">{v}</span>
    </div>
  );

  return (
    <section dir={s.dir} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/dashboard/bill-cost-profit">
            <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4" /></Button>
          </Link>
          <div>
            <h1 className="text-lg font-semibold">{s.t("dd_title", "Bill Cost, Expenses & Profit — Drill-down")}</h1>
            <p className="text-xs text-slate-500">
              {b.billNo || "—"} · {s.t(`tab_${b.sourceModule}`, b.sourceModule)} · {b.branchLabel}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="me-1 h-4 w-4" /> {s.t("refresh", "Refresh")}
          </Button>
          <Button variant="outline" size="sm" onClick={printA4}>
            <Printer className="me-1 h-4 w-4" /> {s.t("dd_print", "Print A4")}
          </Button>
        </div>
      </div>

      {/* KPI band */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: s.t("dd_original_cost", "Original Bill (Functional)"), value: data.cost.originalBillFunctional, icon: Receipt, note: "" },
          {
            label: s.t("dd_all_expenses", "Total Expenses"), value: data.expenseTotals.all ?? 0, icon: Coins,
            note: data.expenseTotals.draft > 0 ? `${s.t("dd_unposted_total", "Expenses not yet posted")}: ${fc} ${fmt(data.expenseTotals.draft)}` : ""
          },
          { label: s.t("dd_final_total", "Final Total (Bill + all expenses)"), value: data.cost.originalBillFunctional + (data.expenseTotals.all ?? 0), icon: Layers, note: "" },
          { label: s.t("dd_paid", "Paid"), value: paidTotal, icon: CreditCard, note: "" }
        ].map((c, i) => (
          <Card key={i} data-testid="bill-kpi">
            <CardContent className="pt-4">
              <div className="flex items-center gap-2 text-xs text-slate-500"><c.icon className="h-3.5 w-3.5 shrink-0" /> {c.label}</div>
              <div className="mt-1 text-base font-semibold tabular-nums"><bdi>{fc} {fmt(c.value)}</bdi></div>
              {c.note && <div className="mt-0.5 text-[11px] text-amber-700"><bdi>{c.note}</bdi></div>}
            </CardContent>
          </Card>
        ))}
      </div>

      <Section n={1} icon={Package} title={s.t("dd_s_goods", "Goods")}>
        {data.goods.length === 0 ? (
          <p className="text-slate-500">{s.t("dd_no_goods", "No goods lines on the source bill.")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-slate-500">
                  <Th className={s.textStart + " py-1"}>{s.t("dd_col_sr", "Sr")}</Th>
                  <Th className={s.textStart}>{s.t("dd_g_name", "Goods")}</Th>
                  <Th className={s.textStart}>{s.t("dd_g_variation", "Variation")}</Th>
                  <Th className={s.textEnd}>{s.t("dd_g_qty", "Qty")}</Th>
                  <Th className={s.textEnd}>{s.tGlobal("plr.col_gross_weight", "Gross Weight")}</Th>
                  <Th className={s.textEnd}>{s.tGlobal("plr.col_net_weight", "Net Weight")}</Th>
                  <Th className={s.textEnd}>{s.t("dd_g_rate", "Rate")}</Th>
                  <Th className={s.textEnd}>{s.t("dd_g_amount", "Amount")}</Th>
                </tr>
              </thead>
              <tbody>
                {data.goods.map((g: any) => (
                  <tr key={g.row} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="py-1">{g.row}</td>
                    <td>{g.name}</td>
                    <td>{g.variation || "—"}</td>
                    <td className={s.textEnd + " tabular-nums"}>{qtyFmt(g.qty)}</td>
                    <td className={s.textEnd + " tabular-nums"}>{g.grossWeightKgs == null ? "—" : qtyFmt(g.grossWeightKgs)}</td>
                    <td className={s.textEnd + " tabular-nums"}>{qtyFmt(g.weightKgs)}</td>
                    <td className={s.textEnd + " tabular-nums"}><bdi>{g.rate ? `${g.currency ? `${g.currency} ` : ""}${fmt(g.rate)}${g.rateBasis ? ` / ${g.rateBasis}` : ""}` : "—"}</bdi></td>
                    <td className={s.textEnd + " tabular-nums"}><bdi>{g.amount ? `${g.currency ? `${g.currency} ` : ""}${fmt(g.amount)}` : "—"}</bdi></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section n={2} icon={CreditCard} title={s.t("dd_s_payments", "Payments")}>
        {data.payments.length === 0 ? (
          <p className="text-slate-500">{s.t("dd_no_payments", "No payments recorded against the source bill.")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-slate-500">
                  <Th className={s.textStart + " py-1"}>{s.t("dd_p_date", "Date")}</Th>
                  <Th className={s.textStart}>{s.t("dd_p_kind", "Kind")}</Th>
                  <Th className={s.textStart}>{s.t("dd_p_ref", "Reference")}</Th>
                  <Th className={s.textEnd}>{s.t("dd_col_amount", "Amount")}</Th>
                  <Th className={s.textStart}>{s.t("dd_p_status", "Status")}</Th>
                </tr>
              </thead>
              <tbody>
                {data.payments.map((p: any) => (
                  <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="py-1">{dt(p.date)}</td>
                    <td>{p.kind || "—"}</td>
                    <td>{p.referenceNo || "—"}</td>
                    <td className={s.textEnd + " tabular-nums"}>{money(p.amount)}</td>
                    <td>{p.status || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div id="bill-expense-lines">
        <Section n={3} icon={Coins} title={s.t("dd_s_expenses", "Related Expense Bills")}>
          {data.expenseLines.length === 0 ? (
            <p className="text-slate-500">{s.t("dd_no_expenses", "No additional expenses recorded.")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-xs" data-testid="bill-expense-table">
                <thead>
                  <tr className="border-b-2 border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {[
                      s.t("dd_col_sr", "Sr"), s.t("dd_col_serial", "Serial No."), s.t("dd_branch", "Branch"), s.t("dd_col_user", "User"),
                      s.t("dd_col_roznamcha", "Roznamcha"), s.t("dd_col_type", "Expense Type"), s.t("dd_col_details", "Details"),
                      s.t("dd_col_grand", "Grand (Functional)"), s.t("dd_col_dr", "DR Account (Debit)"), s.t("dd_col_cr", "CR Account (Credit)")
                    ].map((label, i) => <Th key={i} className={`px-2 py-2 ${i === 7 ? s.textEnd : s.textStart}`}>{label}</Th>)}
                  </tr>
                </thead>
                <tbody>
                  {data.expenseLines.map((l: any) => (
                    <tr key={l.id} data-focused={focusExpenseBillId != null && l.expenseBill?.id === focusExpenseBillId ? "true" : undefined}
                      className="border-b border-slate-100 align-top data-[focused=true]:bg-amber-50 dark:border-slate-800 dark:data-[focused=true]:bg-amber-950/40">
                      <td className="px-2 py-2">{l.rowSerial}</td>
                      <td className="whitespace-nowrap px-2 py-2 font-mono font-semibold" dir="ltr">{l.expenseBill?.serialNo || "—"}</td>
                      <td className="px-2 py-2">{l.branchName || "—"}</td>
                      <td className="px-2 py-2"><bdi>{l.userName || "—"}</bdi></td>
                      <td className="whitespace-nowrap px-2 py-2">
                        {l.postingStatus === "posted" ? (
                          <span className="text-emerald-700">
                            <span className="font-mono">{l.roznamcha?.journalNo || s.t("posting_posted", "Posted")}</span>
                            {l.roznamcha?.voucherNo && <span className="block font-mono text-[10px] text-slate-500">{l.roznamcha.voucherNo}</span>}
                          </span>
                        ) : (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">{s.t("posting_unposted", "Not posted")}</span>
                        )}
                      </td>
                      <td className="px-2 py-2">{s.t(`etype_${l.expenseType}`, l.expenseType)}</td>
                      <td className="max-w-[260px] px-2 py-2 [overflow-wrap:anywhere]">{l.details || "—"}</td>
                      <td className={s.textEnd + " whitespace-nowrap px-2 py-2 font-mono tabular-nums"}>
                        <bdi>{fc} {fmt(l.grandAmount)}</bdi>
                        {l.amount?.originalCurrency !== fc && <span className="block text-[10px] text-slate-500"><bdi>{money(l.amount)}</bdi></span>}
                      </td>
                      <td className="px-2 py-2 font-medium text-emerald-700"><bdi>{account(l.expenseAccount)}</bdi></td>
                      <td className="px-2 py-2 font-medium text-rose-700"><bdi>{account(l.counterAccount)}</bdi></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="font-semibold">
                  <tr className="border-t-2 border-slate-300 dark:border-slate-700">
                    <td colSpan={7} className={s.textEnd + " px-2 py-2"}>{s.t("dd_all_expenses", "Total Expenses")}</td>
                    <td className={s.textEnd + " whitespace-nowrap px-2 py-2 tabular-nums"}><bdi>{fc} {fmt(data.expenseTotals.all)}</bdi></td>
                    <td colSpan={2} />
                  </tr>
                  <tr>
                    <td colSpan={7} className={s.textEnd + " px-2 pb-2"}>{s.t("dd_expense_total", "Posted Expense Total")}</td>
                    <td className={s.textEnd + " whitespace-nowrap px-2 pb-2 tabular-nums"}><bdi>{fc} {fmt(data.expenseTotals.posted)}</bdi></td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
              {data.expenseTotals.draft > 0 && (
                <p className="mt-2 text-xs text-amber-700">{s.t("dd_transfer_hint", "Not posted: the DR and CR accounts shown are booked only after the expense bill is transferred to Roznamcha.")}</p>
              )}
            </div>
          )}
        </Section>
      </div>

      <Section n={4} icon={BookCheck} title={s.t("dd_s_drcr", "DR / CR Entries (Journal · Ledger · Roznamcha)")}>
        {data.drCrEntries.length === 0 ? (
          <p className="text-slate-500">{s.t("dd_no_drcr", "No accounting entries posted yet.")}</p>
        ) : (
          <div className="space-y-3">
            {data.drCrEntries.map((e: any) => (
              <div key={e.id} className="rounded border border-slate-200 p-2 dark:border-slate-700">
                <div className="mb-1 flex flex-wrap justify-between gap-2 text-xs">
                  <Link
                    href={`/dashboard/roznamcha/super-admin?entry=${e.id}`}
                    className="font-medium text-indigo-600 hover:underline"
                  >
                    {e.journalNo || e.id.slice(0, 8)}
                  </Link>
                  <span className="text-slate-500">
                    {dt(e.entryDate)} · {s.t(`rzstatus_${e.status}`, e.status)}
                  </span>
                </div>
                <table className="w-full text-xs">
                  <tbody>
                    {e.lines.map((rl: any, i: number) => (
                      <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                        <td className="py-1">{rl.ledgerCode ? `${rl.ledgerCode} — ` : ""}{rl.ledgerName || rl.description || "—"}</td>
                        <td className={s.textEnd + " tabular-nums text-emerald-600"}>{rl.debit ? fmt(rl.debit) : ""}</td>
                        <td className={s.textEnd + " tabular-nums text-rose-600"}>{rl.credit ? fmt(rl.credit) : ""}</td>
                        <td className={s.textEnd + " text-slate-400"}>{rl.currency}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        )}
      </Section>

      {loadingHistory.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="flex flex-wrap items-center justify-between gap-3 text-base">
            <span>{s.tGlobal("plr.history_title", "Loading History")} · {b.billNo} [{new Set(loadingHistory.map((r: any) => r.sequence)).size}]</span>
            <Button variant="outline" size="sm" onClick={() => void openScopedGenericReport({
              title: s.tGlobal("plr.history_title", "Loading History"), subtitle: `${b.billNo} · ${b.branchLabel}`, lang: langProp,
              columns: [
                { key: "sequence", label: s.t("dd_col_sr", "Sr") },
                { key: (r: any) => [r.batchNo, r.loadingNo].filter(Boolean).join(" · "), label: s.tGlobal("rdue.col_loading_no", "Loading No.") },
                { key: (r: any) => dt(r.loadedAt), label: s.tGlobal("purchase.loading_date_label", "Loading Date") },
                { key: "containerNumber", label: s.tGlobal("plane.col_container", "Container") },
                { key: "blNumber", label: s.tGlobal("plane.col_bl", "BL no.") },
                { key: (r: any) => r.goodsName || data.goods.map((g: any) => g.name).join(", "), label: s.t("dd_g_name", "Goods") },
                { key: "quantity", label: s.t("dd_g_qty", "Qty") },
                { key: "grossWeight", label: s.tGlobal("plr.col_gross_weight", "Gross Weight") },
                { key: "netWeight", label: s.tGlobal("plr.col_net_weight", "Net Weight") },
                { key: (r: any) => r.finalAmount == null ? "—" : `${r.currency || fc} ${fmt(r.finalAmount)}`, label: s.t("dd_col_grand", "Grand (Functional)") },
                { key: "destination", label: s.tGlobal("plane.confirm_destination_select", "Select Applicable Destination") },
              ], rows: loadingHistory, orientation: "landscape", countryId: scope.lockedCountryId ?? b.country?.id,
              countryBranchId: scope.lockedCountryBranchId, cityBranchId: scope.lockedCityBranchId, branchName: b.branchLabel, printedBy: scope.userName,
              filters: [ { label: s.tGlobal("purchase.purchase_account_short_title", "Purchase Account"), value: data.sourceBill?.purchaseAccountNo || b.party?.accountNo || "—" },
                { label: s.tGlobal("purchase.sales_account_short_title", "Sales Account"), value: data.sourceBill?.salesAccountNo || "—" },
                { label: s.t("dd_date", "Bill Date"), value: dt(b.billDate || b.transactionDate) } ],
              summary: { [s.t("dd_original_cost", "Original Bill (Functional)")]: `${fc} ${fmt(data.cost.originalBillFunctional)}` },
            })}><Printer className="me-1 h-4 w-4" />{s.t("dd_print", "Print A4")}</Button>
          </CardTitle></CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-start text-sm" data-testid="bill-loading-journal">
              <thead><tr className="border-b bg-amber-50 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {[s.tGlobal("rdue.col_loading_no", "Loading No."), s.tGlobal("purchase.loading_date_label", "Loading Date"), s.tGlobal("plane.col_container", "Container"), s.tGlobal("plane.col_bl", "BL no."), s.t("dd_g_name", "Goods"), s.t("dd_g_qty", "Qty"), s.tGlobal("plr.col_gross_weight", "Gross Weight"), s.tGlobal("plr.col_net_weight", "Net Weight"), s.t("dd_col_grand", "Grand (Functional)"), s.t("dd_col_posting", "Accounting"), s.t("col_actions", "Actions")].map((label, i) => <Th key={i} className="px-3 py-2 text-start">{label}</Th>)}
              </tr></thead>
              <tbody>{loadingHistory.map((r: any) => <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800">
                <td className="px-3 py-3 font-mono">{b.billNo} [{r.sequence}]<div className="text-xs text-slate-500">{[r.batchNo, r.loadingNo].filter(Boolean).join(" · ") || "—"}</div></td>
                <td className="px-3 py-3">{dt(r.loadedAt)}</td><td className="px-3 py-3 font-mono">{r.containerNumber || "—"}</td><td className="px-3 py-3 font-mono">{r.blNumber || "—"}</td>
                <td className="px-3 py-3">{r.goodsName || data.goods.map((g: any) => g.name).join(", ") || "—"}</td><td className="px-3 py-3">{qtyFmt(r.quantity)}</td><td className="px-3 py-3">{qtyFmt(r.grossWeight)}</td><td className="px-3 py-3">{qtyFmt(r.netWeight)}</td>
                <td className="px-3 py-3 font-mono">{r.finalAmount == null ? "—" : `${r.currency || fc} ${fmt(r.finalAmount)}`}</td>
                <td className="px-3 py-3">{r.destination ? s.tGlobal(`plane.dest_${r.destination === "remaining_payment" ? "payment" : r.destination === "general_purchase_expenses" ? "expenses_p" : ""}`, r.destination) : "—"}<div className="text-xs text-slate-500">{r.status ? s.tGlobal(`plane.st_${r.status}`, r.status) : "—"}</div></td>
                <td className="px-3 py-3">{r.laneId && <Link className="text-blue-700 underline dark:text-blue-300" href={`/dashboard/tracking?purchaseLaneId=${encodeURIComponent(r.laneId)}`}>{s.tGlobal("log.seg_tracking", "Tracking")}</Link>}</td>
              </tr>)}</tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <Section n={5} icon={FileText} title={s.t("dd_s_bill", "Bill Details")}>
        <Row k={s.t("dd_bill_no", "Bill No.")} v={b.billNo || "—"} />
        <Row k={s.t("dd_manual_bill", "Manual Bill / Ref")} v={b.manualBillNo || "—"} />
        <Row k={s.t("dd_source", "Source Module")} v={s.t(`tab_${b.sourceModule}`, b.sourceModule)} />
        <Row k={s.t("dd_date", "Bill Date")} v={dt(b.billDate || b.transactionDate)} />
        <Row k={s.t("dd_party", "Party / Account")} v={[b.party?.name, b.party?.accountNo].filter(Boolean).join(" · ") || "—"} />
        <Row k={s.t("dd_country", "Country")} v={b.country?.name || "—"} />
        <Row k={s.t("dd_branch", "Branch")} v={b.branchLabel} />
        <Row k={s.t("dd_currency", "Currency")} v={b.currency || fc} />
        <Row k={s.tGlobal("purchase.purchase_account_short_title", "Purchase Account")} v={data.sourceBill?.purchaseAccountNo || b.party?.accountNo || "—"} />
        <Row k={s.tGlobal("purchase.sales_account_short_title", "Sales Account")} v={data.sourceBill?.salesAccountNo || "—"} />
        <Row k={s.t("dd_original_cost", "Original Bill (Functional)")} v={`${fc} ${fmt(data.cost.originalBillFunctional)}`} />
        <Row k={s.t("dd_eligibility", "Eligibility")} v={s.t(`elig_${b.eligibility}`, b.eligibility)} />
      </Section>

      <Section n={6} icon={Receipt} title={s.t("dd_s_original", "Original Purchase / Sale")}>
        {data.original ? (
          <>
            <Row k={s.t("dd_o_type", "Type")} v={s.t(`src_${data.original.label}`, data.original.label)} />
            <Row k={s.t("dd_o_amount", "Original Amount")} v={money(data.original.amount)} />
            {data.original.landedCost && <Row k={s.t("dd_o_landed", "Recorded Landed Cost")} v={money(data.original.landedCost)} />}
            {data.sourceBill?.contractNo && <Row k={s.t("dd_o_contract", "Contract No.")} v={data.sourceBill.contractNo} />}
            {data.sourceBill?.customerName && <Row k={s.t("dd_o_customer", "Customer")} v={data.sourceBill.customerName} />}
            {data.sourceBill?.supplierName && <Row k={s.t("dd_o_supplier", "Supplier")} v={data.sourceBill.supplierName} />}
            {data.sourceBill?.route && <Row k={s.t("dd_o_route", "Route")} v={data.sourceBill.route} />}
            {data.sourceBill?.containerNo && <Row k={s.t("dd_o_container", "Container")} v={data.sourceBill.containerNo} />}
            {data.sourceBill?.status && <Row k={s.t("dd_o_status", "Status")} v={data.sourceBill.status} />}
          </>
        ) : (
          <p className="text-slate-500">{s.t("dd_no_source", "Source bill record not available.")}</p>
        )}
      </Section>

      <Section n={7} icon={Layers} title={s.t("dd_s_cost", "Total Expense · Landed / Final Cost")}>
        <Row k={s.t("dd_original_cost", "Original Bill (Functional)")} v={`${fc} ${fmt(data.cost.originalBillFunctional)}`} />
        <Row k={s.t("dd_expense_total", "Posted Expense Total")} v={`${fc} ${fmt(data.cost.postedExpenseTotal)}`} />
        <Row k={s.t("dd_landed_cost", "Landed / Final Cost")} v={<strong>{fc} {fmt(data.cost.landedCost)}</strong>} />
        <Row k={s.t("dd_unit_landed", "Unit Landed Cost")} v={`${fc} ${fmt(data.cost.unitLandedCost)}`} />
      </Section>

      <Section n={8} icon={TrendingUp} title={s.t("dd_s_qty", "Purchased · Sold · Remaining Qty & Value")}>
        <Row k={s.t("dd_qty_purchased", "Qty Purchased")} v={qtyFmt(data.quantity.purchased)} />
        <Row k={s.t("dd_qty_sold", "Qty Sold")} v={qtyFmt(data.quantity.sold)} />
        <Row k={s.t("dd_qty_remaining", "Qty Remaining")} v={qtyFmt(data.quantity.remaining)} />
        <Row k={s.t("dd_remaining_value", "Remaining Value")} v={`${fc} ${fmt(data.quantity.remainingValue)}`} />
      </Section>

      <Section n={9} icon={Receipt} title={s.t("dd_s_sales", "Related Sales & Revenue")}>
        {data.relatedSales.length === 0 ? (
          <p className="text-slate-500">{s.t("dd_no_sales", "No linked sales orders.")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-slate-500">
                  <Th className={s.textStart + " py-1"}>{s.t("dd_so_no", "Sales Order")}</Th>
                  <Th className={s.textStart}>{s.t("dd_so_customer", "Customer")}</Th>
                  <Th className={s.textStart}>{s.t("dd_so_date", "Date")}</Th>
                  <Th className={s.textEnd}>{s.t("dd_so_qty", "Qty")}</Th>
                  <Th className={s.textEnd}>{s.t("dd_so_revenue", "Revenue")}</Th>
                </tr>
              </thead>
              <tbody>
                {data.relatedSales.map((so: any) => (
                  <tr key={so.id} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="py-1">{so.salesOrderNo}</td>
                    <td>{so.customerName || "—"}</td>
                    <td>{dt(so.orderDate)}</td>
                    <td className={s.textEnd + " tabular-nums"}>{qtyFmt(so.quantity)}</td>
                    <td className={s.textEnd + " tabular-nums"}>{money(so.revenue)}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td colSpan={4} className={s.textEnd + " py-1.5"}>{s.t("dd_revenue", "Revenue")}</td>
                  <td className={s.textEnd + " tabular-nums"}>{fc} {fmt(pnl.revenue)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section n={10} icon={profitPositive ? TrendingUp : TrendingDown} title={s.t("dd_s_pnl", "Profit / Loss")}>
        <Row k={s.t("dd_revenue", "Revenue")} v={`${fc} ${fmt(pnl.revenue)}`} />
        <Row k={s.t("dd_cost_of_sold", "Cost of Sold Qty")} v={`${fc} ${fmt(pnl.costOfSold)}`} />
        <Row k={s.t("dd_landed_cost", "Landed / Final Cost")} v={`${fc} ${fmt(pnl.landedCost)}`} />
        <Row
          k={s.t("dd_profit", "Profit / Loss")}
          v={
            pnl.profit == null ? (
              <span className="text-slate-400">{s.t("dd_profit_na", "Not computable — no linked sale")}</span>
            ) : (
              <strong className={profitPositive ? "text-emerald-600" : "text-rose-600"}>
                {fc} {fmt(pnl.profit)}
              </strong>
            )
          }
        />
        {pnl.basis && <p className="mt-2 text-xs text-slate-400">{s.t(`pnl_basis_${pnl.basis}`, pnl.basis)}</p>}
      </Section>

      <Section n={11} icon={ScrollText} title={s.t("dd_s_documents", "Documents")}>
        {data.documents.length === 0 ? (
          <p className="text-slate-500">{s.t("dd_no_documents", "No documents attached.")}</p>
        ) : (
          <ul className="space-y-1">
            {data.documents.map((d: any) => (
              <li key={d.id} className="flex items-center gap-2 text-xs">
                <FileText className="h-3.5 w-3.5 text-slate-400" />
                <span>{d.name}</span>
                <span className="text-slate-400">· {d.mimeType || "—"} · {dt(d.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section n={12} icon={History} title={s.t("dd_s_audit", "Audit Trail")}>
        {data.audit.length === 0 ? (
          <p className="text-slate-500">{s.t("dd_no_audit", "No audit records.")}</p>
        ) : (
          <ul className="space-y-1">
            {data.audit.map((a: any) => (
              <li key={a.id} className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium">{a.action}</span>
                <span className="text-slate-400">{a.entityTable}</span>
                <span className="text-slate-400">· {a.actorName || "—"} · {new Date(a.createdAt).toLocaleString("en-GB")}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </section>
  );
}
