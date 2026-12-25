"use client";

import React, { useMemo, useState } from "react";
import { Eye, Filter, Link2, Package, RefreshCcw, Ship } from "lucide-react";
import { ColumnsButton, type ColumnDef, type useColumnPrefs } from "@/components/design/table-tools";
import { RowMoreMenu } from "@/components/layout/top-bar-tools";
import type { LoadingAmounts, LoadingDashboardRow } from "@/lib/purchases/loading-dashboard-model";
import { dmy } from "@/lib/purchases/loading-route";
import { cn } from "@/lib/utils";
import {
  LsAccounts, LsBranch, LsCard, LsCards, LsChip, LsHead, LsKpis, LsMenu, LsPanel, LsPlace, LsQty, LsRows, LsStatus, LsSub, LsTableTitle, LsTopBar, LsWeight,
  fmt2, fmtN, lsBtn, lsG1, lsGroupTh, lsIconBtn, lsTable, lsTd, lsTdN, pctOf, type LsLevel,
} from "./loading-statement-chrome";

type Tt = (key: string, fallback: string) => string;

/** Columns of the Loading & Dispatch table (⚙ Columns). The Branch column exists only for Super Admin / Country Admin. */
export function loadingDashboardColumns(tt: Tt, level: LsLevel): ColumnDef[] {
  return [
    { key: "sr", label: tt("lsx.col_sr", "SR#") },
    { key: "loadingNo", label: tt("lsx.col_loading_no", "Loading no.") },
    { key: "booking", label: tt("lsx.col_booking_no", "Booking no.") },
    ...(level !== "branch" ? [{ key: "branch", label: tt("lsx.col_branch", "Branch") }] : []),
    { key: "accounts", label: tt("lsx.col_accounts", "Accounts") },
    { key: "goods", label: tt("lsx.col_goods", "Goods") },
    { key: "shipping", label: tt("lsx.g_shipping", "Shipping") },
    { key: "total", label: tt("lsx.g_total", "Total") },
    { key: "amount", label: tt("lsx.g_amount", "Amount") },
    { key: "loadingRoute", label: tt("lsx.col_loading_country", "Loading country") },
    { key: "receivedRoute", label: tt("lsx.col_received_country", "Received country") },
    { key: "status", label: tt("common.status", "Status") },
    { key: "actions", label: tt("common.actions", "Actions"), locked: true },
  ];
}

/** Purchase · Advance paid · Remaining of one slice: purchase currency above, final (AED) amount below. */
function AmountCells({ a, cur, fin }: { a: LoadingAmounts; cur: string; fin: string }) {
  const cellOf = (p: number, f: number, tone: string, first?: boolean, empty?: boolean) => (
    <td className={cn(lsTdN, first && lsG1)}>
      {empty ? <span className="text-slate-400">—</span> : (
        <>
          <div className={cn("font-extrabold", tone)} dir="ltr">{fmt2(p)} <i className="text-[10.5px] not-italic text-slate-500">{cur}</i></div>
          {cur !== fin ? <small className="block text-[11.5px] text-slate-500" dir="ltr">{fmt2(f)} {fin}</small> : null}
        </>
      )}
    </td>
  );
  return (
    <>
      {cellOf(a.purchase, a.final, "text-slate-900 dark:text-slate-100", true)}
      {cellOf(a.advance, a.advanceFinal, "text-[#047857]", false, !(a.advance > 0))}
      {cellOf(a.remaining, a.remainingFinal, "text-[#b91c1c]")}
    </>
  );
}

