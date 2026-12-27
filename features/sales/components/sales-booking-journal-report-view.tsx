"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, Check, CheckCircle2, ClipboardList, Download, FolderOpen, MoreVertical, PackageCheck, Phone, Printer, RefreshCcw, SlidersHorizontal, Truck, Wallet, X } from "lucide-react";
import { DemoTopBar, demoGhostBtn, demoNewBtn } from "@/components/design/demo-kit";
import { ColumnsButton, useColumnPrefs } from "@/components/design/table-tools";
import { CurrencyName } from "@/components/i18n/currency-name";
import { useErpPageMenu } from "@/components/layout/erp-page-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { BillLevelCards } from "@/features/clearing-agent/components/bill-level-cards";
import { Cell } from "@/features/clearing-agent/components/clearing-band";
import { EMPTY_REPORT_PARAMS, ReportParamFields, matchesReportParams, type ReportParams } from "@/features/reports/components/report-param-fields";
import { RecordTranslationCorrectionDialog } from "@/features/translations/components/record-translation-correction-dialog";
import { apiGet } from "@/lib/api/client";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { translateHeader } from "@/lib/i18n/table-headers";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { resolveVerifiedTranslation, translationPendingLabel } from "@/lib/i18n/verified-record-translations";
import { openUniversalPrintReport } from "@/lib/reports/universal-print-engine";
import { saleStage, saleSteps, type SaleFacts, type SaleStage, type SaleStepKey } from "@/lib/sales/sale-stage";

type SalesReport = {
  [key: string]: any;
  id: string;
  salesBookingOrderNumber: string;
  salesDate: string;
  bookingDate: string;
  salesAccountName: string;
  salesAccountNumber: string;
  customerName: string;
  productName: string;
  goodsDescription: string;
  quantity: number;
  unit: string;
  totalWeight: number;
  containerCount: number;
  salesRate: number;
  totalSalesAmount: number;
  currency: string;
  status: string;
  paymentStatus: string;
  deliveryStatus: string;
  branchName: string;
  countryName: string;
  createdAt: string;
  form_data?: any;
  finance?: SaleFacts["finance"];
  loading?: SaleFacts["loading"];
  translations?: Record<string, Partial<Record<"en" | "ur" | "ar" | "fa" | "ps", string>>>;
  audit: {
    userName: string;
    userId: string;
    branchCode: string;
  };
};

const money = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (v: unknown) => { const d = new Date(String(v || "")); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); };
const shown = (v: unknown) => { const x = String(v ?? "").trim(); return x && x !== "-" ? x : ""; };
const uniqueText = (parts: string[]) => [...new Set(parts.filter(Boolean))].join(", ");

/**
 * Every sales bill with the step it is at. "journal" is the Sales Booking Journal Report; "final" is Finalized Sales Orders, where a bill is
 * there from the first day, open steps are red, and it turns green when all its money is received.
 */
