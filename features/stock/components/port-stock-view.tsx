"use client";

/**
 * Port Stock (Booking & Import) — READ-ONLY view on the canonical Stock Journal (docs/stock-journal.md).
 * Data: GET /api/erp/inventory/journal-stock (scoped server-side), Purchase Booking rows only. Nothing is written here and no
 * stock path is added: physical stock stays in product_inventory_balances + stock_movements. Per goods line (lot) of a bill:
 *   purchased        = booked quantity of the line
 *   sold from port   = Confirm Stock rows sent to Local Sales / Export / Direct Sale
 *   to warehouse     = Confirm Stock rows sent to a warehouse (they now belong to the Warehouse Account)
 *   balance at port  = purchased − sold from port − to warehouse
 */
import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Anchor, Boxes, ShoppingCart, Warehouse, ArrowRight, RefreshCw } from "lucide-react";
import { DemoCard, DemoCards, DemoBigFigure, DemoRows, DemoTopBar, DemoListBar, DemoTablePanel, DEMO_CARD_COLORS, demoSelect } from "@/components/design/demo-kit";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { localizeGoods } from "@/lib/i18n/transliteration";
import { translateValue } from "@/lib/i18n/table-values";
import type { StockJournalRow } from "@/lib/services/stock-journal-service";

type Status = "not_loaded" | "in_transit" | "at_port" | "partly_sold" | "sold_out";
type UnitQty = Record<string, number>;
type Sale = { ref: string; customer: string; qty: number; unit: string; kind: "sales_booking" | "export" | "direct_sale"; date: string | null };
type Lot = {
  key: string;
  goods: string;
  goodsSub: string;
  unit: string;
  bill: string;
  billSub: string;
  supplier: string;
  port: string;
  container: string;
  purchased: number;
  notLoaded: number;
  inTransit: number;
  atPort: number;
  sold: number;
  toWarehouse: number;
  warehouses: string[];
  balance: number;
  sales: Sale[];
  status: Status;
  countryName: string;
  branchName: string;
};

const EPS = 0.0001;
const STATUS_COLOR: Record<Status, string> = { not_loaded: "#64748b", in_transit: "#0284c7", at_port: "#7c3aed", partly_sold: "#d97706", sold_out: "#059669" };
const STATUS_ORDER: Status[] = ["not_loaded", "in_transit", "at_port", "partly_sold", "sold_out"];
const SALE_KIND = { local_sales: "sales_booking", export: "export", direct_sale: "direct_sale" } as const;
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });
const add = (t: UnitQty, unit: string, q: number) => { t[unit] = (t[unit] ?? 0) + q; };

