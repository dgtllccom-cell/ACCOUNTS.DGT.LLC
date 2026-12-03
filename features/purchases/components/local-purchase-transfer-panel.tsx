"use client";

/**
 * Right-hand panel of the Local Purchase Transfer & Verification page.
 *   ready    → Transfer to Loading / Warehouse / Stock
 *   loaded   → locked "Transferred to Loading" + Next → Warehouse / Export / Sale
 *   complete → locked, with print, sale and approved reversal
 * All quantities come from buildTransferFlow (the server validates with the same function).
 */
import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import type { ErpScreen } from "@/lib/i18n/use-erp-screen";
import { stageForShippingMode } from "@/lib/purchases/local-purchase-destination";
import { EXPORT_PLACE_PREFIX, type FlowEvent, type TransferFlow } from "@/lib/purchases/local-purchase-transfer-flow";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
export type FlowApi = (method: string, url: string, body?: unknown, headers?: Record<string, string>) => Promise<{ ok: boolean; data: Json; error: string }>;

const EPS = 0.00005;
const r4 = (n: number) => Math.round(n * 10000) / 10000;
export const qtyFmt = (n: unknown) => Number(n ?? 0).toLocaleString("en-US", { maximumFractionDigits: 4 });
export const wtFmt = (n: unknown) => (n == null ? "—" : Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export function dateFmt(raw: unknown): string {
  if (!raw) return "—";
  const d = new Date(String(raw));
  return Number.isNaN(d.getTime()) ? String(raw) : d.toLocaleDateString("en-GB");
}
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `k${Date.now()}${Math.random().toString(36).slice(2)}`);

const input = "h-10 w-full min-w-0 rounded-lg border border-[#cfd8e8] bg-white px-3 text-[13px] text-[#1b2540] outline-none focus:border-blue-600 disabled:bg-slate-50";
const btn = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 py-2 text-[13px] font-bold disabled:opacity-50";
const btnLight = `${btn} border border-[#cfd8e8] bg-white text-[#1b2540] hover:bg-slate-50`;
const tick = { width: 16, height: 16, minWidth: 16, minHeight: 16 } as const;

export function KV({ label, children }: { label: string; children?: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(96px,40%)_8px_minmax(0,1fr)] items-start gap-x-1 py-[3px] text-[12.5px] leading-snug">
      <span className="font-semibold text-[#3a4566]">{label}</span>
      <span className="text-[#6b7690]">:</span>
      <span className="font-bold text-[#1b2540] [overflow-wrap:anywhere]">{children || "—"}</span>
    </div>
  );
}

function F({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[12px] font-semibold text-[#2a3455]">
        {label} {required ? <span className="text-red-600">*</span> : null}
      </span>
      {children}
    </label>
  );
}

function Box({ title, tone = "border-[#e3e9f3] bg-[#fafbfe]", children }: { title: string; tone?: string; children: React.ReactNode }) {
  return (
    <div className={`rounded-xl border p-3 ${tone}`}>
      <div className="mb-1.5 text-[12.5px] font-extrabold text-[#13204a]">{title}</div>
      {children}
    </div>
  );
}

function Tiles({ value, onChange, items }: { value: string; onChange: (v: string) => void; items: { id: string; title: string; sub: string; off?: boolean }[] }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }} role="radiogroup">
      {items.map((m) => (
        <button
          key={m.id}
          type="button"
          role="radio"
          aria-checked={value === m.id}
          disabled={m.off}
          data-testid={`lptv-tile-${m.id}`}
          onClick={() => onChange(m.id)}
          className={`min-h-11 rounded-lg border px-1 py-2 text-center disabled:opacity-40 ${
            value === m.id ? "border-blue-600 bg-blue-50 text-blue-700 ring-2 ring-blue-100" : "border-[#d6deec] bg-white text-[#1b2540] hover:bg-slate-50"
          }`}
        >
          <span className="block text-[12.5px] font-bold">{m.title}</span>
          <span className="block text-[10.5px] text-[#6b7690]">{m.sub}</span>
        </button>
      ))}
    </div>
  );
}

