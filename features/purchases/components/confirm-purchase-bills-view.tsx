"use client";

import { FixedRows } from "@/components/design/fixed-rows";
import { PageStripActions } from "@/components/layout/page-strip-actions";
import { printStore } from "@/lib/store/print-store";
import { CONFIRM_BILL_FORM_KEY, renderConfirmBill } from "@/lib/reports/purchase-bill/confirm-bill-document";
import { resolveDocumentBranding } from "@/lib/reports/resolve-document-branding";
import { currentFormDesign } from "@/features/office-studio/use-form-design";
import React, { useState, useEffect, useMemo } from "react";
import {
  CheckCircle2, Search, Printer, Eye, Ship, Package, RefreshCw,
  FileText, ArrowLeft, Building2, Globe, Truck, ArrowRightLeft,
  ChevronDown, ExternalLink, Calendar, MapPin, User, DollarSign,
  Layers, ShieldCheck, X
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";
import { cn } from "@/lib/utils";
import type { ConfirmPurchaseBillItem } from "@/app/api/erp/purchases/confirm-purchase/route";
import "@/components/purchase-ui/purchase-table-skin.css";
import { ScopeFilter, useScopeFilter, roleBreakdown, RowMoreMenu, scopeLevel } from "@/components/layout/top-bar-tools";
import { ColumnsButton, useColumnPrefs, type ColumnDef } from "@/components/design/table-tools";
import { SearchFilters, inDateRange, optionsOf } from "@/components/filters/search-filters-modal";
import { DEMO_CARD_COLORS, DemoBigFigure, DemoCard, DemoCards, DemoChip, DemoListBar, DemoRows, DemoTablePanel, DemoTile, DemoTileRow, DemoTopBar, demoGhostBtn, demoInput, demoListBtn } from "@/components/design/demo-kit";
import { GmailPagination } from "@/components/ui/gmail-pagination";
import { useGmailPage } from "@/components/ui/use-gmail-page";
import { t } from "@/lib/i18n/ui";

function paymentMatches(b: ConfirmPurchaseBillItem, mode: string) {
  if (mode === "all") return true;
  const pt = (b.paymentType || "").toLowerCase();
  if (mode === "cash") return pt.includes("cash");
  if (mode === "credit") return pt.includes("credit");
  if (mode === "advance") return pt.includes("advance") || pt.includes("remaining");
  return true;
}

export function ConfirmPurchaseBillsView({ sessionInfo }: { sessionInfo?: { userId?: string; userName?: string; role?: string } } = {}) {
  const lang = useActiveLanguage();
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const tr = (text: string) => translateHeader(lang, text) || text;
  const c = (key: string) => t(lang, `cfb.${key}` as never);

  const [bills, setBills] = useState<ConfirmPurchaseBillItem[]>([]);
  const [summary, setSummary] = useState({
    totalBills: 0,
    bookingBills: 0,
    localBills: 0,
    totalLoadedQuantity: 0,
    totalGrossWeightKg: 0,
    totalNetWeightKg: 0,
  });
  const [loading, setLoading] = useState(true);
  // Confirm Purchase lists Purchase Booking loadings only (Local Purchase goes directly to Consignment).
  const sourceFilter = "booking" as const;
  const [paymentFilter, setPaymentFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [fCountry, setFCountry] = useState("");
  const [fBranch, setFBranch] = useState("");

  async function fetchBills() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("source", sourceFilter);
      if (searchQuery.trim()) params.set("query", searchQuery.trim());
      params.set("lang", lang);

      const res = await fetch(`/api/erp/purchases/confirm-purchase?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (json.ok && json.data) {
        setBills(json.data.bills || []);
        if (json.data.summary) {
          setSummary(json.data.summary);
        }
      }
    } catch (err) {
      console.error("Failed to fetch confirm purchase bills:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchBills();
  }, [sourceFilter, lang]);

  // Payment condition filter (chips in the list bar), scope filter (top-bar dropdown) and the one search box
  const sf = useScopeFilter(bills, (b) => b.countryName, (b) => b.branchName);
  const scopedBills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = sf.filtered.filter((b) => inDateRange(b.loadingDate, dateFrom, dateTo) && (!fCountry || b.countryName === fCountry) && (!fBranch || b.branchName === fBranch));
    if (!q) return base;
    return base.filter((b) =>
      [b.confirmBillNo, b.originalBillNo, b.supplierName, b.truckNo, b.driverName, b.goodsName, b.loadingEntryNo, b.lotNo]
        .some((v) => String(v || "").toLowerCase().includes(q))
    );
  }, [sf.filtered, searchQuery, dateFrom, dateTo, fCountry, fBranch]);
  const shownBills = useMemo(() => scopedBills.filter((b) => paymentMatches(b, paymentFilter)), [scopedBills, paymentFilter]);
  const gp = useGmailPage(shownBills);
  const pageRows = gp.pageRows;
  const rb = roleBreakdown(lang, sf.scope, bills, { country: (b) => b.countryName, branch: (b) => b.branchName, user: (b) => b.userName });

  const lvl = scopeLevel(sf.scope);
  const filterLevel = lvl === "super_admin" ? "super" as const : lvl;
  const colDefs: ColumnDef[] = [
    { key: "idx", label: "#" },
    { key: "confirm", label: c("confirm_no") },
    { key: "original", label: c("original_no") },
    { key: "ptype", label: tr("Purchase Type") },
    { key: "paytype", label: tr("Payment Type") },
    { key: "supplier", label: tr("Supplier") },
    { key: "goods", label: tr("Goods & Quantity") },
    { key: "loaded", label: tr("Loaded Qty") },
    { key: "totalrem", label: tr("Total / Remaining") },
    { key: "weights", label: tr("Gross / Net (kg)") },
    { key: "loading", label: tr("Loading Details") },
    { key: "paystatus", label: tr("Payment Status") },
    { key: "actions", label: tr("Actions"), locked: true },
  ];
  const cols = useColumnPrefs("confirm-purchase-bills", colDefs);
  const payModes = ["all", "advance", "cash", "credit"] as const;
  const payCount = (mode: string) => mode === "all" ? scopedBills.length : scopedBills.filter((b) => paymentMatches(b, mode)).length;

  /** the bill on the invoice template, in the ERP's one print window (Print, PDF, Excel, Word, language, design) */
  async function openBill(bill: ConfirmPurchaseBillItem) {
    const [design, branding] = await Promise.all([
      currentFormDesign(CONFIRM_BILL_FORM_KEY),
      resolveDocumentBranding({ countryId: bill.countryId, countryBranchId: bill.countryBranchId, cityBranchId: bill.cityBranchId }, lang).catch(() => null),
    ]);
    const make = (o: { lang?: string; orientation?: "portrait" | "landscape"; design?: typeof design }) => renderConfirmBill({ lang: (o.lang || lang) as never, bill, branding, orientation: o.orientation, design: o.design ?? design });
    printStore.openPrint(make({}), `${c("paper_title")} — ${bill.confirmBillNo}`, { lang, formKey: CONFIRM_BILL_FORM_KEY, drawsDesign: true, rebuild: (o) => make(o as never) });
  }

  return (
    <div className={cn("w-full space-y-4 font-sans text-xs pb-10", isRtl ? "rtl" : "ltr")} dir={isRtl ? "rtl" : "ltr"}>
      {/* Demo kit: thin blue top bar · page cards · list bar with the payment-type chips (owner-approved demo design) */}
      <DemoTopBar
        testId="cpb-top"
        title={tr("Confirm Purchase Bills")}
        icon={<CheckCircle2 />}
        chips={[<span key="b" data-testid="cpb-booking-count">{tr("Purchase Booking")} ({summary.bookingBills})</span>]}
      >
        <ScopeFilter scope={sf.scope} choices={sf.choices} value={sf.value} onChange={sf.setValue} />
        <label className="relative block w-full sm:w-60">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder={tr("Search by Bill No, Supplier, Truck, Driver, Goods...")}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void fetchBills();
            }}
            data-testid="cpb-search"
            className={cn(demoInput, "w-full ps-8")}
          />
        </label>
        <SearchFilters testId="cpb-filters" level={filterLevel}
          activeCount={(dateFrom || dateTo ? 1 : 0) + (paymentFilter !== "all" ? 1 : 0) + (searchQuery ? 1 : 0) + (fCountry ? 1 : 0) + (fBranch ? 1 : 0)}
          country={fCountry} onCountryChange={(v) => { setFCountry(v); setFBranch(""); }} countryOptions={optionsOf(bills, (b) => b.countryName)}
          branch={fBranch} onBranchChange={setFBranch} branchOptions={optionsOf(bills.filter((b) => !fCountry || b.countryName === fCountry), (b) => b.branchName)}
          status={paymentFilter === "all" ? "" : paymentFilter} onStatusChange={(v) => setPaymentFilter(v || "all")}
          statuses={payModes.map((m) => ({ value: m === "all" ? "" : m, label: tr(m), count: payCount(m), tone: m === "all" ? "slate" as const : m === "cash" ? "emerald" as const : m === "credit" ? "amber" as const : "blue" as const }))}
          dateRange={{ from: dateFrom, to: dateTo }} onDateRangeChange={(a, b) => { setDateFrom(a); setDateTo(b); }}
          searchQuery={searchQuery} onSearchQueryChange={setSearchQuery} searchPlaceholder={tr("Search by Bill No, Supplier, Truck, Driver, Goods...")}
          onReset={() => { setDateFrom(""); setDateTo(""); setPaymentFilter("all"); setSearchQuery(""); setFCountry(""); setFBranch(""); }}
          saveKey="erp_filter_preset:confirm-purchase-bills" preset={{ dateFrom, dateTo, paymentFilter, searchQuery, fCountry, fBranch }} />
        <PageStripActions testId="cpb-strip-actions">
        <button type="button" onClick={() => fetchBills()} disabled={loading} className={demoGhostBtn}>
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          <span>{tr("Refresh")}</span>
        </button>
        </PageStripActions>
      </DemoTopBar>

      {/* Three page cards (all five figures kept): bills · loaded goods & weight · role-wise */}
      <DemoCards>
        <DemoCard title={tr("Total Confirmed Bills")} sub={tr("Bills")} icon={<FileText />} color={DEMO_CARD_COLORS[0]}>
          <DemoTileRow cols={2}>
            <DemoTile color={DEMO_CARD_COLORS[0]} label={tr("Bills")} value={summary.totalBills} />
            <DemoTile color={DEMO_CARD_COLORS[1]} label={tr("Purchase Booking Bills")} value={summary.bookingBills} note={tr("Purchase Booking")} />
          </DemoTileRow>
        </DemoCard>
        <DemoCard title={tr("Total Loaded Quantity")} sub={tr("Total Weight (Gross / Net)")} icon={<Package />} color={DEMO_CARD_COLORS[1]}>
          <DemoBigFigure value={summary.totalLoadedQuantity.toLocaleString()} badge={tr("Units")} />
          <DemoTileRow cols={2}>
            <DemoTile color="#0891b2" label="G" value={<span dir="ltr">{summary.totalGrossWeightKg.toLocaleString()} <small className="text-xs text-slate-500">kg</small></span>} />
            <DemoTile color="#059669" label="N" value={<span dir="ltr">{summary.totalNetWeightKg.toLocaleString()} <small className="text-xs text-slate-500">kg</small></span>} />
          </DemoTileRow>
        </DemoCard>
        <DemoCard title={rb.title} sub={rb.sub} icon={<Globe />} color={DEMO_CARD_COLORS[2]}>
          <DemoRows rows={rb.rows.length ? rb.rows : [["—", t(lang, "tb.no_records_yet", "No records yet")]]} />
        </DemoCard>
      </DemoCards>

      {/* Main Table */}
      <DemoTablePanel>
        <DemoListBar title={tr("Confirm Purchase Bills")} count={shownBills.length} testId="cpb-list-bar">
          <ColumnsButton prefs={cols} testId="cpb-columns" buttonClassName={demoListBtn} />
          <span className="text-[11px] font-bold text-indigo-100">{tr("Payment Type")}:</span>
          {(["all", "advance", "cash", "credit"] as const).map((mode) => (
            <DemoChip key={mode} on={paymentFilter === mode} onClick={() => setPaymentFilter(mode)}>
              {tr(mode)} <span className="opacity-70">{mode === "all" ? scopedBills.length : scopedBills.filter((b) => paymentMatches(b, mode)).length}</span>
            </DemoChip>
          ))}
        </DemoListBar>
        <FixedRows>
          <table className="w-full min-w-[1200px] text-start text-[12.5px] border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11.5px] font-bold text-slate-600 dark:text-slate-300">
                {cols.isOn("idx") && <th className="py-2.5 px-3">#</th>}
                {cols.isOn("confirm") && <th className="py-2.5 px-3">{c("confirm_no")}</th>}
                {cols.isOn("original") && <th className="py-2.5 px-3">{c("original_no")}</th>}
                {cols.isOn("ptype") && <th className="py-2.5 px-3">{tr("Purchase Type")}</th>}
                {cols.isOn("paytype") && <th className="py-2.5 px-3">{tr("Payment Type")}</th>}
                {cols.isOn("supplier") && <th className="py-2.5 px-3">{tr("Supplier")}</th>}
                {cols.isOn("goods") && <th className="py-2.5 px-3">{tr("Goods & Quantity")}</th>}
                {cols.isOn("loaded") && <th className="py-2.5 px-3 text-right">{tr("Loaded Qty")}</th>}
                {cols.isOn("totalrem") && <th className="py-2.5 px-3 text-right">{tr("Total / Remaining")}</th>}
                {cols.isOn("weights") && <th className="py-2.5 px-3 text-right">{tr("Gross / Net (kg)")}</th>}
                {cols.isOn("loading") && <th className="py-2.5 px-3">{tr("Loading Details")}</th>}
                {cols.isOn("paystatus") && <th className="py-2.5 px-3">{tr("Payment Status")}</th>}
                {cols.isOn("actions") && <th className="py-2.5 px-3 text-center">{tr("Actions")}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={cols.shownCount} className="py-12 text-center text-slate-400 font-medium">
                    <RefreshCw className="h-6 w-6 animate-spin mx-auto text-blue-500 mb-2" />
                    <span>{tr("Loading Confirm Purchase Bills...")}</span>
                  </td>
                </tr>
              ) : shownBills.length === 0 ? (
                <tr>
                  <td colSpan={cols.shownCount} className="py-12 text-center text-slate-400 font-medium">
                    <Package className="h-8 w-8 mx-auto text-slate-300 mb-2" />
                    <p className="font-semibold text-slate-600 dark:text-slate-400">
                      {tr("No Confirm Purchase Bills Found")}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {tr("When a Purchase Booking loading entry is saved, its confirm bill appears here automatically.")}
                    </p>
                  </td>
                </tr>
              ) : (
                pageRows.map((bill, i) => {
                  const index = gp.pager.page * gp.pager.pageSize + i;
                  const isBooking = bill.purchaseType === "booking";
                  const remainingDue = Math.max(0, bill.totalPurchaseQuantity - bill.totalLoadedQuantity);
                  const isFullyLoaded = remainingDue === 0;

                  return (
                    <tr
                      key={bill.id}
                      className="hover:bg-blue-50/30 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      {/* Row Index */}
                      {cols.isOn("idx") && <td className="py-2.5 px-3 text-slate-400 font-mono text-xs">
                        {index + 1}
                      </td>}

                      {/* Confirm Bill No */}
                      {cols.isOn("confirm") && <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="font-mono font-black text-blue-700 dark:text-blue-400 text-xs">
                          {bill.confirmBillNo}
                        </span>
                        <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                          <Calendar className="h-3 w-3" />
                          <span>{bill.loadingDate}</span>
                        </div>
                      </td>}

                      {/* Original Purchase Bill No */}
                      {cols.isOn("original") && <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {bill.originalBillNo}
                        </span>
                        <div className="text-[11px] text-slate-400">
                          {bill.countryName} · {bill.branchName}
                        </div>
                      </td>}

                      {/* Purchase Type */}
                      {cols.isOn("ptype") && <td className="py-2.5 px-3 whitespace-nowrap">
                        {isBooking ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800">
                            <Ship className="h-3 w-3" />
                            Booking
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800">
                            <Truck className="h-3 w-3" />
                            Local
                          </span>
                        )}
                      </td>}

                      {/* Payment Type */}
                      {cols.isOn("paytype") && <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={cn(
                          "inline-block px-1.5 py-0.5 rounded text-[11px] font-extrabold uppercase",
                          bill.paymentType.toLowerCase().includes("cash") && "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300",
                          bill.paymentType.toLowerCase().includes("credit") && "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300",
                          bill.paymentType.toLowerCase().includes("advance") && "bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300"
                        )}>
                          {bill.paymentType}
                        </span>
                      </td>}

                      {/* Supplier */}
                      {cols.isOn("supplier") && <td className="py-2.5 px-3 min-w-[140px]">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {bill.supplierName}
                        </div>
                        {bill.supplierAccountNo && (
                          <div className="text-[11px] text-slate-400 font-mono">
                            Acc: {bill.supplierAccountNo}
                          </div>
                        )}
                      </td>}

                      {/* Goods & Lot */}
                      {cols.isOn("goods") && <td className="py-2.5 px-3 min-w-[140px]">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {bill.goodsName}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Lot: {bill.lotNo}
                        </div>
                      </td>}

                      {/* Loaded Quantity */}
                      {cols.isOn("loaded") && <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <span className="font-black text-xs text-blue-700 dark:text-blue-400">
                          {bill.loadedQuantity.toLocaleString()}
                        </span>{" "}
                        <span className="text-[11px] text-slate-500 font-semibold">
                          {bill.quantityUnit}
                        </span>
                      </td>}

                      {/* Total vs Remaining Qty */}
                      {cols.isOn("totalrem") && <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          PO: {bill.totalPurchaseQuantity.toLocaleString()}
                        </div>
                        <div className={cn(
                          "text-[11px] font-semibold",
                          isFullyLoaded ? "text-emerald-600" : "text-amber-600"
                        )}>
                          Rem: {remainingDue.toLocaleString()} {bill.quantityUnit}
                        </div>
                      </td>}

                      {/* Weights */}
                      {cols.isOn("weights") && <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="grid grid-cols-[auto_auto] justify-end gap-x-2 leading-5">
                          <span className="text-[11px] font-bold text-slate-400">{c("gross")}</span>
                          <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200" dir="ltr">{bill.grossWeightKg.toLocaleString()} kg</span>
                          <span className="text-[11px] font-bold text-slate-400">{c("net")}</span>
                          <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200" dir="ltr">{bill.netWeightKg.toLocaleString()} kg</span>
                        </div>
                      </td>}

                      {/* Loading Details (Truck, Driver, Agency) */}
                      {cols.isOn("loading") && <td className="py-2.5 px-3 min-w-[130px]">
                        <div className="font-mono text-xs font-semibold leading-5 text-slate-800 dark:text-slate-200" dir="ltr">
                          {bill.truckNo.split(/,\s*/).map((n) => <div key={n} className="whitespace-nowrap text-start">{n}</div>)}
                        </div>
                        {[bill.driverName, bill.loadingAgency].filter((v) => v && v !== "—").map((v, k) => <div key={k} className="text-[11px] leading-4 text-slate-500 dark:text-slate-400">{v}</div>)}
                      </td>}

                      {/* Payment Status */}
                      {cols.isOn("paystatus") && <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={cn(
                          "inline-block px-1.5 py-0.5 rounded text-[11px] font-bold capitalize",
                          bill.paymentStatus.toLowerCase().includes("paid") || bill.paymentStatus.toLowerCase() === "completed"
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                            : bill.paymentStatus.toLowerCase().includes("partial")
                              ? "bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300"
                              : "bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300"
                        )}>
                          {bill.paymentStatus}
                        </span>
                      </td>}

                      {/* Actions */}
                      {cols.isOn("actions") && <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <RowMoreMenu>
                            <button type="button" role="menuitem" onClick={() => void openBill(bill)}>
                              <Eye className="h-3.5 w-3.5" />
                              {c("view")}
                            </button>
                            <button type="button" role="menuitem" onClick={() => void openBill(bill)}>
                              <Printer className="h-3.5 w-3.5" />
                              {c("print")}
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                // The next destination (Warehouse / Re-export) is chosen on the common Consignment page.
                                const params = new URLSearchParams({ tab: "loadings", source: "purchase_booking", q: bill.loadingEntryNo || bill.originalBillNo });
                                window.open(`/dashboard/consignment?${params}`, "_self");
                              }}
                              className="text-emerald-700 dark:text-emerald-300"
                              title={tr("Transfer")}
                            >
                              <ArrowRightLeft className="h-3.5 w-3.5" />
                              {tr("Transfer")}
                            </button>
                          </RowMoreMenu>
                      </td>}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </FixedRows>
        {shownBills.length > 0 ? (
          <div className="flex justify-end border-t border-slate-100 px-3 py-2 dark:border-slate-800">
            <GmailPagination total={shownBills.length} {...gp.pager} />
          </div>
        ) : null}
      </DemoTablePanel>
    </div>
  );
}