export function buildLots(rows: StockJournalRow[], lang: string): Lot[] {
  const map = new Map<string, Lot>();
  for (const r of rows) {
    if (r.sourceType !== "purchase_booking") continue;
    const key = `${r.sourceId}|${r.lineKey}`;
    let lot = map.get(key);
    if (!lot) {
      lot = {
        key,
        goods: localizeGoods(r.productName, lang) || r.productName,
        goodsSub: [r.origin, r.brand, r.size, r.unit].filter(Boolean).join(" · "),
        unit: r.unit || "",
        bill: r.billNumber,
        billSub: [r.manualBillNumber && r.manualBillNumber !== r.billNumber ? r.manualBillNumber : "", r.bookingNo].filter(Boolean).join(" · "),
        supplier: r.supplierName,
        port: "",
        container: "",
        purchased: r.bookedQuantity,
        notLoaded: 0, inTransit: 0, atPort: 0, sold: 0, toWarehouse: 0,
        warehouses: [],
        balance: 0,
        sales: [],
        status: "not_loaded",
        countryName: r.countryName,
        branchName: r.branchName,
      };
      map.set(key, lot);
    }
    if (!lot.port && r.loadingDetail?.receivingPlace) lot.port = r.loadingDetail.receivingPlace;
    if (!lot.container && r.truckOrContainer) lot.container = r.truckOrContainer;
    const q = Number(r.quantity) || 0;
    if (r.stage === "booking") lot.notLoaded += q;
    else if (r.stage === "transit") { if (r.stockStatus === "at_port") lot.atPort += q; else lot.inTransit += q; }
    else if (r.stage === "receiving" || r.stage === "ready") lot.atPort += q;
    else if (r.transferId && r.destinationType === "warehouse") {
      lot.toWarehouse += q;
      if (r.warehouseName && !lot.warehouses.includes(r.warehouseName)) lot.warehouses.push(r.warehouseName);
    } else if (r.transferId && r.destinationType && r.destinationType in SALE_KIND) {
      lot.sold += q;
      lot.sales.push({
        ref: r.salesOrderNo || r.documentRef || r.transferNo || "—",
        customer: r.customerName || "",
        qty: q,
        unit: r.unit || "",
        kind: SALE_KIND[r.destinationType as keyof typeof SALE_KIND],
        date: (r.issuedAt || r.confirmedAt || "").slice(0, 10) || null,
      });
    }
  }
  const lots = [...map.values()];
  for (const l of lots) {
    l.balance = Math.max(0, l.purchased - l.sold - l.toWarehouse);
    l.status = l.purchased > EPS && l.balance <= EPS && l.sold + l.toWarehouse > EPS ? "sold_out"
      : l.sold + l.toWarehouse > EPS ? "partly_sold"
      : l.atPort > EPS ? "at_port"
      : l.inTransit > EPS ? "in_transit"
      : "not_loaded";
  }
  return lots;
}

