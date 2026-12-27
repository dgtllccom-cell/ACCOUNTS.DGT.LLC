"use client";

/**
 * Parts of the warehouse window as a ledger (owner 27-Dec-2026):
 *  - WarehouseAccountSearch: account search at the top of the window to jump to any warehouse in the user's scope;
 *  - WarehouseBillsPanel: the small 📎 icon's panel — the warehouse's bills (Bill 1, Bill 2 …), each opens full-size (A4);
 *  - WarehouseMovementFullDetail: the wide, centred A4-style detail of a goods-out (customer, lot, FIFO receipt, lot history).
 * Every visible label comes from lib/i18n/ui.ts (namespace war.*), in all five languages.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, ExternalLink, FileText, Loader2, Paperclip, Printer, Search, X } from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { localizeGoods } from "@/lib/i18n/transliteration";
import { printStore } from "@/lib/store/print-store";
import { t as tUi } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { warehouseMovementDates, warehouseMovementDirection } from "@/lib/stock/warehouse-account-display";
import { dmy } from "@/lib/reports/warehouse-bill-print";
import { renderWarehouseLotQtyHtml, renderWarehouseMovementDetailHtml } from "@/lib/reports/warehouse-movement-detail-print";
import {
  buildWarehouseLedger,
  formatUnitQty,
  linkWarehouseOutsToReceiptsFifo,
  numberWarehouseBills,
  shortDay,
  type FifoReceiptLink,
  type WarehouseLedgerMovement,
} from "@/lib/stock/warehouse-ledger";
import { openSavedWarehouseBill } from "@/features/roznamcha/components/warehouse-bill-open";
import type { WarehouseDetailApiPayload } from "./warehouse-register-modals";

type Movement = WarehouseDetailApiPayload["movements"][number];

export const fmtQ = (n: number) => (Number.isFinite(n) ? n : 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
const fmt2 = (n: number) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type LedgerMove = WarehouseLedgerMovement & { row: Movement };

/** API movement → ledger movement (lot = lot no., else the billing lot ref). */
export function toLedgerMovement(m: Movement): LedgerMove {
  return {
    id: m.id, date: String(m.movement_date || ""), direction: warehouseMovementDirection(m), quantity: Number(m.quantity) || 0, unit: m.unit,
    lotRef: String(m.lot_no || m.billing_lot_ref || "").trim(), goodsName: m.goods_name, detail: m.variation_name,
    document: m.purchase_bill_no || m.reference_no || "", containerOrTruck: m.container_or_truck || m.reference_no || "", row: m,
  };
}

/* ------------------------------------------------------------------ account search */

export type WarehouseChoice = { id: string; name: string; sub?: string; lotCount?: number };

