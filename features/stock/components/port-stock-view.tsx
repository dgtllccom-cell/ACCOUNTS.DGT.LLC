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
import { RecordWindow } from "@/components/design/record-view";
import { buildBillDetail } from "@/lib/stock-journal/bill-detail";
import { PORT_COLOUR, portBillView, type PortPlace } from "@/lib/stock-journal/record-views";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { localizeGoods } from "@/lib/i18n/transliteration";
import { translateValue } from "@/lib/i18n/table-values";
import type { StockJournalRow } from "@/lib/services/stock-journal-service";

type Status = "not_loaded" | "in_transit" | "at_port" | "partly_sold" | "sold_out";
type UnitQty = Record<string, number>;
type Sale = { ref: string; customer: string; qty: number; unit: string; kind: "sales_booking" | "export" | "direct_sale"; date: string | null };
type Lot = {
  key: string;
  sourceId: string;
  lineKey: string;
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
const TONE: Record<Status, string> = { not_loaded: "", in_transit: "b", at_port: "y", partly_sold: "y", sold_out: "g" };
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
        key, sourceId: r.sourceId, lineKey: r.lineKey,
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
  const t = (k: string, fb: string) => s.t(k, fb), w = (k: string, fb: string) => s.tGlobal(`rv.${k}`, fb);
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
  const [place, setPlace] = useState<PortPlace | "">("");
  const [open, setOpen] = useState("");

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
  const at = (l: Lot): Record<PortPlace, number> => ({ not_loaded: l.notLoaded, in_transit: l.inTransit, at_port: l.atPort, sold: l.sold });
  const inPlace = (k: PortPlace) => scoped.filter((l) => at(l)[k] > EPS);
  const sum = (list: Lot[], of: (l: Lot) => number) => { const total: UnitQty = {}; for (const l of list) add(total, l.unit, of(l)); return qtyText(total); };
  const shown = place ? inPlace(place) : scoped;
  // the balance of each country (Super Admin) or branch, as before
  const groups = useMemo(() => {
    const byCountry = role === "super_admin" || new Set(scoped.map((l) => l.countryName)).size > 1, map = new Map<string, UnitQty>();
    for (const l of scoped) { const g = (byCountry ? l.countryName : l.branchName) || "—"; const q = map.get(g) ?? {}; add(q, l.unit, l.balance); map.set(g, q); }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [scoped, role]);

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
  const PLACES: Array<[PortPlace, string, string]> = [
    ["not_loaded", w("not_loaded", "Not loaded"), w("way_not_loaded", "Bought, still with the supplier")],
    ["in_transit", w("on_the_way", "On the way"), w("way_transit", "Loaded, coming to us")],
    ["at_port", w("at_port", "At port"), w("way_port", "Reached the port, not in our warehouse yet")],
    ["sold", w("sold_port", "Sold from port"), w("way_sold", "Sold straight from the port")],
  ];
  const roleChip = role ? translateValue(s.lang, role.replace(/_/g, " ").toUpperCase()) : null;
  const where = (l: Lot) => (l.atPort > EPS ? l.port || w("at_port", "At port") : l.inTransit > EPS ? `${w("on_the_way", "On the way")}${l.port ? `, ${l.port}` : ""}` : l.notLoaded > EPS ? w("with_supplier", "With the supplier") : l.toWarehouse > EPS ? l.warehouses.join(", ") || w("in_warehouse", "In our warehouse") : w("sold", "Sold"));

  const lot = open ? lots.find((l) => l.key === open) : undefined;
  const lotRows = lot ? rows.filter((r) => r.sourceId === lot.sourceId && r.lineKey === lot.lineKey) : [];
  const first = lotRows[0], detail = lot ? buildBillDetail(lotRows, lot.sourceId) : null;
  const unitOf = (u: string) => (u ? translateValue(s.lang, u) : "");

  return (
    <div dir={s.dir} className="rv pg p-2 sm:p-3" data-testid="port-stock">
      <div className="pbar">
        <button type="button" className="fk" onClick={() => window.history.back()}>{t("back", "Back")}</button>
        <h1>{w("port_title", "Goods not in our warehouse yet")}</h1><span className="tg">{t("title", "Port Stock")}</span>{roleChip && <span className="tg">{roleChip}</span>}<span style={{ flex: 1 }} />
        <select aria-label={t("all_qualities", "All qualities")} value={quality} onChange={(e) => setQuality(e.target.value)}><option value="">{t("all_qualities", "All qualities")}</option>{qualities.map((q) => <option key={q} value={q}>{q}</option>)}</select>
        <select aria-label={t("all_ports", "All ports")} value={port} onChange={(e) => setPort(e.target.value)}><option value="">{t("all_ports", "All ports")}</option>{ports.map((p) => <option key={p} value={p}>{p}</option>)}</select>
        <input aria-label={t("search", "Search lot, bill, container…")} placeholder={t("search", "Search lot, bill, container…")} value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="way">
        {PLACES.map(([k, label, say], i) => (
          <button key={k} type="button" className="bx" data-testid={`pst-place-${k}`} aria-pressed={place === k} onClick={() => setPlace(place === k ? "" : k)}>
            <i style={{ background: PORT_COLOUR[k] }} /><b>{i + 1}. {label}</b><em><bdi>{sum(inPlace(k), (l) => at(l)[k])}</bdi> <small>{inPlace(k).length} {w("bills_n", "bills")}</small></em><span>{say}</span>
          </button>
        ))}
      </div>
      <div className="bx" style={{ overflow: "hidden" }}>
        <div className="sc" style={{ border: 0, padding: "12px 18px", display: "flex", flexWrap: "wrap", gap: "4px 26px", alignItems: "baseline" }}>
          <h2 style={{ margin: 0 }}>{place ? PLACES.find(([k]) => k === place)![1] : w("all_bills", "All bills")} ({shown.length})</h2>
          <span>{w("bought", "Bought")} <b><bdi>{sum(shown, (l) => l.purchased)}</bdi></b></span><span>{w("sold", "Sold")} <b><bdi>{sum(shown, (l) => l.sold)}</bdi></b></span><span>{t("sent_wh", "Sent to warehouse")} <b><bdi>{sum(shown, (l) => l.toWarehouse)}</bdi></b></span><span>{w("left_to_sell", "Left to sell")} <b><bdi>{sum(shown, (l) => l.balance)}</bdi></b></span>
          {groups.length > 1 && groups.map(([g, q]) => <span key={g}><bdi>{g}</bdi> <b><bdi>{qtyText(q)}</bdi></b></span>)}
          {place && <button type="button" className="lnk" onClick={() => setPlace("")}>{w("show_all", "Show all")}</button>}
        </div>
        <div className="pt"><table data-no-cards>
          <thead><tr><th>#</th><th>{w("bill", "Bill")}</th><th>{w("goods", "Goods")}</th><th>{w("where_it_is", "Where it is")}</th><th className="r">{w("bought", "Bought")}</th><th className="r">{w("sold", "Sold")}</th><th className="r">{w("in_warehouse", "In our warehouse")}</th><th className="r">{w("left", "Left")}</th><th>{w("status", "Status")}</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={9}>{t("loading", "Loading…")}</td></tr>
              : failed ? <tr><td colSpan={9}><span className="me-2 text-rose-700">{t("error", "Port stock could not be loaded.")}</span><button type="button" className="lnk" onClick={() => setReload((x) => x + 1)}>{t("retry", "Retry")}</button></td></tr>
              : shown.length === 0 ? <tr><td colSpan={9}>{t("empty", "No booking or import goods at the port.")}</td></tr>
              : shown.map((l, i) => (
                <tr key={l.key} tabIndex={0} onClick={() => setOpen(l.key)} onKeyDown={(e) => { if (e.key === "Enter") setOpen(l.key); }}>
                  <td>{i + 1}</td>
                  <td><b style={{ color: "#1d4ed8" }}><bdi dir="ltr">{l.bill}</bdi></b>{l.billSub && <small><bdi dir="ltr">{l.billSub}</bdi></small>}<small><bdi>{l.supplier}</bdi></small></td>
                  <td><b><bdi>{l.goods}</bdi></b><small><bdi>{l.goodsSub}</bdi></small></td>
                  <td><b><bdi>{where(l)}</bdi></b>{l.container && <small><bdi dir="ltr">{l.container}</bdi></small>}</td>
                  <td className="r"><b><bdi dir="ltr">{fmt(l.purchased)}</bdi></b><small>{unitLabel(l.unit)}</small></td>
                  <td className="r">{l.sold > EPS ? <bdi dir="ltr">{fmt(l.sold)}</bdi> : "—"}</td>
                  <td className="r">{l.toWarehouse > EPS ? <bdi dir="ltr">{fmt(l.toWarehouse)}</bdi> : "—"}</td>
                  <td className="r"><b><bdi dir="ltr">{fmt(l.balance)}</bdi></b></td>
                  <td><span className={`tg ${TONE[l.status]}`}>{statusLabel[l.status]}</span></td>
                </tr>
              ))}
          </tbody>
        </table></div>
      </div>
      {lot && detail && first && <RecordWindow key={lot.key} lang={s.lang} testId="port-bill" formKey="record|port-bill" onClose={() => setOpen("")} scope={{ countryId: first.countryId, countryBranchId: first.countryBranchId, cityBranchId: first.cityBranchId }}
        view={portBillView(w, { ...lot, sales: lot.sales.map((x) => ({ ...x, kind: saleLabel[x.kind] })) }, detail, { ownName: first.purchaseAccountName, ownNo: first.purchaseAccountNo, sellerName: first.salesAccountName || first.supplierName, sellerNo: first.salesAccountNo }, unitOf, { text: statusLabel[lot.status], ok: lot.status === "sold_out" })} />}
    </div>
  );
}