export type PanelProps = {
  s: ErpScreen;
  purchaseId: string;
  data: Json;
  flow: TransferFlow;
  last: FlowEvent | null;
  /** which form is open over the locked panel */
  next: "receive" | "load" | null;
  setNext: (v: "receive" | "load" | null) => void;
  api: FlowApi;
  eventFrom: (e: FlowEvent) => string;
  eventTo: (e: FlowEvent) => string;
  onDone: (text: string) => Promise<void>;
  onError: (text: string) => void;
  onView: () => void;
  onPrint: (e: FlowEvent) => void;
  onCancel: () => void;
  onMore: () => void;
};

export function LocalPurchaseTransferPanel(p: PanelProps) {
  const { s, data, flow } = p;
  let body: React.ReactNode;
  let title = `✓ ${s.t("panel_status", "Transfer Status")}`;
  if (data.notPosted) {
    body = <p className="text-[13px] text-amber-800">{s.t("flow_not_posted", "This bill is not posted yet. Post it first, then transfer the goods.")}</p>;
  } else if (!flow.lots.length) {
    body = <p className="text-[13px] text-red-700">{data.lotsError || s.t("flow_no_goods", "This bill has no goods quantity to transfer.")}</p>;
  } else if (p.next === "receive" && flow.onTruck > 0) {
    title = `⇄ ${s.t("panel_from_loading", "Transfer from Loading")}`;
    body = <ReceiveForm {...p} fromLoading />;
  } else if (p.next === "load" && flow.toLoad > 0) {
    title = `⇄ ${s.t("panel_to", "Transfer to")}`;
    body = <LoadForm {...p} onCancel={() => p.setNext(null)} />;
  } else if (flow.stage === "ready") {
    title = `⇄ ${s.t("panel_to", "Transfer to")}`;
    body = <StartForm {...p} />;
  } else {
    body = <Locked {...p} />;
  }
  return (
    <aside className="min-w-0 self-start overflow-hidden rounded-xl border border-[#dfe6f2] bg-white shadow-sm" data-testid="lptv-panel">
      <h2 className="border-b border-[#dfe6f2] bg-[#f6fbf8] px-4 py-3 text-[14.5px] font-extrabold text-[#13204a]">{title}</h2>
      <div className="space-y-3 p-3.5">{body}</div>
    </aside>
  );
}

// ── Step 2: Local Purchase → Loading (or straight to Warehouse / Stock when nothing is loaded) ─────────────────────

function StartForm(p: PanelProps) {
  const { s, flow, data } = p;
  const onlyLoading = flow.loaded > 0;
  const [mode, setMode] = useState<"loading" | "warehouse" | "stock">("loading");
  return (
    <>
      <Tiles
        value={mode}
        onChange={(v) => setMode(v as typeof mode)}
        items={[
          { id: "loading", title: `🚚 ${s.t("t_loading", "Loading")}`, sub: s.t("t_loading_sub", "To be loaded") },
          { id: "warehouse", title: `🏬 ${s.t("t_warehouse", "Warehouse")}`, sub: s.t("t_warehouse_sub", "Receive in"), off: onlyLoading },
          { id: "stock", title: `📦 ${s.t("t_stock", "Stock")}`, sub: s.t("t_stock_sub", "Confirm stock"), off: onlyLoading || !data.purchase.warehouseId },
        ]}
      />
      {mode === "loading" ? <LoadForm {...p} /> : <ReceiveForm key={mode} {...p} startKind={mode} />}
    </>
  );
}