export function SalesBookingJournalReportView({ view = "journal" }: { view?: "journal" | "final" } = {}) {
  const activeLang = useActiveLanguage();
  const erpScope = useErpScope();
  const [allReports, setReports] = useState<SalesReport[]>([]);
  const [params, setParams] = useState<ReportParams>(EMPTY_REPORT_PARAMS);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  const [only, setOnly] = useState<{ stage: string; country: string; branch: string }>({ stage: "", country: "", branch: "" });
  const [filters, setFilters] = useState(false);
  const [open, setOpen] = useState("");
  const tt = (k: string, f: string) => t(activeLang, `sreg.${k}` as never, f);

  async function loadReports() {
    setLoading(true);
    setError("");
    try {
      const qp = new URLSearchParams({ limit: "500" });
      if (params.from) qp.set("dateFrom", params.from);
      if (params.to) qp.set("dateTo", params.to);

      const res = await apiGet<{ reports: SalesReport[] }>(`/api/erp/sales/booking-journal-report?${qp.toString()}`);
      setReports(res.reports || []);
    } catch (err: any) {
      setError(err.message || tt("failed", "The bills could not be read. Press Refresh."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReports().catch(() => null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.from, params.to]);

  const country = (r: SalesReport) => shown(r.countryName) || tt("no_country", "No country"), branch = (r: SalesReport) => shown(r.branchName) || tt("no_branch", "No branch");
  const words = query.trim().toLowerCase();
  // the cards, the table, its prints and the file all use the same rows
  const base = useMemo(() => allReports.map((r) => ({ ...r, stage: saleStage(r) }) as SalesReport & { stage: SaleStage }).filter((r) => matchesReportParams({ date: r.salesDate || r.bookingDate || r.createdAt, currency: r.currency, amount: Number(r.totalSalesAmount || 0) }, params)), [allReports, params]);
  const reports = base.filter((r) => (!only.stage || r.stage === only.stage) && (!only.country || country(r) === only.country) && (!only.branch || branch(r) === only.branch)
    && (!words || [r.salesBookingOrderNumber, r.manualBillNumber, r.customerName, r.salesAccountName, r.productName, r.goodsDescription, r.branchName, r.countryName, r.superAdminSerialNo, r.countrySerialNo, r.branchSerialNo].join(" ").toLowerCase().includes(words)));
  const byCurrency = (l: SalesReport[]) => [...l.reduce((m, r) => { const v = Number(r.totalSalesAmount) || 0; return v ? m.set(r.currency, (m.get(r.currency) ?? 0) + v) : m; }, new Map<string, number>())].map(([c, v]) => `${money(v)} ${c}`);

  const summary = { total: reports.length, amount: byCurrency(reports).join(" + "), qty: reports.reduce((sum, r) => sum + Number(r.quantity || 0), 0), containers: reports.reduce((sum, r) => sum + Number(r.containerCount || 0), 0) };

  const localized = (row: SalesReport, field: string, fallback: string) =>
    resolveVerifiedTranslation(row.translations?.[field], activeLang) || fallback || translationPendingLabel(activeLang);

  function exportCsv() {
    const headers = ["SO Number", "Date", "Customer", "Product Details", "Qty", "Total Weight", "Containers", "Amount", "Status", "Received", "Balance"];
    const rows = reports.map((r) => [
      r.salesBookingOrderNumber,
      r.salesDate?.split("T")[0],
      r.customerName,
      r.goodsDescription,
      r.quantity,
      r.totalWeight,
      r.containerCount,
      r.totalSalesAmount,
      stageName(r.stage),
      r.finance?.received ?? "",
      r.finance?.remaining ?? ""
    ]);

    const csvContent = [headers.join(","), ...rows.map((row) => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(","))].join("\n");
    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `sales_booking_register.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function printSalesRegister() {
    const tr = (label: string) => translateHeader(activeLang, label);

    openUniversalPrintReport({
      title: tr("Sales Booking Confirmation Register"),
      subtitle: `${tr("Total Records")}: ${reports.length}`,
      lang: activeLang,
      moduleType: "sales_invoice",
      orientation: "landscape",
      scope: {
        scopeLevel: "Sales Booking Register",
        userName: erpScope.userName || reports[0]?.audit?.userName || "",
        country: erpScope.countryName || only.country,
        branch: erpScope.branchDisplayName || only.branch,
        dateRange: (() => {
          const ds = reports.map(r => String(r.salesDate || r.bookingDate || r.createdAt || "").slice(0, 10)).filter(Boolean).sort();
          return ds.length ? `${ds[0]} → ${ds[ds.length - 1]}` : "";
        })(),
      },
      kpis: [
        { label: tr("Total Sales Amount"), value: summary.amount, color: "blue" },
        { label: tr("Total Quantity"), value: summary.qty, color: "emerald" },
        { label: tr("Total Containers"), value: summary.containers, color: "purple" },
        { label: tr("Total Orders"), value: summary.total, color: "amber" },
      ],
      filters: [
        ...(query ? [{ label: tr("Search Query"), value: query }] : []),
        ...(only.country ? [{ label: tr("Country"), value: only.country }] : []),
        ...(only.branch ? [{ label: tr("Branch"), value: only.branch }] : []),
        ...(only.stage ? [{ label: tr("Status"), value: stageName(only.stage as SaleStage) }] : []),
      ],
      columns: [
        { key: "salesBookingOrderNumber", label: tr("SO Number"), width: "12%" },
        { key: "salesDate", label: tr("Date"), format: "date", width: "9%" },
        { key: "customerName", label: tr("Customer"), width: "15%" },
        { key: "goodsDescription", label: tr("Goods / Description"), width: "18%" },
        { key: "quantity", label: tr("Quantity"), align: "right", format: "number", width: "7%" },
        { key: "unit", label: tr("Unit"), align: "center", width: "5%" },
        { key: "currency", label: tr("Currency"), align: "center", width: "6%" },
        { key: "totalSalesAmount", label: tr("Total Amount"), align: "right", format: "currency", width: "13%" },
        { key: "status", label: tr("Status"), align: "center", format: "badge", width: "8%" },
        { key: "paymentStatus", label: tr("Payment"), align: "center", format: "badge", width: "7%" },
      ],
      rows: reports.map(r => ({
        salesBookingOrderNumber: r.salesBookingOrderNumber || "-",
        salesDate: r.salesDate || r.bookingDate || r.createdAt,
        customerName: r.customerName || "-",
        goodsDescription: r.goodsDescription || r.productName || "-",
        quantity: r.quantity || 0,
        unit: r.unit || "",
        currency: r.currency || "",
        totalSalesAmount: r.totalSalesAmount || r.salesAmount || 0,
        status: stageName(r.stage),
        paymentStatus: r.paymentStatus || "",
      })),
      totals: {
        quantity: summary.qty,
      },
      autoPrint: false,
    });
  }

  function printInvoice(r: SalesReport) {
    const totalAmt = Number(r.totalSalesAmount || r.salesAmount || 0);
    const qty = Number(r.quantity || 0);
    openUniversalPrintReport({
    title: translateHeader(activeLang, "Sales Booking Invoice"),
    subtitle: `${translateHeader(activeLang, "SO Ref")}: ${r.salesBookingOrderNumber || "-"}`,
    documentNo: r.salesBookingOrderNumber || "SO-DOC",
    reportType: "single_document",
    moduleType: "sales_invoice",
    orientation: "portrait",
    lang: activeLang,
    scope: {
      scopeLevel: "Sales Booking Invoice",
      country: r.countryName || "All Countries",
      branch: r.branchName || "Main Branch",
      currency: r.currency || "",
      userName: r.audit?.userName || "",
    },
    partyDetails: {
      type: "customer",
      name: r.customerName || "-",
      address: r.countryName || "-",
      departmentOrBranch: r.branchName || "-",
    },
    kpis: [
      { label: translateHeader(activeLang, "Total Amount"), value: totalAmt, color: "blue" },
      { label: translateHeader(activeLang, "Quantity"), value: `${qty.toLocaleString()} ${r.unit || ""}`, color: "emerald" },
      { label: translateHeader(activeLang, "Containers"), value: r.containerCount || 0, color: "purple" },
      { label: translateHeader(activeLang, "Status"), value: r.status || "PENDING", color: "amber" },
    ],
    columns: [
      { key: "item", label: translateHeader(activeLang, "Goods / Description"), width: "35%" },
      { key: "quantity", label: translateHeader(activeLang, "Quantity"), align: "right", format: "number", width: "15%" },
      { key: "rate", label: translateHeader(activeLang, "Unit Rate"), align: "right", format: "currency", width: "20%" },
      { key: "total", label: translateHeader(activeLang, "Total Amount"), align: "right", format: "currency", width: "30%" },
    ],
    rows: [{
      item: r.productName || r.goodsDescription || "Standard Goods",
      quantity: qty,
      rate: Number(r.salesRate || (qty > 0 ? totalAmt / qty : 0)),
      total: totalAmt,
    }],
    totals: { total: totalAmt, quantity: qty },
    showSignatures: true,
    signatureBlocks: [
      { title: translateHeader(activeLang, "Prepared By"), subtitle: r.audit?.userName || "" },
      { title: translateHeader(activeLang, "Verified & Audited"), subtitle: translateHeader(activeLang, "Accounts Department") },
      { title: translateHeader(activeLang, "Authorized Signature"), subtitle: translateHeader(activeLang, "Managing Director") },
    ],
    autoPrint: false,
  });
  }

  function stageName(s: SaleStage) { return { posted: tt("st_booked", "Booked, not in the ledger"), receipt: tt("st_receipt", "Waiting for the advance"), loaded: tt("st_loading", "Waiting for loading"), delivered: tt("st_way", "On the way"), paid: tt("st_balance", "Balance not received"), final: tt("st_final", "Final"), cancelled: tt("st_cancelled", "Cancelled") }[s]; }
  const stepName: Record<SaleStepKey, string> = { booked: tt("sp_booked", "Bill booked"), posted: tt("sp_posted", "Posted in the ledger"), receipt: tt("sp_receipt", "Advance received"), loaded: tt("sp_loaded", "Goods loaded"), delivered: tt("sp_delivered", "Goods delivered"), paid: tt("sp_paid", "Full payment received") };
  const stepIcon = { booked: ClipboardList, posted: BookOpen, receipt: Wallet, loaded: Truck, delivered: PackageCheck, paid: CheckCircle2 };
  const title = view === "final" ? t(activeLang, "smw.finalized_so_title", "Finalized Sales Orders") : t(activeLang, "sales.sbjr_title", "Sales Booking Journal Report");
  const heads: Array<[string, string]> = [["order", tt("bill", "Bill")], ["customer", tt("customer", "Customer")], ["goods", tt("goods", "Goods")], ["qty", tt("qty", "Quantity")], ["total", tt("total", "Sales Total")], ["received", tt("received", "Received")], ["balance", tt("balance", "Balance")], ["now", tt("now", "Now At")]];
  const cols = useColumnPrefs(`sales-register-${view}`, heads.map(([key, label]) => ({ key, label, locked: key === "order" || key === "now" }))), on = cols.isOn;
  const reload = () => { setOnly({ stage: "", country: "", branch: "" }); setQuery(""); setParams(EMPTY_REPORT_PARAMS); void loadReports(); };
  useErpPageMenu([
    { key: "print-list", label: t(activeLang, "com.print_list", "Print / PDF this list"), icon: <Printer className="h-4 w-4" />, onSelect: printSalesRegister },
    { key: "csv", label: t(activeLang, "sales.sbjr_export_csv", "Export CSV"), icon: <Download className="h-4 w-4" />, onSelect: exportCsv },
    { key: "reload", label: t(activeLang, "common.refresh", "Refresh"), icon: <RefreshCcw className="h-4 w-4" />, onSelect: reload }
  ], { hideDefaults: ["print", "pdf", "edit", "refresh"] });

  const active = base.filter((r) => r.stage !== "cancelled"), inCountry = active.filter((r) => !only.country || country(r) === only.country);
  const share = (l: typeof base) => ({ posted: l.filter((r) => r.stage === "final").length, waiting: l.filter((r) => r.stage === "delivered" || r.stage === "paid").length, open: l.filter((r) => ["posted", "receipt", "loaded"].includes(r.stage)).length });
  const rowsOf = (of: (r: SalesReport) => string, from: typeof base) => [...from.reduce((m, r) => m.set(of(r), [...(m.get(of(r)) ?? []), r]), new Map<string, typeof base>())].sort((a, b) => b[1].length - a[1].length).map(([name, l]) => ({ id: name, name, sums: byCurrency(l), share: share(l) }));
  const flip = (k: keyof typeof only, v: string) => setOnly({ ...only, [k]: only[k] === v ? "" : v, ...(k === "country" ? { branch: "" } : {}) });
  const stages: SaleStage[] = ["posted", "receipt", "loaded", "delivered", "paid", "final"];
  const count = (n: number) => `${n} ${n === 1 ? t(activeLang, "com.bill_one", "bill") : t(activeLang, "com.bill_many", "bills")}`;

  const card = "overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900", td = "px-3 py-3 align-top", soft = "mt-0.5 block text-slate-600 dark:text-slate-400", RED = "text-rose-700 dark:text-rose-300", GREEN = "text-emerald-700 dark:text-emerald-300";
  const tone = (s: SaleStage) => (s === "final" ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" : s === "delivered" || s === "paid" ? "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200" : s === "cancelled" ? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200" : "bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200");
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900";
  const phoneOf = (r: SalesReport) => shown(r.form_data?.form?.customerMobile || r.form_data?.form?.customerPhone || r.form_data?.form?.purchaseAccountMobile || r.form_data?.form?.purchaseAccountPhone);
  const amountIn = (v: number | null | undefined, c?: string) => (v == null ? "—" : <><b>{money(v)}</b> <CurrencyName code={c || ""} /></>);

  return (
    <div data-no-hover-title className="space-y-3 text-xs text-slate-900 dark:text-white" data-testid={`sales-register-${view}`}>
      <DemoTopBar testId="sales-register-top" title={title} icon={view === "final" ? <CheckCircle2 /> : <BookOpen />} search={query} onSearch={setQuery} searchPlaceholder={t(activeLang, "sales.sbjr_search_ph", "Search sales order #, customer, brand...")}>
        <button type="button" aria-expanded={filters} onClick={() => setFilters(!filters)} className={demoGhostBtn}><SlidersHorizontal className="h-3.5 w-3.5" />{tt("filters", "Filters")}</button>
        <ColumnsButton prefs={cols} testId="sales-columns" />
        <Link href="/dashboard/sales/new-sales-booking-order" className={demoNewBtn}>{t(activeLang, "sales.new_sales_booking", "+ New Sales Booking")}</Link>
      </DemoTopBar>
      {filters && <section className={`${card} !overflow-visible p-3.5`}><ReportParamFields lang={activeLang} value={params} onChange={setParams} currencies={allReports.map((r) => r.currency)} /></section>}
      {!loading && active.length > 0 && <BillLevelCards lang={activeLang} sums={byCurrency(active)} share={share(active)} countText={count} doneLabel={tt("st_final", "Final")} step={only.stage} onStep={(id) => flip("stage", id)}
        steps={stages.map((id) => ({ id, name: stageName(id), count: active.filter((r) => r.stage === id).length, tone: id === "final" ? "posted" as const : id === "delivered" || id === "paid" ? "waiting" as const : "open" as const }))}
        countries={rowsOf(country, active)} country={only.country} onCountry={(n) => flip("country", n)} branches={rowsOf(branch, inCountry)} branch={only.branch} onBranch={(n) => flip("branch", n)} branchSums={byCurrency(inCountry.filter((r) => branch(r) === only.branch))} />}
      {(only.stage || only.country || only.branch) && <button type="button" onClick={() => setOnly({ stage: "", country: "", branch: "" })} className="flex items-center gap-1 font-bold text-blue-700 hover:underline dark:text-blue-300"><X className="h-3.5 w-3.5" />{t(activeLang, "com.show_all", "Show all")}</button>}

      {loading || error || !reports.length ? <p role={error ? "alert" : undefined} className={`${card} m-0 p-10 text-center ${error ? `font-bold ${RED}` : "text-slate-600 dark:text-slate-300"}`}>{error || (loading ? t(activeLang, "sales.sbjr_loading_registry", "Loading sales booking registry...") : t(activeLang, "sales.sbjr_no_orders_found", "No sales orders found."))}</p> : (
        <section className={card}><div className="overflow-x-auto"><table className="w-full border-collapse text-xs" data-testid="sales-register-table">
          <thead className="border-b border-blue-100 bg-blue-50 text-indigo-950 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-200"><tr>{heads.filter(([k]) => on(k)).map(([k, h]) => <th key={k} className="whitespace-nowrap px-3 py-2.5 !text-start font-semibold">{h}</th>)}<th className="px-3 py-2.5"><span className="sr-only">{t(activeLang, "com.more", "More")}</span></th></tr></thead>
          <tbody>{reports.map((r) => {
            const steps = saleSteps(r), n = steps.filter((x) => x.done).length, isOpen = open === r.id, fin = r.finance;
            return <Fragment key={r.id}>
              <tr data-testid="sales-row" data-stage={r.stage} onClick={() => setOpen(isOpen ? "" : r.id)} className={`cursor-pointer border-b border-slate-100 dark:border-slate-800 ${isOpen ? "bg-blue-50/60 dark:bg-blue-950/30" : "hover:bg-slate-50 dark:hover:bg-slate-800/50"}`}>
                <Cell className={td}><button type="button" data-print-text aria-expanded={isOpen} dir="ltr" className="whitespace-nowrap font-mono font-bold text-blue-800 hover:underline dark:text-blue-300">{r.salesBookingOrderNumber}</button><span className={soft}>{day(r.salesDate || r.createdAt)}</span>{shown(r.manualBillNumber) && r.manualBillNumber !== r.salesBookingOrderNumber && <span className={`${soft} font-mono`} dir="ltr">{r.manualBillNumber}</span>}</Cell>
                {on("customer") && <Cell className={`${td} min-w-[180px]`}><b>{localized(r, "customerName", r.customerName)}</b>{phoneOf(r) && <span className={soft} dir="ltr">{phoneOf(r)}</span>}<span className={soft}>{uniqueText([localized(r, "branchName", r.branchName), localized(r, "countryName", r.countryName)])}</span></Cell>}
                {on("goods") && <Cell className={`${td} min-w-[180px]`}><b>{localized(r, "productName", r.productName)}</b>{shown(r.goodsDescription) && r.goodsDescription !== r.productName && <span className={soft}>{localized(r, "goodsDescription", r.goodsDescription)}</span>}</Cell>}
                {on("qty") && <Cell className={`${td} whitespace-nowrap`}><b>{Number(r.quantity || 0).toLocaleString("en-US")}</b> {shown(r.unit)}{Number(r.totalWeight) > 0 && <span className={soft}>{Number(r.totalWeight).toLocaleString("en-US")} KG</span>}{Number(r.containerCount) > 0 && <span className={soft}>{tt("containers", "Containers: {n}").replace("{n}", String(r.containerCount))}</span>}</Cell>}
                {on("total") && <Cell className={`${td} whitespace-nowrap`}>{amountIn(Number(r.totalSalesAmount || 0), r.currency)}</Cell>}
                {on("received") && <Cell className={`${td} whitespace-nowrap ${Number(fin?.received) > 0 ? GREEN : ""}`}>{amountIn(fin?.received, fin?.finalCurrency)}</Cell>}
                {on("balance") && <Cell className={`${td} whitespace-nowrap ${fin?.remaining == null ? "" : fin.remaining > 0.009 ? RED : GREEN}`}>{amountIn(fin?.remaining, fin?.finalCurrency)}</Cell>}
                <Cell className={`${td} min-w-[150px]`}><span data-testid="sale-stage" className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 font-bold ${tone(r.stage)}`}>{stageName(r.stage)}</span><span className="mt-1.5 flex items-center gap-2"><span className="flex w-24 gap-0.5" aria-hidden="true">{steps.map((x) => <i key={x.key} className={`h-1.5 flex-1 rounded-full ${x.done ? "bg-emerald-600" : "bg-rose-500"}`} />)}</span><span className="whitespace-nowrap text-slate-600 dark:text-slate-400">{t(activeLang, "com.n_of_m", "{n} of {m}").replace("{n}", String(n)).replace("{m}", String(steps.length))}</span></span></Cell>
                <Cell data-print-exclude className={`${td} text-end`} onClick={(e) => e.stopPropagation()}><RowMenu label={`${t(activeLang, "com.more", "More")}, ${r.salesBookingOrderNumber}`}>{(close) => { const item = "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"; return <>
                  <button type="button" className={item} onClick={() => { close(); setOpen(isOpen ? "" : r.id); }}><ClipboardList className="h-4 w-4 text-slate-500" />{t(activeLang, "com.full_details", "Full details")}</button>
                  <Link href={`/dashboard/sales/sales-order/view?id=${r.id}` as never} className={item}><FolderOpen className="h-4 w-4 text-slate-500" />{tt("open_bill", "Open bill and payments")}</Link>
                  <button type="button" className={item} onClick={() => { close(); printInvoice(r); }}><Printer className="h-4 w-4 text-slate-500" />{tt("print_invoice", "Print invoice")}</button>
                </>; }}</RowMenu></Cell>
              </tr>
              {isOpen && <tr data-print-exclude className="border-b border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/40"><td colSpan={99} className="p-0"><div className="space-y-3 p-4 text-start" data-testid="sale-details">
                <div className="grid gap-3 lg:grid-cols-3">
                  <Panel title={tt("customer", "Customer")} rows={[[tt("name", "Name"), localized(r, "customerName", r.customerName)], [tt("account", "Account"), uniqueText([shown(r.purchaseAccountName), shown(r.purchaseAccountNumber)])], [tt("phone", "Phone"), phoneOf(r) && <a key="p" href={`tel:${phoneOf(r)}`} dir="ltr" className="inline-flex items-center gap-1 text-blue-700 hover:underline dark:text-blue-300"><Phone className="h-3 w-3" />{phoneOf(r)}</a>], [tt("sales_account", "Sales Account"), uniqueText([shown(r.salesAccountName), shown(r.salesAccountNumber)])], [tt("branch", "Branch"), shown(r.branchName)], [tt("country", "Country"), shown(r.countryName)], [tt("entered_by", "Entered by"), shown(r.createdByName)]]} />
                  <Panel title={tt("money", "Money and serials")} rows={[[tt("total", "Sales Total"), amountIn(Number(r.totalSalesAmount || 0), r.currency)], [tt("in_books", "In the ledger"), fin?.billFinal != null && amountIn(fin.billFinal, fin.finalCurrency)], [tt("received", "Received"), fin?.received != null && amountIn(fin.received, fin.finalCurrency)], [tt("balance", "Balance"), fin?.remaining != null && <span key="b" className={fin.remaining > 0.009 ? RED : GREEN}>{amountIn(fin.remaining, fin.finalCurrency)}</span>], [t(activeLang, "com.serial_super", "Super Admin Serial"), shown(r.superAdminSerialNo)], [t(activeLang, "com.country_serial", "Country Serial"), shown(r.countrySerialNo)], [t(activeLang, "com.branch_serial", "Branch Serial"), shown(r.branchSerialNo)]]} />
                  <section className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"><h4 className="m-0 mb-2.5 text-[13px] font-bold">{t(activeLang, "com.bill_step_title", "Step by step")}</h4>
                    <ol className="m-0 list-none space-y-2.5 p-0">{steps.map((s) => { const I = stepIcon[s.key]; return <li key={s.key} data-done={s.done} className="flex gap-2.5"><span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-white ${s.done ? "bg-emerald-600" : "bg-rose-600"}`}>{s.done ? <Check className="h-4 w-4" strokeWidth={3} /> : <I className="h-3.5 w-3.5" />}</span><span className="min-w-0 pt-1"><b className={s.done ? "" : RED}>{stepName[s.key]}</b>{!s.done && <span className="text-slate-600 dark:text-slate-400"> {tt("not_yet", "not yet")}</span>}{s.done && (s.at || s.by) && <span className={soft}>{[s.at && day(s.at), s.by].filter(Boolean).join(", ")}</span>}</span></li>; })}</ol></section>
                </div>
                <div className="flex flex-wrap items-center gap-2"><Link href={`/dashboard/sales/sales-order/view?id=${r.id}` as never} className={btn}><FolderOpen className="h-4 w-4" />{tt("open_bill", "Open bill and payments")}</Link><button type="button" onClick={() => printInvoice(r)} className={btn}><Printer className="h-4 w-4" />{tt("print_invoice", "Print invoice")}</button><RecordTranslationCorrectionDialog recordTable="sales_orders" recordId={r.id} onSaved={() => loadReports()} /></div>
              </div></td></tr>}
            </Fragment>;
          })}</tbody>
          <tfoot><tr className="bg-blue-50 font-bold text-indigo-950 dark:bg-slate-800 dark:text-slate-200"><td colSpan={99} className="px-3 py-2.5"><span className="flex flex-wrap justify-between gap-3"><span>{count(reports.length)}</span><span>{summary.amount || "—"}</span></span></td></tr></tfoot>
        </table></div></section>
      )}
    </div>
  );
}

function RowMenu({ label, children }: { label: string; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><button type="button" aria-label={label} className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><MoreVertical className="h-4 w-4" /></button></PopoverTrigger><PopoverContent align="end" className="w-60 p-1.5 text-xs text-slate-900 dark:text-white">{children(() => setOpen(false))}</PopoverContent></Popover>;
}

function Panel({ title, rows }: { title: string; rows: Array<[string, React.ReactNode]> }) {
  return <section className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"><h4 className="m-0 mb-2.5 text-[13px] font-bold">{title}</h4><dl className="m-0 space-y-1.5">{rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="shrink-0 text-slate-600 dark:text-slate-400">{k}</dt><dd className="m-0 min-w-0 break-words text-end font-semibold">{v}</dd></div>)}</dl></section>;
}