export function PortStockView({ lang: langProp, role }: { lang?: string; role?: string | null }) {
  const s = useErpScreen("pst", langProp);
  const t = (k: string, fb: string) => s.t(k, fb);
  const unitLabel = (u: string) => (u ? translateValue(s.lang, u) : "");
  const qtyText = (q: UnitQty) => {
    const parts = Object.entries(q).filter(([, v]) => Math.abs(v) > EPS).sort(([a], [b]) => a.localeCompare(b));
    return parts.length ? parts.map(([u, v]) => `${fmt(v)}${u ? ` ${unitLabel(u)}` : ""}`).join(" · ") : "0";
  };

  const [rows, setRows] = useState<StockJournalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [search, setSearch] = useState("");
  const [quality, setQuality] = useState("");
  const [port, setPort] = useState("");
  const [status, setStatus] = useState<Status | "">("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    const params = new URLSearchParams({ stage: "all", sourceType: "purchase_booking", page: "1", limit: "2000", lang: s.lang });
    fetch(`/api/erp/inventory/journal-stock?${params}`, { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok || !body?.ok) throw new Error("load failed");
        if (!cancelled) setRows(Array.isArray(body.data?.rows) ? body.data.rows : []);
      })
      .catch(() => { if (!cancelled) { setRows([]); setFailed(true); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [s.lang, reload]);

  const lots = useMemo(() => buildLots(rows, s.lang), [rows, s.lang]);
  const qualities = useMemo(() => [...new Set(lots.map((l) => l.goods))].sort(), [lots]);
  const ports = useMemo(() => [...new Set(lots.map((l) => l.port).filter(Boolean))].sort(), [lots]);

  const needle = search.trim().toLowerCase();
  const scoped = lots.filter((l) => (!quality || l.goods === quality) && (!port || l.port === port)
    && (!needle || [l.goods, l.goodsSub, l.bill, l.billSub, l.supplier, l.port, l.container, ...l.sales.flatMap((x) => [x.ref, x.customer])].some((v) => v.toLowerCase().includes(needle))));
  const shown = scoped.filter((l) => !status || l.status === status);

  // Cards follow the search / quality / port filters (not the status chip, so the chips keep their counts meaningful).
  const tot = useMemo(() => {
    const purchased: UnitQty = {}, notLoaded: UnitQty = {}, inTransit: UnitQty = {}, atPort: UnitQty = {}, toWh: UnitQty = {}, balance: UnitQty = {}, sold: UnitQty = {};
    const saleKind: Record<Sale["kind"], UnitQty> = { sales_booking: {}, export: {}, direct_sale: {} };
    const groups = new Map<string, UnitQty>();
    const bills = new Set<string>();
    const byCountry = role === "super_admin" || new Set(scoped.map((l) => l.countryName)).size > 1;
    for (const l of scoped) {
      add(purchased, l.unit, l.purchased); add(notLoaded, l.unit, l.notLoaded); add(inTransit, l.unit, l.inTransit); add(atPort, l.unit, l.atPort);
      add(toWh, l.unit, l.toWarehouse); add(balance, l.unit, l.balance); add(sold, l.unit, l.sold);
      for (const x of l.sales) { add(saleKind[x.kind], x.unit, x.qty); bills.add(x.ref); }
      const g = (byCountry ? l.countryName : l.branchName) || "—";
      const gq = groups.get(g) ?? {};
      add(gq, l.unit, l.balance);
      groups.set(g, gq);
    }
    return { purchased, notLoaded, inTransit, atPort, toWh, balance, sold, saleKind, groups, bills: bills.size, byCountry };
  }, [scoped, role]);

  const counts = Object.fromEntries(STATUS_ORDER.map((st) => [st, scoped.filter((l) => l.status === st).length])) as Record<Status, number>;
  const statusLabel: Record<Status, string> = {
    not_loaded: t("not_loaded", "Not loaded"),
    in_transit: t("in_transit", "In transit"),
    at_port: t("at_port", "At port"),
    partly_sold: t("partly_sold", "Partly sold"),
    sold_out: t("sold_out", "Sold out"),
  };
  const saleLabel: Record<Sale["kind"], string> = {
    sales_booking: t("sales_booking", "Sales Booking"),
    export: t("export", "Export"),
    direct_sale: t("direct_sale", "Direct sale"),
  };
  const roleChip = role ? translateValue(s.lang, role.replace(/_/g, " ").toUpperCase()) : null;
  const chip = (on: boolean) => `inline-flex h-[30px] items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition ${on ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`;
  const th = "px-3 py-2 text-start align-bottom text-[11px] font-extrabold uppercase tracking-wide text-slate-600";
  const sub = "block text-[10px] font-semibold normal-case tracking-normal text-slate-400";

  return (
    <div dir={s.dir} className="space-y-3 p-2 sm:p-3" data-testid="port-stock">
      <DemoTopBar
        title={t("title", "Port Stock")}
        icon={<Anchor />}
        chips={roleChip ? [roleChip] : undefined}
        search={search}
        onSearch={setSearch}
        searchPlaceholder={t("search", "Search lot, bill, container…")}
        onBack={() => window.history.back()}
        backLabel={t("back", "Back")}
      >
        <select aria-label={t("all_qualities", "All qualities")} className={`${demoSelect} w-full sm:w-auto`} value={quality} onChange={(e) => setQuality(e.target.value)}>
          <option value="">{t("all_qualities", "All qualities")}</option>
          {qualities.map((q) => <option key={q} value={q}>{q}</option>)}
        </select>
        <select aria-label={t("all_ports", "All ports")} className={`${demoSelect} w-full sm:w-auto`} value={port} onChange={(e) => setPort(e.target.value)}>
          <option value="">{t("all_ports", "All ports")}</option>
          {ports.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </DemoTopBar>

      <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-600">
        <span className="rounded-md bg-slate-100 px-2 py-1">{t("flow_purchase", "Purchase Booking / Import")}</span>
        <ArrowRight className="h-3.5 w-3.5 text-slate-400 rtl:rotate-180" aria-hidden="true" />
        <span className="rounded-md bg-violet-100 px-2 py-1 text-violet-800">{t("flow_port", "At port — sell from here on Sales Booking / Export")}</span>
        <ArrowRight className="h-3.5 w-3.5 text-slate-400 rtl:rotate-180" aria-hidden="true" />
        <span className="rounded-md bg-slate-100 px-2 py-1">{t("flow_transfer", "Transfer")}</span>
        <ArrowRight className="h-3.5 w-3.5 text-slate-400 rtl:rotate-180" aria-hidden="true" />
        <span className="rounded-md bg-slate-100 px-2 py-1">{t("flow_warehouse", "Warehouse Account")}</span>
        <p className="w-full text-[11.5px] font-medium text-slate-500">{t("flow_note", "Goods enter the Warehouse Account only when they are transferred. Until then they are counted here.")}</p>
      </div>

      <DemoCards>
        <DemoCard title={t("purchased", "Purchased")} sub={t("purchased_sub", "Booking & import")} icon={<ShoppingCart />} color={DEMO_CARD_COLORS[0]} testId="pst-card-purchased">
          <DemoBigFigure value={qtyText(tot.purchased)} />
          <DemoRows rows={[
            [t("purchase_booking", "Purchase Booking"), qtyText(tot.purchased)],
            [t("not_loaded", "Not loaded"), qtyText(tot.notLoaded)],
            [t("in_transit", "In transit"), qtyText(tot.inTransit)],
            [t("at_port", "At port"), qtyText(tot.atPort)],
            [t("sent_wh", "Sent to warehouse"), qtyText(tot.toWh)],
            [t("balance_port", "Balance at port"), qtyText(tot.balance)],
          ]} />
        </DemoCard>
        <DemoCard title={t("sold_port", "Sold from port")} sub={`${fmt(tot.bills)} ${t("sales_bills", "sales bills")}`} icon={<Boxes />} color={DEMO_CARD_COLORS[3]} testId="pst-card-sold">
          <DemoBigFigure value={qtyText(tot.sold)} />
          <DemoRows rows={[
            [saleLabel.sales_booking, qtyText(tot.saleKind.sales_booking)],
            [saleLabel.export, qtyText(tot.saleKind.export)],
            [saleLabel.direct_sale, qtyText(tot.saleKind.direct_sale)],
          ]} />
        </DemoCard>
        <DemoCard title={`${t("balance_port", "Balance at port")} · ${tot.byCountry ? t("country_wise", "Country-wise") : t("branch_wise", "Branch-wise")}`}
          sub={roleChip ?? undefined} icon={<Warehouse />} color={DEMO_CARD_COLORS[1]} testId="pst-card-balance">
          <DemoBigFigure value={qtyText(tot.balance)} />
          <DemoRows rows={[...tot.groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([g, q]) => [g, qtyText(q)] as [string, string])} />
        </DemoCard>
      </DemoCards>

      <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-100/80 p-1.5" role="group">
        <button type="button" className={chip(status === "")} aria-pressed={status === ""} onClick={() => setStatus("")}>
          {t("all", "All")} <i className="not-italic opacity-70">{scoped.length}</i>
        </button>
        {STATUS_ORDER.map((st) => (
          <button key={st} type="button" className={chip(status === st)} aria-pressed={status === st} onClick={() => setStatus(st)}>
            {statusLabel[st]} <i className="not-italic opacity-70">{counts[st]}</i>
          </button>
        ))}
      </div>

      <DemoTablePanel>
        <DemoListBar title={t("table_title", "Lot-wise port stock")} count={shown.length} countLabel={t("records", "records")}>
          <span className="text-[11px] font-semibold text-indigo-100">{t("read_only", "Read-only view of the Stock Journal")}</span>
        </DemoListBar>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[1080px] border-collapse text-xs">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <th className={th}>#</th>
                <th className={th}>{t("col_quality", "Quality")}<small className={sub}>{t("col_quality_sub", "Goods · origin · packing")}</small></th>
                <th className={th}>{t("col_lot", "Lot")}<small className={sub}>{t("col_lot_sub", "Purchase bill · type")}</small></th>
                <th className={th}>{t("col_port", "Port")}<small className={sub}>{t("col_port_sub", "Container")}</small></th>
                <th className={th}>{t("purchased", "Purchased")}<small className={sub}>{t("col_purchased_sub", "Quantity")}</small></th>
                <th className={th}>{t("sold_port", "Sold from port")}<small className={sub}>{t("col_sold_sub", "Sales bill · customer · quantity")}</small></th>
                <th className={th}>{t("col_wh", "To warehouse")}<small className={sub}>{t("col_wh_sub", "Transferred")}</small></th>
                <th className={th}>{t("balance_port", "Balance at port")}</th>
                <th className={th}>{t("col_status", "Status")}</th>
                <th className={th}><span className="sr-only">{t("open_journal", "Open in Stock Journal")}</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={10} className="px-3 py-10 text-center text-slate-500">{t("loading", "Loading…")}</td></tr>
              ) : failed ? (
                <tr><td colSpan={10} className="px-3 py-10 text-center">
                  <span className="me-2 text-rose-700">{t("error", "Port stock could not be loaded.")}</span>
                  <button type="button" onClick={() => setReload((n) => n + 1)} className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 font-bold text-slate-700 hover:bg-slate-50">
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />{t("retry", "Retry")}
                  </button>
                </td></tr>
              ) : shown.length === 0 ? (
                <tr><td colSpan={10} className="px-3 py-10 text-center text-slate-500">{t("empty", "No booking or import goods at the port.")}</td></tr>
              ) : shown.map((l, i) => (
                <tr key={l.key} className="align-top hover:bg-slate-50/70">
                  <td className="px-3 py-2.5 font-mono text-slate-500">{i + 1}</td>
                  <td className="px-3 py-2.5"><b className="font-extrabold text-slate-900">{l.goods}</b>{l.goodsSub && <small className={sub}>{l.goodsSub}</small>}</td>
                  <td className="px-3 py-2.5">
                    <b className="font-mono font-extrabold text-slate-900" dir="ltr">{l.bill}</b>
                    <small className={sub}>{[l.billSub, t("purchase_booking", "Purchase Booking")].filter(Boolean).join(" · ")}</small>
                    {l.supplier && <small className={sub}>{l.supplier}</small>}
                  </td>
                  <td className="px-3 py-2.5"><b className="font-bold text-slate-900">{l.port || "—"}</b>{l.container && <small className={`${sub} font-mono`} dir="ltr">{l.container}</small>}</td>
                  <td className="px-3 py-2.5 font-mono font-extrabold text-slate-900" dir="ltr">{fmt(l.purchased)} <small className="font-sans text-[10px] text-slate-500">{unitLabel(l.unit)}</small></td>
                  <td className="px-3 py-2.5">
                    {l.sales.length ? l.sales.map((x, j) => (
                      <span key={j} className="block leading-5">
                        <b className="font-mono font-extrabold text-blue-700" dir="ltr">{x.ref}</b> {x.customer} · <em className="font-mono not-italic font-extrabold text-rose-700">{fmt(x.qty)}</em>{" "}
                        <small className="text-[10px] text-slate-400">{saleLabel[x.kind]}{x.date ? ` · ${x.date}` : ""}</small>
                      </span>
                    )) : <span className="text-slate-400">{t("not_sold", "Not sold yet")}</span>}
                  </td>
                  <td className="px-3 py-2.5">
                    {l.toWarehouse > EPS
                      ? <><b className="font-mono font-extrabold text-slate-900" dir="ltr">{fmt(l.toWarehouse)}</b>{l.warehouses.length > 0 && <small className={sub}>{l.warehouses.join(" · ")}</small>}</>
                      : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-3 py-2.5 font-mono font-extrabold text-violet-700" dir="ltr">{fmt(l.balance)}</td>
                  <td className="px-3 py-2.5">
                    <span className="inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-extrabold"
                      style={{ color: STATUS_COLOR[l.status], background: `color-mix(in srgb, ${STATUS_COLOR[l.status]} 12%, #fff)` }}>{statusLabel[l.status]}</span>
                  </td>
                  <td className="px-3 py-2.5">
                    <Link href="/dashboard/purchase/stock/booking" title={t("open_journal", "Open in Stock Journal")} aria-label={t("open_journal", "Open in Stock Journal")}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100">⋮</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DemoTablePanel>
    </div>
  );
}