function Checklist({ s, state, set }: { s: ErpScreen; state: boolean[]; set: (v: boolean[]) => void }) {
  const rows = [
    s.t("chk_posted", "Voucher status is Posted"),
    s.t("chk_payment", "Payment condition verified"),
    s.t("chk_goods", "Goods and quantity verified"),
    s.t("chk_weights", "Weights match (gross / net)"),
  ];
  return (
    <Box title={`✓ ${s.t("chk_title", "Verification Checklist")}`}>
      {rows.map((r, i) => (
        <label key={r} className="mb-1.5 flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg border border-[#e3e9f3] bg-white px-2.5 py-1.5 text-[12.5px] font-semibold last:mb-0">
          <input type="checkbox" data-testid="lptv-check" className="shrink-0" style={tick} checked={state[i]} onChange={(e) => set(state.map((v, k) => (k === i ? e.target.checked : v)))} />
          {r}
        </label>
      ))}
    </Box>
  );
}

function Posting({ s, from, to, children }: { s: ErpScreen; from: string; to: string; children?: React.ReactNode }) {
  return (
    <Box title={`📒 ${s.t("ledger_title", "Stock Ledger Posting")}`}>
      <KV label={s.t("credit_from", "Credit (From)")}>{from}</KV>
      <KV label={s.t("debit_to", "Debit (To)")}>{to}</KV>
      {children}
    </Box>
  );
}

function Actions({ s, busy, disabled, onCancel, onSubmit }: { s: ErpScreen; busy: boolean; disabled: boolean; onCancel: () => void; onSubmit: () => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className={btnLight} onClick={onCancel}>{s.t("btn_cancel", "Cancel")}</button>
      <button type="button" data-testid="lptv-confirm" className={`${btn} bg-[#1f8a52] text-white hover:bg-[#187043]`} disabled={busy || disabled} onClick={onSubmit}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "⇄"} {s.t("btn_confirm_transfer", "Confirm & Transfer")}
      </button>
    </div>
  );
}

function NoteField({ s, value, onChange }: { s: ErpScreen; value: string; onChange: (v: string) => void }) {
  return (
    <F label={s.t("f_note", "Transfer Note")} required>
      <textarea data-testid="lptv-note" rows={2} maxLength={250} className={`${input} h-auto py-2`} placeholder={s.t("f_note_ph", "Write a note…")} value={value} onChange={(e) => onChange(e.target.value)} />
    </F>
  );
}