export function LoadingDashboardTable({ rows, loading, tt, onOpen, onTransfer, level = "super", cols, initialOpen }: {
  rows: LoadingDashboardRow[];
  loading: boolean;
  tt: Tt;
  onOpen: (order: any) => void;
  onTransfer: (row: LoadingDashboardRow) => void;
  level?: LsLevel;
  cols?: ReturnType<typeof useColumnPrefs>;
  /** Booking numbers whose containers start expanded (e.g. a deep link / preview). */
  initialOpen?: string[];
}) {
  const [open, setOpen] = useState<Record<string, boolean>>(() => Object.fromEntries((initialOpen || []).map((k) => [k, true])));
  const on = (k: string) => (k === "branch" && level === "branch" ? false : cols ? cols.isOn(k) : true);
  const lead = ["sr", "loadingNo", "booking", "branch", "accounts", "goods"].filter(on).length + 1; // + the expand column
  const ship = on("shipping") ? 2 : 0;
  const route = ["loadingRoute", "receivedRoute"].filter(on).length;
  const tail = ["status", "actions"].filter(on).length;
  const colCount = lead + ship + (on("total") ? 2 : 0) + (on("amount") ? 3 : 0) + route + tail;

  const statusLabel = (s: LoadingDashboardRow["status"]) =>
    s === "loaded" ? tt("plrf.st_loaded", "Fully loaded") : s === "partial" ? tt("plrf.st_partial", "Partly loaded") : tt("plrf.st_pending", "Not loaded");
  const tone = (s: LoadingDashboardRow["status"]) => (s === "loaded" ? "full" : s === "partial" ? "partial" : "pending") as "full" | "partial" | "pending";
  const transit = <span className="mt-[3px] inline-block rounded-full bg-[#dbeafe] px-2 py-px text-[10.5px] font-extrabold text-[#1d4ed8]">{tt("plrf.st_transit", "In transit")}</span>;
  const empty = (n: number, first?: boolean) => Array.from({ length: n }, (_, i) => <td key={i} className={cn(lsTd, first && i === 0 && lsG1)} />);

  return (
    <div className="overflow-x-auto">
      <table className={lsTable}>
        <thead>
          <tr>
            <th colSpan={lead} className={cn(lsGroupTh, "bg-[#e0e7ff] dark:bg-slate-800")} />
            {ship > 0 && <th colSpan={2} className={cn(lsGroupTh, lsG1, "bg-[#ecfeff] text-[#0e7490]")}>{tt("lsx.g_shipping", "Shipping")}</th>}
            {on("total") && <th colSpan={2} className={cn(lsGroupTh, lsG1, "bg-[#e0e7ff] text-slate-800 dark:bg-slate-800 dark:text-slate-100")}>{tt("lsx.g_total", "Total")}</th>}
            {on("amount") && <th colSpan={3} className={cn(lsGroupTh, lsG1, "bg-[#fef3c7] text-[#b45309]")}>{tt("lsx.g_amount", "Amount")}</th>}
            {route > 0 && <th colSpan={route} className={cn(lsGroupTh, lsG1, "bg-[#e0e7ff] text-slate-800 dark:bg-slate-800 dark:text-slate-100")}>{tt("lsx.g_route", "Route")}</th>}
            {tail > 0 && <th colSpan={tail} className={cn(lsGroupTh, lsG1, "bg-[#e0e7ff] dark:bg-slate-800")} />}
          </tr>
          <tr>
            <LsHead label={<span className="sr-only">{tt("plrf.expand", "Show containers")}</span>} />
            {on("sr") && <LsHead label={tt("lsx.col_sr", "SR#")} />}
            {on("loadingNo") && <LsHead label={tt("lsx.col_loading_no", "Loading no.")} sub={tt("lsx.col_loading_date", "Loading date")} />}
            {on("booking") && <LsHead label={tt("lsx.col_booking_no", "Booking no.")} sub={tt("lsx.col_date", "Date")} />}
            {on("branch") && <LsHead label={tt("lsx.col_branch", "Branch")} />}
            {on("accounts") && <LsHead label={tt("lsx.col_accounts", "Accounts")} sub={tt("lsx.col_accounts_sub", "P: Purchase · S: Sales")} />}
            {on("goods") && <LsHead label={tt("lsx.col_goods", "Goods")} sub={tt("lsx.col_goods_sub", "Brand · Size")} />}
            {ship > 0 && <><LsHead className={lsG1} label={tt("lsx.col_bl_no", "B/L no.")} /><LsHead label={tt("lsx.col_shipping_line", "Shipping line")} sub={tt("lsx.col_vessel", "Vessel")} /></>}
            {on("total") && <><LsHead numeric className={lsG1} label={tt("lsx.col_quantity", "Quantity")} sub={tt("lsx.col_packing_loaded", "Packing · Loaded")} /><LsHead numeric label={tt("lsx.col_gross", "Gross weight")} sub={tt("lsx.col_net_kg", "Net weight (kg)")} /></>}
            {on("amount") && <>
              <LsHead numeric className={lsG1} label={tt("lsx.col_purchase", "Purchase")} sub={tt("lsx.col_final", "Final")} />
              <LsHead numeric label={tt("plrf.col_advance_paid", "Advance Paid")} sub={tt("lsx.col_final", "Final")} />
              <LsHead numeric label={tt("lsx.col_remaining", "Remaining")} sub={tt("lsx.col_final", "Final")} />
            </>}
            {on("loadingRoute") && <LsHead className={lsG1} label={tt("lsx.col_loading_country", "Loading country")} sub={tt("lsx.col_loading_port_date", "Loading port · Loading date")} />}
            {on("receivedRoute") && <LsHead className={on("loadingRoute") ? undefined : lsG1} label={tt("lsx.col_received_country", "Received country")} sub={tt("lsx.col_received_port_date", "Received port · Received date")} />}
            {on("status") && <LsHead className={lsG1} label={tt("common.status", "Status")} sub={tt("lsx.col_status_containers", "Progress · containers")} />}
            {on("actions") && <LsHead className={on("status") ? undefined : lsG1} label={tt("common.actions", "Actions")} />}
          </tr>
        </thead>
        <tbody className="font-medium">
          {rows.map((r) => {
            const expanded = !!open[r.bookingNo];
            const form: Record<string, any> = r.order?.form_data?.form || {};
            const pct = pctOf(r.loadedQty, r.totalQty);
            const first = r.containers[0];
            return (
              <React.Fragment key={r.order.id}>
                <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className={cn(lsTd, "text-center")}>
                    {r.containers.length > 0 && (
                      <button type="button" aria-label={tt("plrf.expand", "Show containers")} title={tt("plrf.expand", "Show containers")} aria-expanded={expanded}
                        onClick={() => setOpen((o) => ({ ...o, [r.bookingNo]: !o[r.bookingNo] }))}
                        className="h-[26px] w-[26px] cursor-pointer rounded-[7px] border border-slate-300 bg-white font-black text-[#1d4ed8] hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900">
                        {expanded ? "−" : "+"}
                      </button>
                    )}
                  </td>
                  {on("sr") && <td className={lsTd}><b>{String(r.serial).padStart(2, "0")}</b></td>}
                  {on("loadingNo") && <td className={cn(lsTd, "whitespace-nowrap")}>
                    {r.loadingNos.length ? <><b className="font-mono">{Array.from(new Set(r.loadingNos)).join(", ")}</b><LsSub>{dmy(first?.loadingDate) || "—"}</LsSub></> : <span className="text-slate-400">—</span>}
                  </td>}
                  {on("booking") && <td className={cn(lsTd, "whitespace-nowrap")}><b className="font-mono text-[#1d4ed8] dark:text-blue-400">{r.bookingNo || "—"}</b><LsSub>{dmy(r.bookingDate) || "—"}</LsSub></td>}
                  {on("branch") && <LsBranch level={level} code={r.branchCode} name={r.branchName} path={[r.countryName, r.branchName].filter(Boolean).join(" › ")} />}
                  {on("accounts") && <LsAccounts
                    p={{ no: String(form.purchaseAccountNumber || form.purchaseAccountNo || ""), name: r.purchaseAccount }}
                    s={{ no: String(form.salesAccountNumber || form.salesAccountNo || ""), name: r.salesAccount }} />}
                  {on("goods") && <td className={cn(lsTd, "min-w-[110px]")}><b>{r.goodsName || "—"}</b>{r.brand ? <LsSub>{r.brand}</LsSub> : null}</td>}
                  {ship > 0 && <>
                    <td className={cn(lsTd, lsG1, "whitespace-nowrap font-mono")}><b>{r.blNos || "—"}</b></td>
                    <td className={cn(lsTd, "whitespace-nowrap")}><b>{r.shippingLine || "—"}</b><LsSub>{r.vessel || "—"}</LsSub></td>
                  </>}
                  {on("total") && <>
                    <LsQty className={lsG1} qty={r.totalQty} unit={r.unit}
                      extra={<small className="block text-[11.5px] font-extrabold text-[#1d4ed8]">{tt("pap.loaded", "Loaded")} <span dir="ltr">{fmtN(r.loadedQty)}</span></small>} />
                    <LsWeight gross={r.totalGross || r.gross} net={r.totalNet || r.net} />
                  </>}
                  {on("amount") && <AmountCells a={r.amounts} cur={r.purchaseCurrency} fin={r.finalCurrency} />}
                  {on("loadingRoute") && <LsPlace className={lsG1} country={r.route.loadingCountry} port={r.route.loadingPort} date={dmy(r.route.loadingDate || r.loadingDate)} />}
                  {on("receivedRoute") && <LsPlace className={on("loadingRoute") ? undefined : lsG1} country={r.route.receivedCountry} port={r.route.receivedPort} date={dmy(r.route.receivedDate)} />}
                  {on("status") && <LsStatus className={lsG1} tone={tone(r.status)} label={statusLabel(r.status)} pct={pct}
                    lines={[`${pct}% · ${r.containers.length} ${tt("lsx.containers", "containers")}`, ...(r.inTransit ? [transit] : [])]} />}
                  {on("actions") && <td className={cn(lsTd, "whitespace-nowrap", on("status") ? undefined : lsG1)}>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => onOpen(r.order)} className={lsIconBtn} title={tt("plrf.open_workflow", "Open Workflow")} aria-label={tt("plrf.open_workflow", "Open Workflow")}>
                        <Eye className="h-4 w-4 text-blue-600" />
                      </button>
                      <RowMoreMenu>
                        <button type="button" role="menuitem" onClick={() => onOpen(r.order)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800">
                          <Eye className="h-3.5 w-3.5 text-blue-600" />{tt("plrf.open_workflow", "Open Workflow")}
                        </button>
                        {r.containers.length > 0 && (
                          <button type="button" role="menuitem" onClick={() => onTransfer(r)} title={tt("plf.transfer_remaining_balance", "Transfer Remaining Balance to Journal")}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-bold text-emerald-700 hover:bg-slate-50 dark:hover:bg-slate-800">
                            <Link2 className="h-3.5 w-3.5" />{tt("plrf.transfer_remaining", "Transfer Remaining")}
                          </button>
                        )}
                      </RowMoreMenu>
                    </div>
                  </td>}
                </tr>
                {expanded && r.containers.map((c) => (
                  <tr key={c.id} className="bg-slate-50 dark:bg-slate-900/50" data-testid="ld-container-row">
                    <td className={lsTd} />
                    {on("sr") && <td className={lsTd} />}
                    {on("loadingNo") && <td className={cn(lsTd, "whitespace-nowrap ps-7")}>
                      <span aria-hidden>📦 </span><b className="font-mono">{c.containerNo || "—"}</b>
                      <LsSub>{tt("plrf.seal_no", "Seal No")} {c.sealNo || "—"}</LsSub>
                      <LsSub>{[c.loadingNo, dmy(c.loadingDate)].filter(Boolean).join(" · ") || "—"}</LsSub>
                    </td>}
                    {on("booking") && <td className={lsTd} />}
                    {on("branch") && <td className={lsTd} />}
                    {on("accounts") && <td className={lsTd} />}
                    {on("goods") && <td className={lsTd} />}
                    {ship > 0 && <><td className={cn(lsTd, lsG1, "whitespace-nowrap font-mono")}>{r.blNos || ""}</td><td className={lsTd} /></>}
                    {on("total") && <><LsQty className={lsG1} qty={c.amounts.qty} unit={r.unit} /><LsWeight gross={c.gross} net={c.net} /></>}
                    {on("amount") && <AmountCells a={c.amounts} cur={r.purchaseCurrency} fin={r.finalCurrency} />}
                    {on("loadingRoute") && empty(1, true)}
                    {on("receivedRoute") && empty(1, !on("loadingRoute"))}
                    {on("status") && <td className={cn(lsTd, lsG1)}>{c.inTransit ? transit : <span className="inline-block rounded-full bg-[#d1fae5] px-2.5 py-[3px] text-[11px] font-extrabold text-[#047857]">{tt("pap.loaded", "Loaded")}</span>}</td>}
                    {on("actions") && <td className={lsTd} />}
                  </tr>
                ))}
              </React.Fragment>
            );
          })}
          {rows.length === 0 && loading && (
            <tr>
              <td colSpan={colCount} className="px-6 py-12 text-center font-semibold text-slate-500">{tt("common.loading", "Loading...")}</td>
            </tr>
          )}
          {rows.length === 0 && !loading && (
            <tr>
              <td colSpan={colCount} className="px-6 py-12 text-center text-muted-foreground">
                <Package className="mx-auto mb-3 h-10 w-10 text-slate-300" />
                <p className="font-bold text-slate-700">{tt("plrf.no_bills", "No Bills Found")}</p>
                <p className="text-xs">{tt("plrf.no_bills_desc", "No matching purchase order records available.")}</p>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** The Loading & Dispatch list (owner demo 26 Dec): ONE top bar · 3 cards · coloured heading · grid table. Figures from the rows only. */
export function LoadingDispatchList({
  lang, tt, rows, allCount, loading, level, cols, scopeSlot, query, onQuery, filterTab, onFilterTab, onRefresh, onBack, onClose, onOpen, onTransfer, initialOpen,
}: {
  lang: string; tt: Tt; rows: LoadingDashboardRow[]; allCount: number; loading: boolean; level: LsLevel; cols: ReturnType<typeof useColumnPrefs>;
  scopeSlot?: React.ReactNode; query: string; onQuery: (v: string) => void;
  filterTab: "all" | "pending" | "loaded"; onFilterTab: (v: "all" | "pending" | "loaded") => void;
  onRefresh: () => void; onBack?: () => void; onClose?: () => void;
  onOpen: (order: any) => void; onTransfer: (row: LoadingDashboardRow) => void; initialOpen?: string[];
}) {
  const ldCards = useMemo(() => {
    const booked = rows.reduce((a, r) => a + r.totalQty, 0);
    const loaded = rows.reduce((a, r) => a + Math.min(r.loadedQty, r.totalQty || r.loadedQty), 0);
    const curs = Array.from(new Set(rows.map((r) => r.purchaseCurrency).filter(Boolean)));
    const fins = Array.from(new Set(rows.map((r) => r.finalCurrency).filter(Boolean)));
    const sum = (k: "purchase" | "final" | "advance" | "advanceFinal" | "remaining" | "remainingFinal") => rows.reduce((a, r) => a + r.amounts[k], 0);
    const containers = rows.reduce((a, r) => a + r.containers.length, 0);
    const count = (st: string) => rows.filter((r) => r.status === st).length;
    const group = (pick: (r: (typeof rows)[number]) => string) => {
      const m = new Map<string, number>();
      rows.forEach((r) => { const k = pick(r) || "—"; m.set(k, (m.get(k) || 0) + 1); });
      return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
    };
    return { booked, loaded, left: Math.max(0, booked - loaded), curs, fins, sum, containers, count, group };
  }, [rows]);

  return (
    <>
        <LsTopBar
          lang={lang}
          testId="ld-top"
          title={tt("plrf.dashboard_title", "Loading & Dispatch Dashboard")}
          icon={<Ship />}
          role={scopeSlot}
          search={query}
          onSearch={onQuery}
          searchPlaceholder={tt("plrf.search_ph", "Search PO / BL / Container...")}
          onBack={onBack}
          onClose={onClose}
        >
          <LsMenu testId="ld-filters" active={filterTab !== "all"} icon={<Filter className="h-3.5 w-3.5" />}
            label={<>{tt("tblt.filters", "Filters")}{filterTab !== "all" ? <span className="grid h-4 min-w-4 place-items-center rounded-full bg-amber-400 px-1 text-[10px] font-black text-slate-900">1</span> : null}</>}
            items={[
              { key: "all", label: <span className={filterTab === "all" ? "text-blue-700" : undefined}>{tt("plrf.tab_all_bills", "All Bills")} ({allCount})</span>, onClick: () => onFilterTab("all") },
              { key: "loaded", label: <span className={filterTab === "loaded" ? "text-blue-700" : undefined}>{tt("plrf.tab_loaded", "Loaded / Multi-Entry")}</span>, onClick: () => onFilterTab("loaded") },
              { key: "pending", label: <span className={filterTab === "pending" ? "text-blue-700" : undefined}>{tt("plrf.tab_pending", "Pending Loading")}</span>, onClick: () => onFilterTab("pending") },
            ]} />
          <ColumnsButton prefs={cols} testId="ld-columns" buttonClassName={lsBtn} />
          <button type="button" onClick={onRefresh} className={lsBtn}>
            <RefreshCcw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {tt("common.refresh", "Refresh")}
          </button>
        </LsTopBar>

        <LsCards>
          <LsCard color="#2563eb" testId="ld-card-summary" title={tt("pap.loadingSummary", "Loading Summary")} sub={`${fmtN(rows.length)} ${tt("lsx.bills", "bills")} · ${tt("lsx.col_quantity", "Quantity")}`}>
            <LsKpis items={[
              { label: tt("lsx.booked", "Booked"), value: fmtN(ldCards.booked), note: `${fmtN(rows.length)} ${tt("lsx.bills", "bills")}`, color: "#0f172a" },
              { label: tt("pap.loaded", "Loaded"), value: fmtN(ldCards.loaded), note: `${pctOf(ldCards.loaded, ldCards.booked)}% ${tt("lsx.pct_loaded", "loaded")}`, color: "#1d4ed8" },
              { label: tt("pap.leftToLoad", "Left to Load"), value: fmtN(ldCards.left), note: `${pctOf(ldCards.left, ldCards.booked)}% ${tt("lsx.pct_pending", "pending")}`, color: "#b91c1c" },
            ]} />
          </LsCard>
          {(() => {
            // One purchase currency → its figures with the final (AED) amount below; mixed currencies → the final-currency totals only.
            const one = ldCards.curs.length <= 1;
            const fin = ldCards.fins.length === 1 ? ldCards.fins[0] : "";
            const cur = ldCards.curs[0] || "";
            const k = (p: "purchase" | "advance" | "remaining", f: "final" | "advanceFinal" | "remainingFinal") => one
              ? { value: fmtN(ldCards.sum(p)), note: fin && fin !== cur ? `${fmtN(ldCards.sum(f))} ${fin}` : "" }
              : { value: fmtN(ldCards.sum(f)), note: fin };
            return (
              <LsCard color="#d97706" testId="ld-card-amount" title={tt("lsx.g_amount", "Amount")}
                sub={one ? `${tt("lsx.purchase_currency", "Purchase currency")} ${cur || "—"}` : `${tt("lsx.final_currency", "Final currency")} ${fin || "—"}`}>
                <LsKpis items={[
                  { label: tt("lsx.col_purchase", "Purchase"), ...k("purchase", "final"), color: "#0f172a" },
                  { label: tt("lsx.advance", "Advance"), ...k("advance", "advanceFinal"), color: "#047857" },
                  { label: tt("lsx.col_remaining", "Remaining"), ...k("remaining", "remainingFinal"), color: "#b91c1c" },
                ]} />
              </LsCard>
            );
          })()}
          {(() => {
            const bills = tt("lsx.bills", "bills");
            const status = { key: "st", label: tt("common.status", "Status"), value: `${ldCards.count("pending")} ${tt("lsx.st_not", "not")} · ${ldCards.count("partial")} ${tt("lsx.st_part", "part")} · ${ldCards.count("loaded")} ${tt("lsx.st_full", "full")}` };
            const containers = { key: "ct", label: tt("lsx.containers_cap", "Containers"), value: fmtN(ldCards.containers) };
            if (level === "super") {
              const g = ldCards.group((r) => r.countryName);
              return <LsCard color="#0d9488" testId="ld-card-role" title={`${tt("pap.countries", "Countries")} (${g.length})`} sub={tt("tb.country_wise", "Country-wise")}>
                <LsRows rows={[...g.map(([c, n]) => ({ key: c, label: c, value: `${n} ${bills}` })), containers, status]} />
              </LsCard>;
            }
            if (level === "country") {
              const g = ldCards.group((r) => r.branchName);
              const countries = ldCards.group((r) => r.countryName).map(([c]) => c).filter((c) => c !== "—");
              return <LsCard color="#0d9488" testId="ld-card-role" title={`${tt("lsx.branches", "Branches")} (${g.length})`} sub={countries.join(" · ") || tt("tb.branch_wise", "Branch-wise")}>
                <LsRows rows={[...g.map(([b, n]) => ({ key: b, label: b, value: `${n} ${bills}` })), status]} />
              </LsCard>;
            }
            const mine = ldCards.group((r) => r.branchName)[0]?.[0] || "—";
            return <LsCard color="#0d9488" testId="ld-card-role" title={mine} sub={tt("lsx.your_branch", "Your branch")}>
              <LsRows rows={[{ key: "b", label: tt("lsx.bills_cap", "Bills"), value: fmtN(rows.length) }, containers, status]} />
            </LsCard>;
          })()}
        </LsCards>

        <LsPanel>
          <LsTableTitle testId="ld-list-bar" title={tt("lsx.ld_title", "Loading & Dispatch")} count={`${rows.length} ${tt("lsx.bills", "bills")}`}
            chips={<LsChip>{tt("lsx.press_plus", "Press + to see containers")}</LsChip>} />
          <LoadingDashboardTable rows={rows} loading={loading} tt={tt} level={level} cols={cols} onOpen={onOpen} onTransfer={onTransfer} initialOpen={initialOpen} />
        </LsPanel>
    </>
  );
}