export function WarehouseAccountSearch({ choices, currentId, onPick, lang }: {
  choices: WarehouseChoice[]; currentId: string; onPick: (id: string) => void; lang?: string;
}) {
  const s = useErpScreen("war", lang);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const listId = "wh-account-search-list";
  const hits = useMemo(() => {
    const k = q.trim().toLowerCase();
    return choices.filter((c) => !k || `${c.name} ${c.sub ?? ""}`.toLowerCase().includes(k)).slice(0, 60);
  }, [choices, q]);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => { if (box.current && e.target instanceof Node && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [open]);
  const pick = (c: WarehouseChoice | undefined) => {
    if (!c) return;
    setOpen(false); setQ("");
    if (c.id !== currentId) onPick(c.id);
  };
  return (
    <div ref={box} className="relative min-w-[12rem] flex-1 sm:max-w-xs">
      <label className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950">
        <Search className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden />
        <span className="sr-only">{s.t("wl_search_account", "Search warehouse account…")}</span>
        <input
          data-testid="wh-switch"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          value={q}
          placeholder={s.t("wl_search_account", "Search warehouse account…")}
          onFocus={() => setOpen(true)}
          onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(hits.length - 1, a + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
            else if (e.key === "Enter") { e.preventDefault(); pick(hits[active]); }
            else if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); }
          }}
          className="min-w-0 flex-1 bg-transparent font-semibold text-slate-900 outline-none dark:text-slate-100"
        />
      </label>
      {open && (
        <ul id={listId} role="listbox" className="absolute start-0 top-full z-[75] mt-1 max-h-72 w-full min-w-[16rem] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 text-xs shadow-xl dark:border-slate-700 dark:bg-slate-900">
          {hits.length === 0 ? <li className="px-3 py-2 text-slate-500">{s.t("wl_no_match", "No warehouse found")}</li> : null}
          {hits.map((c, i) => (
            <li key={c.id} role="option" aria-selected={c.id === currentId}
              onPointerDown={(e) => { e.preventDefault(); pick(c); }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 ${i === active ? "bg-teal-50 dark:bg-slate-800" : ""} ${c.id === currentId ? "font-black text-teal-800 dark:text-teal-300" : "font-semibold"}`}>
              <span className="block">{c.name}</span>
              {c.sub ? <span className="block text-[10.5px] font-medium text-slate-500" dir="ltr">{c.sub}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ bills icon + panel */

export type WindowBill = {
  id: string; billNo: string; billDate?: string; dateFrom: string; dateTo: string; currency: string; totalAmount: number; paid: number; due: number;
  status: "paid" | "part" | "due"; roznamchaEntryId: string | null; entryNo: string | null; lotRefs: string[]; lotAmounts?: Record<string, number>;
  serials?: { global: string | null; country: string | null; branch: string | null; entry: string | null };
  madeOn?: string | null; madeBy?: string | null; transferredOn?: string | null; transferredBy?: string | null;
};

/**
 * The 4 small "packets" of one warehouse bill in a goods-ledger row (owner 27-Dec-2026):
 * [bill serial + bill date (hover = all 4 serials)] [made by user] [bill total + currency] [transferred to Roznamcha: date · user · entry no.]
 */
export function WarehouseBillPackets({ bill, lang, onOpen }: { bill: WindowBill & { seq: number }; lang?: string; onOpen: () => void }) {
  const s = useErpScreen("war", lang);
  const serial = bill.serials?.global || bill.billNo;
  const title = [
    `${s.t("ser_global", "Global")}: ${bill.serials?.global || "—"}`, `${s.t("ser_country", "Country")}: ${bill.serials?.country || "—"}`,
    `${s.t("ser_branch", "Branch")}: ${bill.serials?.branch || "—"}`, `${s.t("ser_bill", "Bill code")}: ${bill.billNo}`,
  ].join("\n");
  const box = "min-w-0 border border-violet-200 bg-white px-1 py-0.5 text-[10px] leading-tight dark:border-violet-900 dark:bg-slate-900";
  return (
    <button type="button" data-testid="wh-bill-packets" onClick={onOpen} className="grid w-full grid-cols-4 text-start">
      <span className={box} title={title}>
        <b className="block font-black text-violet-700">{s.t("wl_bill_seq", "Bill")} <bdi dir="ltr">{bill.seq}</bdi> · <bdi dir="ltr" className="font-mono">{serial}</bdi></b>
        <bdi dir="ltr" className="block text-slate-500">{shortDay(bill.billDate || bill.dateTo)}</bdi>
      </span>
      <span className={box}>
        <span className="block font-bold text-slate-500">{s.t("wl_made_by", "Made by")}</span>
        <span className="block font-bold">{bill.madeBy || "—"}</span>
      </span>
      <span className={box}>
        <span className="block font-bold text-slate-500">{s.t("wl_amount", "Amount")}</span>
        <bdi dir="ltr" className="block font-mono font-black">{bill.currency} {fmt2(bill.totalAmount)}</bdi>
      </span>
      <span className={`${box} ${bill.roznamchaEntryId ? "bg-emerald-50 dark:bg-emerald-950/30" : ""}`}>
        {bill.roznamchaEntryId ? (
          <>
            <span className="block font-bold text-emerald-700">{s.t("wl_transferred", "Transferred to ledger")}</span>
            <bdi dir="ltr" className="block">{shortDay(bill.transferredOn)} · {bill.transferredBy || "—"}</bdi>
            <bdi dir="ltr" className="block font-mono font-bold">{bill.entryNo || "—"}</bdi>
          </>
        ) : <span className="block text-slate-500">{s.t("wl_not_transferred", "Not transferred yet")}</span>}
      </span>
    </button>
  );
}

export function WarehouseBillsIcon({ count, onClick, lang }: { count: number; onClick: () => void; lang?: string }) {
  const s = useErpScreen("war", lang);
  return (
    <button type="button" data-testid="wh-bills-icon" onClick={(e) => { e.stopPropagation(); onClick(); }}
      aria-label={`${s.t("wl_bills", "Warehouse bills")}: ${count}`} title={s.t("wl_bills", "Warehouse bills")}
      className="inline-flex h-7 items-center gap-0.5 rounded-md bg-white/15 px-1.5 text-[11px] font-black text-white ring-1 ring-white/40 hover:bg-white/25">
      <Paperclip className="h-3.5 w-3.5" aria-hidden /><span dir="ltr">{count}</span>
    </button>
  );
}

export function WarehouseBillsPanel({ warehouseId, warehouseName, bills, lotRef, dateFrom, dateTo, lang, dir, onClose }: {
  warehouseId: string; warehouseName: string; bills: WindowBill[]; lotRef?: string; dateFrom?: string; dateTo?: string;
  lang: string; dir: "ltr" | "rtl"; onClose: () => void;
}) {
  const s = useErpScreen("war", lang);
  const [opening, setOpening] = useState<string | null>(null);
  const numbered = useMemo(() => numberWarehouseBills(bills), [bills]);
  const shown = lotRef ? numbered.filter((b) => b.lotRefs.includes(lotRef)) : numbered;
  const th = "border border-slate-300 bg-slate-100 px-2 py-1.5 text-start text-[11px] font-extrabold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200";
  const td = "border border-slate-300 px-2 py-1.5 align-top text-xs dark:border-slate-700";
  const makeHref = `/dashboard/roznamcha/warehouse-expenses-bill?warehouseId=${encodeURIComponent(warehouseId)}${dateFrom ? `&dateFrom=${encodeURIComponent(dateFrom)}` : ""}${dateTo ? `&dateTo=${encodeURIComponent(dateTo)}` : ""}`;
  const open = async (b: WindowBill) => {
    setOpening(b.id);
    try { await openSavedWarehouseBill({ warehouseId, billId: b.id, paid: b.paid, lang: s.lang }); } finally { setOpening(null); }
  };
  return (
    <div dir={dir} className="fixed inset-0 z-[72] flex items-center justify-center bg-slate-950/55 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={s.t("wl_bills", "Warehouse bills")} data-testid="wh-bills-panel"
        onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
        className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[88vh] sm:max-w-5xl sm:rounded-2xl dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/70">
          <Paperclip className="h-4 w-4 text-violet-700" aria-hidden />
          <h3 className="m-0 text-sm font-black">{s.t("wl_bills", "Warehouse bills")} · {warehouseName}{lotRef ? <> · <bdi dir="ltr" className="font-mono">{lotRef}</bdi></> : null}</h3>
          <span className="text-[11px] font-semibold text-slate-500">{s.t("wl_bills_hint", "Made and paid in Daily Cash Roznamcha → Warehouse Expenses Bill")}</span>
          <span className="ms-auto flex items-center gap-2">
            <Link href={makeHref} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-black text-white hover:bg-emerald-800">
              <FileText className="h-3.5 w-3.5" aria-hidden />{s.t("wl_make_bill", "Make bill")}
            </Link>
            <button type="button" onClick={onClose} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
              <X className="h-3.5 w-3.5" aria-hidden />{s.t("btn_close", "Close")}
            </button>
          </span>
        </div>
        <div className="flex-1 overflow-auto p-3">
          <table className="w-full border-collapse">
            <thead><tr>
              <th className={th}>#</th><th className={th}>{s.t("wl_bill_no", "Bill no.")}</th><th className={th}>{s.t("wl_bill_period", "Period")}</th>
              <th className={th}>{s.t("wl_lots", "Lots")}</th><th className={`${th} text-end`}>{s.t("wl_amount", "Amount")}</th>
              <th className={`${th} text-end`}>{s.t("wl_paid", "Paid")}</th><th className={`${th} text-end`}>{s.t("wl_due", "Due")}</th>
              <th className={th}>{s.t("wl_status", "Status")}</th><th className={th}>{s.t("wl_ledger", "Ledger")}</th><th className={th}><span className="sr-only">{s.t("col_actions", "Actions")}</span></th>
            </tr></thead>
            <tbody>
              {shown.length === 0 ? <tr><td colSpan={10} className={`${td} p-4 text-center text-slate-500`}>{s.t("wl_no_bills", "No warehouse bills yet.")}</td></tr> : null}
              {shown.map((b) => (
                <tr key={b.id}>
                  <td className={`${td} whitespace-nowrap font-black`}>{s.t("wl_bill_seq", "Bill")} <bdi dir="ltr">{b.seq}</bdi></td>
                  <td className={`${td} whitespace-nowrap font-mono font-bold text-violet-700`}><bdi dir="ltr">{b.billNo}</bdi></td>
                  <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{dmy(b.dateFrom)} – {dmy(b.dateTo)}</bdi></td>
                  <td className={`${td} font-mono`}><bdi dir="ltr">{b.lotRefs.join(", ") || "—"}</bdi></td>
                  <td className={`${td} whitespace-nowrap text-end font-bold tabular-nums`}><bdi dir="ltr">{b.currency} {fmt2(b.totalAmount)}</bdi></td>
                  <td className={`${td} text-end tabular-nums`}><bdi dir="ltr">{fmt2(b.paid)}</bdi></td>
                  <td className={`${td} text-end font-bold tabular-nums ${b.due > 0 ? "text-rose-700" : ""}`}><bdi dir="ltr">{fmt2(b.due)}</bdi></td>
                  <td className={td}>
                    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-extrabold ${b.status === "paid" ? "bg-emerald-100 text-emerald-700" : b.status === "part" ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-700"}`}>
                      {b.status === "paid" ? s.t("wl_st_paid", "Paid") : b.status === "part" ? s.t("wl_st_part", "Part paid") : s.t("wl_st_due", "Due")}
                    </span>
                  </td>
                  <td className={`${td} whitespace-nowrap`}>
                    {b.roznamchaEntryId
                      ? <span className="inline-flex items-center gap-1 font-bold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden />{s.t("wl_transferred", "Transferred to ledger")} <bdi dir="ltr" className="font-mono">{b.entryNo || "—"}</bdi></span>
                      : <span className="text-slate-500">{s.t("wl_not_transferred", "Not transferred yet")}</span>}
                  </td>
                  <td className={`${td} whitespace-nowrap`}>
                    <button type="button" onClick={() => void open(b)} disabled={opening === b.id}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 text-xs font-extrabold text-indigo-900 disabled:opacity-50 dark:bg-slate-800 dark:text-indigo-200">
                      {opening === b.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <ExternalLink className="h-3.5 w-3.5" aria-hidden />}{s.t("wl_open_bill", "Open bill")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/** Bills of one warehouse for the 📎 icon (read-only; empty for logins without financial access). */
export function useWarehouseBills(warehouseId: string, reload = 0) {
  const [bills, setBills] = useState<WindowBill[]>([]);
  useEffect(() => {
    if (!warehouseId) return;
    let alive = true;
    apiGet<{ bills: WindowBill[] }>(`/api/erp/stock/warehouse-bill?warehouseId=${encodeURIComponent(warehouseId)}&view=bills`)
      .then((r) => { if (alive) setBills(r.bills ?? []); })
      .catch(() => { if (alive) setBills([]); });
    return () => { alive = false; };
  }, [warehouseId, reload]);
  return bills;
}

/** Warehouses in the user's scope (same scope as the register), with goods first — for the account search. */
export function useWarehouseChoices(extra?: WarehouseChoice[]) {
  const [list, setList] = useState<WarehouseChoice[]>([]);
  useEffect(() => {
    let alive = true;
    apiGet<{ warehouses: Array<{ id: string; name: string; accountNo: string; branch: string; lotCount?: number }> }>("/api/erp/stock/warehouse-bill")
      .then((r) => { if (alive) setList((r.warehouses ?? []).map((w) => ({ id: w.id, name: w.name, sub: [w.accountNo, w.branch].filter(Boolean).join(" · "), lotCount: w.lotCount }))); })
      .catch(() => { if (alive) setList([]); });
    return () => { alive = false; };
  }, []);
  return useMemo(() => {
    const seen = new Set<string>();
    return [...list, ...(extra ?? [])].filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
  }, [list, extra]);
}

/* ------------------------------------------------------------------ goods-out full detail (A4 style) */

export function WarehouseMovementFullDetail({ detail, row, serverLinks, dir, lang, onSelectReceipt, onClose, autoPrint }: {
  detail: WarehouseDetailApiPayload;
  row: Movement | undefined;
  serverLinks?: Array<{ receiptId: string; date: string; containerOrTruck: string; entryRef: string; cameIn: number; takenQty: number; leftOfReceipt: number }>;
  dir: "ltr" | "rtl";
  lang?: string;
  onSelectReceipt: (id: string) => void;
  onClose: () => void;
  autoPrint?: boolean;
}) {
  const s = useErpScreen("war", lang);
  const w = detail.warehouse;
  const moves = useMemo(() => detail.movements.map(toLedgerMovement).reverse(), [detail.movements]);
  const me = row ? toLedgerMovement(row) : null;
  const fifo: FifoReceiptLink[] = useMemo(() => {
    if (serverLinks?.length) return serverLinks.map((l) => ({ ...l }));
    if (!me) return [];
    return linkWarehouseOutsToReceiptsFifo(moves)[me.id] ?? [];
  }, [serverLinks, moves, me]);
  const lotHistory = useMemo(() => {
    if (!me?.lotRef) return me ? buildWarehouseLedger(moves.filter((m) => m.id === me.id)).rows : [];
    return buildWarehouseLedger(moves.filter((m) => m.lotRef === me.lotRef)).rows;
  }, [moves, me]);
  const isOut = me?.direction === "out";
  const dates = row ? warehouseMovementDates(row) : { dateIn: null, dateOut: null };
  const kg = (n: number | null | undefined) => (n == null ? "—" : `${fmt2(Number(n))} kg`);
  const movementLabel = isOut ? s.t("wh_loaded_out", "LOADED OUT") : me?.direction === "in" ? s.t("wh_goods_in", "GOODS IN") : String(row?.movement_type ?? "—");
  const fields: Array<[string, string]> = [
    [s.t("wl_movement", "Movement"), movementLabel],
    [s.t("col_date", "Date · time"), String(row?.movement_date ?? "").slice(0, 16).replace("T", " ") || "—"],
    [s.t("wh_document", "Document"), me?.document || "—"],
    [s.t("col_lot_no", "Lot no."), me?.lotRef || "—"],
    [s.t("col_goods_name", "Goods name"), localizeGoods(row?.goods_name, s.lang) || "—"],
    [s.t("wh_brand_size", "Brand / size"), row?.variation_name || "—"],
    [s.t("wl_qty", "Quantity"), `${fmtQ(Number(row?.quantity ?? 0))} ${row?.unit ?? ""}`.trim()],
    [s.t("wl_gross_net", "Gross / net weight"), `${kg(row?.gross_kg)} / ${kg(row?.net_kg)}`],
    [s.t("wh_container_truck", "Container / truck"), row?.container_or_truck || "—"],
    [s.t("wl_seal", "Seal no."), row?.seal_no || "—"],
    [isOut ? s.t("wl_customer", "Customer / party") : s.t("wh_party", "Party"), row?.party_name || "—"],
    [s.t("wl_entry_by", "Entered by"), row?.created_by_name || "—"],
    [s.t("wl_date_in", "Date in"), dates.dateIn ?? "—"],
    [s.t("wl_date_out", "Date out"), dates.dateOut ?? "—"],
    [s.t("wl_purchase_bill", "Purchase bill"), row?.purchase_bill_no || "—"],
    [s.t("wl_warehouse_account", "Warehouse account"), `${w.warehouse_name} · ${w.account_no || "—"}`],
  ];
  const print = () => {
    const html = (l: string) => renderWarehouseMovementDetailHtml({
      companyName: w.warehouse_name, warehouseName: w.warehouse_name, warehouseAccountNo: w.account_no, branchLine: [w.city_branch_name || w.main_branch_name, w.country_name].filter(Boolean).join(" · "),
      movementLabel: `${movementLabel} · ${shortDay(row?.movement_date)}`, isOut, fields, unit: String(row?.unit ?? ""),
      receipts: fifo.map((f) => ({ entryRef: f.entryRef, date: String(f.date).slice(0, 10), containerOrTruck: f.containerOrTruck, cameIn: f.cameIn, takenQty: f.takenQty, leftOfReceipt: f.leftOfReceipt })),
      history: lotHistory.map((h) => ({ date: String(h.movement.date).slice(0, 10), movement: h.movement.direction === "in" ? s.t("wh_goods_in", "GOODS IN") : h.movement.direction === "out" ? s.t("wh_loaded_out", "LOADED OUT") : h.movement.row.movement_type, document: h.movement.document || "—", inQty: h.inQty, outQty: h.outQty, balance: h.balance, unit: h.unit })),
    }, (k, fb) => tUi(l as SupportedLanguage, `war.${k}` as never, fb), l, ["ur", "ar", "fa", "ps"].includes(l) ? "rtl" : "ltr");
    printStore.openPrint(html(s.lang), `${s.t("wl_detail_title", "Goods movement detail")} · ${w.warehouse_name}`, {
      lang: s.lang, templateKey: "warehouse-movement-detail", formKey: "warehouse-movement-detail", rebuild: ({ lang: l }) => html(l),
    });
  };
  const printedOnce = useRef(false);
  useEffect(() => { if (autoPrint && !printedOnce.current) { printedOnce.current = true; print(); } });

  const cell = "border border-slate-300 px-2.5 py-2 dark:border-slate-700";
  const th = "border border-slate-300 bg-teal-50 px-2 py-1.5 text-start text-[11px] font-extrabold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200";
  const td = "border border-slate-300 px-2 py-1.5 align-top text-xs dark:border-slate-700";
  return (
    <div dir={dir} data-testid="wh-movement-detail-modal" className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={s.t("wl_detail_title", "Goods movement detail")} onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
        className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-[92vh] sm:max-w-[min(1100px,96vw)] sm:rounded-2xl sm:border sm:border-slate-200 dark:bg-slate-900 dark:sm:border-slate-700">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/70">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-slate-500">{w.warehouse_name} · {s.t("wl_detail_title", "Goods movement detail")}</div>
            <h3 className="m-0 text-base font-black text-slate-950 dark:text-white">{movementLabel} · <bdi dir="ltr" className="font-mono">{shortDay(row?.movement_date)}</bdi> · <bdi dir="ltr" className="font-mono">{me?.document || "—"}</bdi></h3>
          </div>
          <span className="ms-auto flex items-center gap-2">
            <button type="button" onClick={print} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-800 px-3 text-xs font-black text-white hover:bg-teal-900">
              <Printer className="h-3.5 w-3.5" aria-hidden />{s.t("wl_print_a4", "Print A4 / PDF")}
            </button>
            <button type="button" onClick={onClose} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
              <X className="h-3.5 w-3.5" aria-hidden />{s.t("btn_close", "Close")}
            </button>
          </span>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <dl className="grid grid-cols-1 border border-slate-300 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-700">
            {fields.map(([k, v]) => (
              <div key={k} className={cell}>
                <dt className="text-[10.5px] font-extrabold uppercase text-slate-500">{k}</dt>
                <dd className="m-0 break-words text-sm font-black text-slate-900 dark:text-white"><bdi>{v}</bdi></dd>
              </div>
            ))}
          </dl>

          {isOut ? (
            <section>
              <h4 className="mb-1.5 text-xs font-black uppercase text-teal-800 dark:text-teal-300">{s.t("wl_taken_fifo", "Taken from goods-in receipt (first in, first out)")}</h4>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead><tr>
                    <th className={th}>#</th><th className={th}>{s.t("wl_receipt", "Receipt")}</th><th className={th}>{s.t("col_date", "Date")}</th>
                    <th className={th}>{s.t("wh_container_truck", "Container / truck")}</th><th className={`${th} text-end`}>{s.t("wl_came_in", "Came in")}</th>
                    <th className={`${th} text-end`}>{s.t("wl_taken", "Taken")}</th><th className={`${th} text-end`}>{s.t("wl_left", "Left of receipt")}</th><th className={th}><span className="sr-only">{s.t("col_actions", "Actions")}</span></th>
                  </tr></thead>
                  <tbody>
                    {fifo.length === 0 ? <tr><td colSpan={8} className={`${td} p-3 text-center text-slate-500`}>{s.t("wh_no_linked_receipt", "No linked incoming receipt found on this movement.")}</td></tr> : null}
                    {fifo.map((f, i) => (
                      <tr key={`${f.receiptId}-${i}`}>
                        <td className={td}>{i + 1}</td>
                        <td className={`${td} whitespace-nowrap font-mono font-bold text-blue-700`}><bdi dir="ltr">{f.entryRef}</bdi></td>
                        <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{shortDay(f.date)}</bdi></td>
                        <td className={`${td} font-mono`}><bdi dir="ltr">{f.containerOrTruck}</bdi></td>
                        <td className={`${td} text-end tabular-nums`}><bdi dir="ltr">{fmtQ(f.cameIn)}</bdi></td>
                        <td className={`${td} text-end font-bold tabular-nums text-rose-700`}><bdi dir="ltr">{fmtQ(f.takenQty)}</bdi></td>
                        <td className={`${td} text-end font-black tabular-nums`}><bdi dir="ltr">{fmtQ(f.leftOfReceipt)}</bdi></td>
                        <td className={`${td} whitespace-nowrap`}>
                          <button type="button" onClick={() => onSelectReceipt(f.receiptId)} className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-700 px-2.5 text-xs font-black text-white hover:bg-blue-800">
                            <ArrowLeft className={`h-3.5 w-3.5 ${s.isRtl ? "rotate-180" : ""}`} aria-hidden />{s.t("wl_open_receipt", "Open receipt")}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          <section>
            <h4 className="mb-1.5 text-xs font-black uppercase text-teal-800 dark:text-teal-300">{s.t("wl_lot_history", "History of this lot in this warehouse")}</h4>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead><tr>
                  <th className={th}>{s.t("col_date", "Date")}</th><th className={th}>{s.t("wl_movement", "Movement")}</th><th className={th}>{s.t("wh_document", "Document")}</th>
                  <th className={th}>{s.t("wh_party", "Party")}</th><th className={`${th} text-end`}>{s.t("wh_in", "In")}</th><th className={`${th} text-end`}>{s.t("wh_out", "Out")}</th><th className={`${th} text-end`}>{s.t("col_balance", "Balance")}</th>
                </tr></thead>
                <tbody>
                  {lotHistory.map((h) => (
                    <tr key={h.movement.id} className={h.movement.id === me?.id ? "bg-amber-50 dark:bg-amber-950/30" : ""}>
                      <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{shortDay(h.movement.date)}</bdi></td>
                      <td className={`${td} font-bold ${h.movement.direction === "in" ? "text-emerald-700" : h.movement.direction === "out" ? "text-rose-700" : ""}`}>{h.movement.direction === "in" ? s.t("wh_goods_in", "GOODS IN") : h.movement.direction === "out" ? s.t("wh_loaded_out", "LOADED OUT") : h.movement.row.movement_type}</td>
                      <td className={`${td} whitespace-nowrap font-mono`}><bdi dir="ltr">{h.movement.document || "—"}</bdi></td>
                      <td className={td}>{h.movement.row.party_name || "—"}</td>
                      <td className={`${td} text-end font-bold tabular-nums text-emerald-700`}>{h.inQty ? <bdi dir="ltr">{fmtQ(h.inQty)}</bdi> : ""}</td>
                      <td className={`${td} text-end font-bold tabular-nums text-rose-700`}>{h.outQty ? <bdi dir="ltr">{fmtQ(h.outQty)}</bdi> : ""}</td>
                      <td className={`${td} whitespace-nowrap text-end font-black tabular-nums`}><bdi dir="ltr">{fmtQ(h.balance)} {h.unit}</bdi></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ IN / OUT quantity of a lot (A4, invoice-template style) */

/**
 * Clicking an IN quantity (or the lot) shows how the goods of that lot came into this warehouse — every goods-in entry
 * 1, 2, 3 … with entry no., date, supplier, purchase bill, transfer, container / truck, seal, quantity and gross / net — and an
 * OUT quantity shows every sale / loading out: sale entry, date, customer, invoice type, truck, quantity, weights and the
 * goods-in receipt(s) it was taken from. 3 cards on top: came in · went out · balance of the lot.
 */
export function WarehouseLotQtyPanel({ detail, dir: qtyDir, lotRef, focusId, pageDir, lang, onOpenEntry, onClose }: {
  detail: WarehouseDetailApiPayload;
  dir: "in" | "out";
  lotRef: string;
  focusId?: string;
  pageDir: "ltr" | "rtl";
  lang?: string;
  onOpenEntry: (id: string, kind: "receipt" | "loading") => void;
  onClose: () => void;
}) {
  const s = useErpScreen("war", lang);
  const w = detail.warehouse;
  const moves = useMemo(() => detail.movements.map(toLedgerMovement).reverse(), [detail.movements]);
  const ofLot = useMemo(() => (lotRef ? moves.filter((m) => m.lotRef === lotRef) : moves.filter((m) => m.id === focusId)), [moves, lotRef, focusId]);
  const ledger = useMemo(() => buildWarehouseLedger(ofLot), [ofLot]);
  const fifo = useMemo(() => linkWarehouseOutsToReceiptsFifo(ofLot), [ofLot]);
  const isOut = qtyDir === "out";
  const entries = ofLot.filter((m) => m.direction === qtyDir);
  const unit = ledger.closing[0]?.unit ?? ledger.totalIn[0]?.unit ?? String(entries[0]?.unit ?? "");
  const kg = (n: number | null | undefined) => (n == null ? "—" : `${fmt2(Number(n))} kg`);
  const goods = [localizeGoods(ofLot[0]?.row.goods_name, s.lang), ofLot[0]?.row.variation_name].filter(Boolean).join(" · ") || "—";
  const cards: Array<[string, string]> = [
    [s.t("wl_came_in", "Came in"), formatUnitQty(ledger.totalIn, fmtQ)],
    [s.t("wl_went_out", "Went out"), formatUnitQty(ledger.totalOut, fmtQ)],
    [s.t("col_balance", "Balance"), formatUnitQty(ledger.closing, fmtQ)],
  ];
  const fieldsOf = (m: LedgerMove): Array<[string, string]> => {
    const r = m.row;
    const common: Array<[string, string]> = [
      [s.t("wl_qty", "Quantity"), `${fmtQ(Number(r.quantity) || 0)} ${r.unit ?? ""}`.trim()],
      [s.t("wl_gross_net", "Gross / net weight"), `${kg(r.gross_kg)} / ${kg(r.net_kg)}`],
      [s.t("wh_container_truck", "Container / truck"), r.container_or_truck || "—"],
      [s.t("wl_seal", "Seal no."), r.seal_no || "—"],
    ];
    if (!isOut) {
      return [
        [s.t("wl_entry_no", "Entry no."), r.reference_no || m.document || "—"],
        [s.t("col_date", "Date"), String(r.movement_date ?? "").slice(0, 16).replace("T", " ") || "—"],
        [s.t("wl_from_account", "From (supplier / account)"), r.source_party || "—"],
        [s.t("wl_purchase_bill", "Purchase bill"), r.purchase_bill_no || "—"],
        ...common,
        [s.t("wl_entry_by", "Entered by"), r.created_by_name || "—"],
      ];
    }
    const taken = (fifo[m.id] ?? []).map((f) => `${f.entryRef} (${fmtQ(f.takenQty)})`).join(", ");
    return [
      [s.t("wl_sale_entry", "Sale entry"), r.reference_no || m.document || "—"],
      [s.t("col_date", "Date"), String(r.movement_date ?? "").slice(0, 16).replace("T", " ") || "—"],
      [s.t("wl_customer", "Customer / party"), r.party_name || "—"],
      [s.t("wl_invoice_type", "Invoice type"), r.invoice_type || "—"],
      ...common,
      [s.t("wl_taken_from", "Taken from receipt"), taken || "—"],
    ];
  };
  const print = () => {
    const html = (l: string) => renderWarehouseLotQtyHtml({
      companyName: w.warehouse_name, warehouseName: w.warehouse_name, warehouseAccountNo: w.account_no, lotRef: lotRef || "—", goods, isOut, cards,
      entries: entries.map((m, i) => ({ no: i + 1, fields: fieldsOf(m) })),
    }, (k, fb) => tUi(l as SupportedLanguage, `war.${k}` as never, fb), l, ["ur", "ar", "fa", "ps"].includes(l) ? "rtl" : "ltr");
    printStore.openPrint(html(s.lang), `${isOut ? s.t("wl_doc_lot_out", "GOODS OUT (SALES) — LOT") : s.t("wl_doc_lot_in", "GOODS IN — LOT")} ${lotRef}`, {
      lang: s.lang, templateKey: "warehouse-lot-entries", formKey: "warehouse-lot-entries", rebuild: ({ lang: l }) => html(l),
    });
  };
  return (
    <div dir={pageDir} className="fixed inset-0 z-[71] flex items-center justify-center bg-slate-950/60 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" data-testid="wh-lot-qty-panel" aria-label={isOut ? s.t("wl_doc_lot_out", "GOODS OUT (SALES) — LOT") : s.t("wl_doc_lot_in", "GOODS IN — LOT")}
        onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
        className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-[94vh] sm:max-w-[min(1100px,96vw)] sm:rounded-2xl dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2 border-b-4 border-teal-700 bg-slate-50 px-4 py-2.5 dark:bg-slate-800/70">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-slate-500">{w.warehouse_name} · <bdi dir="ltr">{w.account_no}</bdi> · {goods}</div>
            <h3 className="m-0 text-base font-black text-teal-800 dark:text-teal-300">{isOut ? s.t("wl_doc_lot_out", "GOODS OUT (SALES) — LOT") : s.t("wl_doc_lot_in", "GOODS IN — LOT")} <bdi dir="ltr" className="font-mono">{lotRef || "—"}</bdi></h3>
          </div>
          <span className="ms-auto flex items-center gap-2">
            <button type="button" onClick={print} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-800 px-3 text-xs font-black text-white hover:bg-teal-900"><Printer className="h-3.5 w-3.5" aria-hidden />{s.t("wl_print_a4", "Print A4 / PDF")}</button>
            <button type="button" onClick={onClose} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"><X className="h-3.5 w-3.5" aria-hidden />{s.t("btn_close", "Close")}</button>
          </span>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          <dl className="grid grid-cols-1 border border-slate-300 sm:grid-cols-3 dark:border-slate-700">
            {cards.map(([k, v], i) => (
              <div key={k} className={`border border-slate-300 px-3 py-2.5 dark:border-slate-700 ${i === 0 ? "bg-emerald-50 dark:bg-emerald-950/30" : i === 1 ? "bg-rose-50 dark:bg-rose-950/30" : "bg-blue-50 dark:bg-blue-950/30"}`}>
                <dt className="text-[11px] font-extrabold uppercase text-slate-500">{k}</dt>
                <dd className="m-0 font-mono text-lg font-black" dir="ltr">{v}</dd>
              </div>
            ))}
          </dl>
          <h4 className="m-0 text-xs font-black uppercase text-teal-800 dark:text-teal-300">{isOut ? s.t("wl_how_sold", "How the goods went out (sales / loading)") : s.t("wl_how_came", "How the goods came in")} · <bdi dir="ltr">{entries.length}</bdi> · {unit}</h4>
          {entries.length === 0 ? <p className="text-sm text-slate-500">{s.t("wh_no_movements", "No movements recorded for this warehouse in the selected period.")}</p> : null}
          {entries.map((m, i) => (
            <section key={m.id} data-testid="wh-lot-entry" className={`overflow-hidden rounded-lg border-2 ${m.id === focusId ? "border-amber-500" : "border-teal-700"}`}>
              <header className="flex flex-wrap items-center gap-2 bg-teal-50 px-3 py-1.5 dark:bg-slate-800">
                <b className="text-sm text-teal-800 dark:text-teal-300">{s.t("wl_entry", "Entry")} <bdi dir="ltr">{i + 1}</bdi></b>
                <bdi dir="ltr" className="font-mono text-xs font-bold">{m.document || "—"}</bdi>
                <button type="button" onClick={() => onOpenEntry(m.id, isOut ? "loading" : "receipt")} className="ms-auto inline-flex h-7 items-center gap-1 rounded-md border border-teal-700 px-2 text-[11px] font-black text-teal-800 dark:text-teal-300">
                  <ExternalLink className="h-3 w-3" aria-hidden />{s.t("wl_open_entry", "Open entry")}
                </button>
              </header>
              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
                {fieldsOf(m).map(([k, v]) => (
                  <div key={k} className="border border-slate-200 px-2.5 py-1.5 dark:border-slate-700">
                    <dt className="text-[10.5px] font-extrabold uppercase text-slate-500">{k}</dt>
                    <dd className="m-0 break-words text-[13px] font-black text-slate-900 dark:text-white"><bdi>{v}</bdi></dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