function LoadForm({ s, data, flow, purchaseId, api, onDone, onError, onCancel, setNext }: PanelProps) {
  const branches: Json[] = data.branches ?? [];
  const [branch, setBranch] = useState<string>(branches.some((b) => b.id === data.purchase.countryBranchId) ? data.purchase.countryBranchId : "");
  const [date, setDate] = useState(today());
  const [qty, setQty] = useState(String(flow.toLoad));
  const netPer = flow.purchased > 0 ? flow.lots.reduce((a, l) => a + l.netPerUnit * l.purchased, 0) / flow.purchased : 0;
  const [net, setNet] = useState((flow.toLoad * netPer).toFixed(2));
  const [truck, setTruck] = useState<string>(data.purchase.truckNo ?? "");
  const [note, setNote] = useState("");
  const [chk, setChk] = useState([false, false, false, false]);
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());
  const n = Number(qty);
  const over = n > flow.toLoad + EPS;
  const ok = !!branch && !!date && n > 0 && !over && net !== "" && Number(net) >= 0 && !!note.trim() && chk.every(Boolean);
  const branchName = branches.find((b) => b.id === branch)?.name ?? "";

  async function submit() {
    setBusy(true);
    try {
      if (stageForShippingMode(data.purchase.shippingMode) !== "loading") {
        const d = await api("POST", `/api/erp/purchases/local-purchase/${purchaseId}/destination`, { stage: "loading" });
        if (!d.ok) return onError(d.error);
      }
      const r = await api(
        "POST",
        "/api/erp/purchases/local-purchase/destination-stage",
        {
          purchaseId,
          stage: "loading",
          loadingEntry: { loadingDate: date, loadedQuantity: n, netWeight: Number(net), truckNo: truck.trim() || undefined, remarks: note.trim(), transferTo: branchName },
        },
        { "idempotency-key": key.current },
      );
      if (!r.ok) {
        key.current = newKey();
        return onError(r.error);
      }
      setNext(null);
      await onDone(s.t("done_loading", "Transferred to Loading."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <F label={s.t("f_to_branch", "Transfer To (Branch)")} required>
        <select data-testid="lptv-branch" className={input} value={branch} onChange={(e) => setBranch(e.target.value)}>
          <option value="">{s.t("f_select", "Select")}</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </F>
      <div className="grid grid-cols-2 gap-2">
        <F label={s.t("f_date", "Transfer Date")} required><input type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} /></F>
        <F label={s.t("f_truck", "Truck No.")}><input data-testid="lptv-truck" className={input} value={truck} onChange={(e) => setTruck(e.target.value)} /></F>
        <F label={s.t("f_qty", "Transfer Qty")} required>
          <input data-testid="lptv-qty" type="number" min="0" step="any" className={input} value={qty} onChange={(e) => { setQty(e.target.value); setNet((Number(e.target.value || 0) * netPer).toFixed(2)); }} />
        </F>
        <F label={s.t("f_net", "Net Wt (KG)")} required><input type="number" min="0" step="any" className={input} value={net} onChange={(e) => setNet(e.target.value)} /></F>
      </div>
      {over ? <p className="text-[12px] font-semibold text-red-600">{s.t("f_max", "Maximum")}: {qtyFmt(flow.toLoad)}</p> : null}
      <NoteField s={s} value={note} onChange={setNote} />
      <Posting s={s} from={s.t("place_purchase", "Local Purchase")} to={s.t("place_loading", "Loading (In Transit)")} />
      <Checklist s={s} state={chk} set={setChk} />
      <Actions s={s} busy={busy} disabled={!ok} onCancel={onCancel} onSubmit={() => void submit()} />
    </>
  );
}

// ── Step 3: Loading → Warehouse / Export / Sale ────────────────────────────────────────────────────────────────────

function ReceiveForm(p: PanelProps & { fromLoading?: boolean; startKind?: "warehouse" | "stock" }) {
  const { s, data, flow, purchaseId, api, fromLoading } = p;
  const [kind, setKind] = useState<"warehouse" | "stock" | "export" | "sale">(p.startKind ?? "warehouse");
  const loadings = flow.events.filter((e) => e.kind === "loading" && e.status !== "returned");
  const lastLoad = loadings[loadings.length - 1];
  const limit = fromLoading ? flow.onTruck : flow.pending;
  const lots = useMemo(() => flow.lots.filter((l) => l.pending > 0), [flow]);

  // Part of a bill on the truck: the loaded quantity is offered line by line, in the bill's order.
  const expected = useMemo(() => {
    let left = limit;
    return new Map(lots.map((l) => {
      const q = Math.min(left, l.pending);
      left = r4(left - q);
      return [l.id, q] as const;
    }));
  }, [lots, limit]);
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(lots.map((l) => [l.id, String(expected.get(l.id) ?? 0)])));
  const got = (id: string) => Number(qty[id] || 0);
  const exp = (id: string) => expected.get(id) ?? 0;
  const weigh = (per: "netPerUnit" | "grossPerUnit", q: (id: string) => number) => lots.reduce((a, l) => a + q(l.id) * l[per], 0);
  const total = r4(lots.reduce((a, l) => a + got(l.id), 0));
  const short = Math.max(0, r4(limit - total));
  const loadedNet = weigh("netPerUnit", exp);
  const loadedGross = weigh("grossPerUnit", exp);
  const gross = weigh("grossPerUnit", got);
  const [net, setNet] = useState<string | null>(null);
  const netVal = net ?? weigh("netPerUnit", got).toFixed(2);

  const [rest, setRest] = useState<"short" | "coming">("short");
  const [warehouseId, setWarehouseId] = useState("");
  const [country, setCountry] = useState("");
  const [border, setBorder] = useState("");
  const [truck, setTruck] = useState(lastLoad?.truck ?? "");
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  const [chk, setChk] = useState([false, false, false, false]);
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());
  const isExport = kind === "export";
  const over = total > limit + EPS || lots.some((l) => got(l.id) < 0 || got(l.id) > l.pending + EPS);
  const warehouses: Json[] = (data.warehouses ?? []).filter((w: Json) => !data.purchase.countryId || !w.country_id || w.country_id === data.purchase.countryId);
  const ownWarehouse = (data.warehouses ?? []).find((w: Json) => w.id === data.purchase.warehouseId)?.warehouse_name ?? data.purchase.warehouseName ?? "";
  const ok =
    total > 0 && !over && !!date && !!note.trim() && netVal !== "" && Number(netVal) >= 0 &&
    (kind === "warehouse" ? !!warehouseId : isExport ? !!country && !!border.trim() && !!truck.trim() : true) &&
    (fromLoading || chk.every(Boolean));
  const toName = isExport
    ? (data.countries ?? []).find((c: Json) => c.id === country)?.name
    : kind === "stock" ? ownWarehouse : warehouses.find((w) => w.id === warehouseId)?.warehouse_name;

  async function submit() {
    setBusy(true);
    try {
      let left = fromLoading && !isExport && rest === "short" ? short : 0;
      const items = lots.map((l) => {
        const shortQty = Math.max(0, r4(Math.min(left, l.pending - got(l.id))));
        left = r4(left - shortQty);
        return { lotId: l.id, qty: got(l.id), shortQty };
      }).filter((i) => i.qty + i.shortQty > 0);
      const r = await api("POST", `/api/erp/purchases/local-purchase/${purchaseId}/transfer-flow`, {
        action: "receive", kind, items, netWt: Number(netVal), date, note: note.trim(), key: key.current,
        warehouseId: kind === "warehouse" ? warehouseId : null,
        exportCountryId: isExport ? country : null,
        border: isExport ? border : undefined,
        truck: truck || undefined,
      });
      if (!r.ok) {
        key.current = newKey();
        return p.onError(r.error);
      }
      p.setNext(null);
      await p.onDone(isExport ? s.t("done_export", "Sent for export.") : s.t("done_stock", "Received. The goods are now in Stock."));
    } finally {
      setBusy(false);
    }
  }

  const th = "border border-[#e3e9f3] bg-[#f6f8fc] px-1 py-1.5 font-bold text-[#2a3455]";
  const td = "border border-[#e9eef6] px-1 py-1.5 text-center font-semibold tabular-nums";
  return (
    <>
      {fromLoading ? (
        <>
          <Box title={s.t("now_loading", "Now in Loading")} tone="border-[#c7d8fb] bg-[#f1f6ff]">
            <KV label={s.t("f_no", "Transfer No.")}>{lastLoad?.no}</KV>
            <KV label={s.t("f_loaded_on", "Loaded On")}>{dateFmt(lastLoad?.date)}</KV>
            <KV label={s.t("f_truck", "Truck No.")}>{lastLoad?.truck}</KV>
            <KV label={s.t("f_loaded_qty_net", "Loaded Qty / Net Wt")}><bdi>{qtyFmt(limit)} / {wtFmt(loadedNet)}</bdi></KV>
          </Box>
          <Tiles
            value={kind}
            onChange={(v) => setKind(v as typeof kind)}
            items={[
              { id: "warehouse", title: `🏬 ${s.t("t_warehouse", "Warehouse")}`, sub: s.t("t_warehouse_sub", "Receive in") },
              { id: "export", title: `🌍 ${s.t("t_export", "Export")}`, sub: s.t("t_export_sub", "Send out") },
              { id: "sale", title: `🛒 ${s.t("t_sale", "Sale")}`, sub: s.t("t_sale_sub", "Sell now") },
            ]}
          />
        </>
      ) : null}
      {kind === "sale" ? (
        <>
          <SaleLinks s={s} data={data} />
          <button type="button" className={`${btnLight} w-full`} onClick={() => p.setNext(null)}>{s.t("btn_cancel", "Cancel")}</button>
        </>
      ) : (
        <>
          {kind === "warehouse" ? (
            <F label={s.t("t_warehouse", "Warehouse")} required>
              <select data-testid="lptv-warehouse" className={input} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
                <option value="">{s.t("f_select", "Select")}</option>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.warehouse_name}{w.warehouse_code ? ` (${w.warehouse_code})` : ""}</option>)}
              </select>
            </F>
          ) : isExport ? (
            <>
              <F label={s.t("f_export_to", "Export To (Country)")} required>
                <select data-testid="lptv-country" className={input} value={country} onChange={(e) => setCountry(e.target.value)}>
                  <option value="">{s.t("f_select", "Select")}</option>
                  {(data.countries ?? []).filter((c: Json) => c.id !== data.purchase.countryId).map((c: Json) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </F>
              <div className="grid grid-cols-2 gap-2">
                <F label={s.t("f_border", "Border / Port")} required><input data-testid="lptv-border" className={input} value={border} onChange={(e) => setBorder(e.target.value)} /></F>
                <F label={s.t("f_vehicle", "Vehicle No.")} required><input data-testid="lptv-vehicle" className={input} value={truck} onChange={(e) => setTruck(e.target.value)} /></F>
              </div>
            </>
          ) : null}
          <F label={isExport ? s.t("f_export_date", "Export Date") : s.t("f_receiving_date", "Receiving Date")} required>
            <input type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} />
          </F>
          <div className={lots.length > 1 ? "space-y-2" : "grid grid-cols-2 gap-2"}>
            {lots.map((l) => (
              <F key={l.id} label={lots.length > 1 ? `${l.goodsName} (${l.unit})` : isExport ? s.t("f_export_qty", "Export Qty") : s.t("f_received_qty", "Received Qty")} required>
                <input data-testid="lptv-qty" type="number" min="0" step="any" className={input} value={qty[l.id] ?? ""} onChange={(e) => { setQty({ ...qty, [l.id]: e.target.value }); setNet(null); }} />
              </F>
            ))}
            <F label={isExport ? s.t("f_export_net", "Export Net Wt") : s.t("f_received_net", "Received Net Wt")} required>
              <input data-testid="lptv-net" type="number" min="0" step="any" className={input} value={netVal} onChange={(e) => setNet(e.target.value)} />
            </F>
          </div>
          {over ? <p className="text-[12px] font-semibold text-red-600">{s.t("f_max", "Maximum")}: {qtyFmt(limit)}</p> : null}
          {fromLoading ? (
            <Box title={isExport ? s.t("cmp_export", "Loaded vs Export") : s.t("cmp_received", "Loaded vs Received")}>
              <table className="w-full table-fixed border-collapse text-[11px]">
                <thead><tr><th className={th} /><th className={th}>{s.t("c_qty", "Qty")}</th><th className={th}>{s.t("c_gross", "Gross Wt")}</th><th className={th}>{s.t("c_net", "Net Wt")}</th></tr></thead>
                <tbody>
                  <tr><td className={td}>{s.t("cmp_loaded", "Loaded")}</td><td className={td}>{qtyFmt(limit)}</td><td className={td}>{wtFmt(loadedGross)}</td><td className={td}>{wtFmt(loadedNet)}</td></tr>
                  <tr><td className={td}>{isExport ? s.t("t_export", "Export") : s.t("cmp_rec", "Received")}</td><td className={td}>{qtyFmt(total)}</td><td className={td}>{wtFmt(gross)}</td><td className={td}>{wtFmt(netVal)}</td></tr>
                  <tr className={short > 0 || loadedNet - Number(netVal) > 0.004 ? "text-red-700" : ""}><td className={td}>{s.t("cmp_diff", "Difference")}</td><td className={td}>{qtyFmt(short)}</td><td className={td}>{wtFmt(loadedGross - gross)}</td><td className={td}>{wtFmt(loadedNet - Number(netVal))}</td></tr>
                </tbody>
              </table>
              {short > 0 && !isExport ? (
                <div className="mt-2 space-y-1">
                  {(["short", "coming"] as const).map((v) => (
                    <label key={v} className="flex min-h-9 items-center gap-2 text-[12px] font-semibold">
                      <input type="radio" name="lptv-rest" className="shrink-0" style={tick} checked={rest === v} onChange={() => setRest(v)} data-testid={`lptv-rest-${v}`} />
                      {v === "short" ? s.t("rest_short", "Record the difference as Shortage / Damage") : s.t("rest_coming", "The rest is still in Loading")}
                    </label>
                  ))}
                </div>
              ) : null}
            </Box>
          ) : null}
          <NoteField s={s} value={note} onChange={setNote} />
          <Posting s={s} from={fromLoading ? s.t("place_loading", "Loading (In Transit)") : s.t("place_purchase", "Local Purchase")} to={toName ?? ""} />
          {fromLoading ? null : <Checklist s={s} state={chk} set={setChk} />}
          <Actions s={s} busy={busy} disabled={!ok} onCancel={() => (fromLoading ? p.setNext(null) : p.onCancel())} onSubmit={() => void submit()} />
          <button type="button" className="min-h-9 w-full text-[12px] font-semibold text-blue-700 hover:underline" onClick={p.onMore}>{s.t("more_dest", "Other destinations…")}</button>
        </>
      )}
    </>
  );
}

/** Opens the Sales Order form filled with the exact lot and place. Nothing is sold until that order is posted. */
function SaleLinks({ s, data }: { s: ErpScreen; data: Json }) {
  const rows: { l: Json; r: Json }[] = (data.lots ?? []).flatMap((l: Json) =>
    (l.stock ?? []).filter((r: Json) => r.state === "available" && Number(r.qty) > 0).map((r: Json) => ({ l, r })));
  if (!rows.length) return <p className="text-[12.5px] text-[#6b7690]">{s.t("sell_none", "Nothing is left to sell.")}</p>;
  return (
    <Box title={`🛒 ${s.t("sell_title", "Sell these goods")}`}>
      <div className="space-y-1.5">
        {rows.map(({ l, r }) => {
          const label = String(r.location_label ?? "");
          const q = new URLSearchParams({ lotId: l.id, wh: r.warehouse_id ?? "", rack: r.rack_bin ?? "", label, mode: label.startsWith(EXPORT_PLACE_PREFIX) ? "export" : "local" });
          return (
            <Link key={`${l.id}${r.warehouse_id}${label}${r.rack_bin}`} data-testid="lptv-sale-link" href={`/dashboard/sales/new-sales-booking-order?${q}`} className="block rounded-lg border border-[#c7d8fb] bg-white px-2.5 py-2 text-[12.5px] font-bold text-blue-700 hover:bg-blue-50">
              {l.goods_name} · <bdi>{qtyFmt(r.qty)} {l.unit_name}</bdi>
              <span className="block text-[11px] font-semibold text-[#6b7690]">{r.warehouse_name || label || "—"}</span>
            </Link>
          );
        })}
      </div>
    </Box>
  );
}

// ── Already transferred ────────────────────────────────────────────────────────────────────────────────────────────

function Locked(p: PanelProps) {
  const { s, flow, last, data, api, purchaseId } = p;
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const canUndo = last && last.kind !== "other";

  async function reverse() {
    if (!last) return;
    setBusy(true);
    try {
      const r = data.canReverse
        ? await api("POST", `/api/erp/purchases/local-purchase/${purchaseId}/transfer-flow`, last.kind === "loading"
            ? { action: "reverse_loading", entryId: last.id.replace(/^loading:/, ""), reason }
            : { action: "reverse", transferId: last.transferId, reason })
        : await api("POST", "/api/erp/approvals", {
            resource: "purchases", action: "reverse", targetTable: "local_purchases", targetId: purchaseId,
            countryId: data.purchase.countryId, countryBranchId: data.purchase.countryBranchId, cityBranchId: data.purchase.cityBranchId ?? undefined,
            reason: `${last.no}: ${reason}`,
          });
      if (!r.ok) return p.onError(r.error);
      setAsking(false);
      setReason("");
      await p.onDone(data.canReverse ? s.t("done_reverse", "Transfer reversed.") : s.t("done_request", "Reverse request sent for approval."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="rounded-xl border border-[#bfe5cf] bg-[#effaf3] p-3 text-center" data-testid="lptv-locked">
        <div className="text-2xl" aria-hidden>🔒</div>
        <div className="text-[13.5px] font-extrabold text-[#15803d]">
          {flow.stage === "loaded" ? s.t("lock_loading", "Transferred to Loading") : s.t("lock_done", "All goods transferred")}
        </div>
        <p className="mt-1 text-[11.5px] text-[#3a4566]">{s.t("lock_hint", "This bill was already transferred. It cannot be transferred again to the same place.")}</p>
      </div>
      {last ? (
        <>
          <Box title={s.t("last_title", "Last Transfer")}>
            <KV label={s.t("f_no", "Transfer No.")}>{last.no}</KV>
            <KV label={s.t("f_date", "Transfer Date")}>{dateFmt(last.date)}</KV>
            <KV label={s.t("f_by", "Transferred By")}>{last.by}</KV>
            <KV label={s.t("c_from", "From")}>{p.eventFrom(last)}</KV>
            <KV label={s.t("c_to", "To")}>{p.eventTo(last)}</KV>
            <KV label={s.t("f_qty_net", "Qty / Net Wt")}><bdi>{qtyFmt(last.qty)} / {wtFmt(last.net)}</bdi></KV>
            <KV label={s.t("c_note", "Note")}>{last.note}</KV>
          </Box>
          <Posting s={s} from={p.eventFrom(last)} to={p.eventTo(last)}>
            <KV label={s.t("f_posted_on", "Posted On")}>{dateFmt(last.date)}</KV>
          </Posting>
        </>
      ) : null}
      {flow.stage === "loaded" ? (
        <>
          <button type="button" data-testid="lptv-next" className={`${btn} w-full bg-[#1f5fd8] text-white hover:bg-[#184cb0]`} onClick={() => p.setNext("receive")}>
            <span className="rtl:rotate-180">→</span> {s.t("btn_next_place", "Next: Warehouse / Export")}
          </button>
          {flow.toLoad > 0 ? (
            <button type="button" data-testid="lptv-load-rest" className={`${btnLight} w-full`} onClick={() => p.setNext("load")}>
              🚚 {s.t("btn_load_rest", "Load the remaining goods")} (<bdi>{qtyFmt(flow.toLoad)}</bdi>)
            </button>
          ) : null}
        </>
      ) : (
        <SaleLinks s={s} data={data} />
      )}
      {last ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={btnLight} onClick={p.onView}>👁 {s.t("btn_view_transfer", "View Transfer")}</button>
          <button type="button" className={btnLight} onClick={() => p.onPrint(last)}>🖨 {s.t("btn_slip", "Print Slip")}</button>
        </div>
      ) : null}
      {canUndo && !asking ? (
        <button type="button" data-testid="lptv-reverse" className={`${btn} w-full border border-red-200 bg-white text-red-700 hover:bg-red-50`} onClick={() => setAsking(true)}>
          ↺ {data.canReverse ? s.t("btn_reverse", "Reverse Transfer") : s.t("btn_reverse_request", "Request Reverse (needs approval)")}
        </button>
      ) : null}
      {asking ? (
        <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3">
          <F label={s.t("f_reason", "Reason")} required><textarea data-testid="lptv-reason" rows={2} className={`${input} h-auto py-2`} value={reason} onChange={(e) => setReason(e.target.value)} /></F>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={btnLight} onClick={() => setAsking(false)}>{s.t("btn_cancel", "Cancel")}</button>
            <button type="button" data-testid="lptv-reverse-ok" disabled={busy || reason.trim().length < 3} className={`${btn} bg-red-700 text-white`} onClick={() => void reverse()}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} {s.t("btn_confirm", "Confirm")}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
