"use client";

/**
 * The Local Purchase list as one way of work (owner's approved demo, 28-Dec-2026): transfer, then loading, then payment. The four steps on
 * top filter the bills; every bill says how much of it is loaded, opens its loadings under it, and keeps every action in its three dots
 * with the next step first. Figures and permissions are the list's own; this file only shows them.
 */
import "@/components/design/record-view.css";
import React, { useState } from "react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { recordDay, recordMoney as money, recordQty as fig } from "@/components/design/record-view";
import { loadingKindText, loadingPlaceText } from "@/lib/purchases/local-bill-view";
import type { LocalLoadingLine } from "@/lib/purchases/local-purchase-loading-entry";

export type FlowBill = {
  id: string; no: string; date: string; place: string; edits: number; supplier: string; supplierNo: string; goods: string; detail: string; quantity: number; unit: string; loaded: number; lines: LocalLoadingLine[];
  final: number; finalCurrency: string; left: number; leftCurrency: string; condition: string; transferred: boolean; paid: boolean; payFirst: boolean;
};
export type FlowItem = { key: string; label: string; run?: () => void; /** the next step of this bill: coloured, on top */ next?: "red" | "blue" | "amber" | "green"; danger?: boolean; testId?: string; why?: string };
export const flowStage = (b: Pick<FlowBill, "transferred" | "quantity" | "loaded" | "paid">) => (!b.transferred ? 0 : b.quantity > 0 && b.loaded < b.quantity - 1e-6 ? 1 : b.paid ? 3 : 2);
const COLOUR = { red: "#c81e1e", blue: "#2563eb", amber: "#b45309", green: "#15803d" }, TONE = ["x", "b", "y", "g"];

export function LocalPurchaseFlowTable({ lang, bills, totals, itemsOf, onOpen, onFinish, onPrintSlip, state, message }: {
  lang: string; bills: FlowBill[]; totals: Array<readonly [label: string, value: string]>; itemsOf: (b: FlowBill) => FlowItem[]; onOpen: (b: FlowBill) => void; onFinish: (b: FlowBill, l: LocalLoadingLine) => void; onPrintSlip: (b: FlowBill, l: LocalLoadingLine) => void;
  /** what stands in the table when there is no bill to show */ state?: React.ReactNode; message?: string;
}) {
  const s = useErpScreen("rv", lang), w = s.t, [step, setStep] = useState(-1), [menu, setMenu] = useState(""), [open, setOpen] = useState<Record<string, boolean>>({});
  const names = [w("step_transfer", "Not transferred"), w("step_loading", "In loading"), w("step_payment", "Loaded, payment next"), w("step_done", "Paid, complete")], shown = bills.filter((b) => step < 0 || flowStage(b) === step);
  React.useEffect(() => { const away = (e: MouseEvent) => { if (!(e.target as HTMLElement | null)?.closest?.("[data-row-menu]")) setMenu(""); }; document.addEventListener("mousedown", away); return () => document.removeEventListener("mousedown", away); }, []);
  return <div className="rv pg" dir={s.dir}>
    <div className="flow">{names.map((l, i) => <button type="button" key={l} data-testid={`lp-step-${i}`} aria-pressed={step === i} onClick={() => setStep(step === i ? -1 : i)}>{i + 1}. {l}<b>{bills.filter((b) => flowStage(b) === i).length}</b></button>)}</div>
    {message && <div className="say" role="status">✓ {message}</div>}
    <div className="bx"><div className="sc" style={{ border: 0, display: "flex", flexWrap: "wrap", gap: "4px 24px", paddingBottom: 10 }}><h2 style={{ margin: 0 }}>{w("bills", "Bills")} ({shown.length})</h2>{totals.map(([l, v]) => <span key={l}>{l} <b><bdi dir="ltr">{v}</bdi></b></span>)}</div>
      <div style={{ overflowX: "auto", paddingBottom: menu ? 360 : 0 }}><table data-lp-bill-table data-no-cards><thead><tr><th>{w("bill", "Bill")}</th><th>{w("supplier", "Supplier")}</th><th>{w("goods", "Goods")}</th><th className="r">{w("quantity", "Quantity")}</th><th>{w("loaded", "Loaded")}</th><th className="r">{w("final", "Final")}</th><th className="r">{w("left_to_pay", "Left to pay")}</th><th>{w("status", "Status")}</th><th className="r">{w("actions", "Actions")}</th></tr></thead>
        <tbody>{state ? <tr><td colSpan={9}>{state}</td></tr> : shown.map((b) => { const st = flowStage(b), held = b.lines.reduce((t, l) => t + (l.draft ? l.quantity : 0), 0), pc = (x: number) => `${b.quantity > 0 ? Math.min(100, (x / b.quantity) * 100) : 0}%`, items = menu === b.id ? itemsOf(b) : [];
          return <React.Fragment key={b.id}><tr className={st === 0 ? "un" : undefined}>
            <td><button type="button" className="lnk" data-print-text onClick={() => onOpen(b)}><bdi dir="ltr">{b.no}</bdi></button>{b.edits > 0 && <span className="tg y" data-testid="lp-edit-count"> ✎ <bdi dir="ltr">+{b.edits}</bdi></span>}<small>{b.date}</small>{b.place && <small><bdi>{b.place}</bdi></small>}</td>
            <td><b><bdi>{b.supplier}</bdi></b><small><bdi dir="ltr">{b.supplierNo}</bdi></small></td><td><b><bdi>{b.goods}</bdi></b><small><bdi>{b.detail}</bdi></small></td><td className="r"><b><bdi dir="ltr">{fig(b.quantity)}</bdi></b><small>{b.unit}</small></td>
            <td><b><bdi dir="ltr">{fig(b.loaded)}</bdi></b> {w("of", "of")} <bdi dir="ltr">{fig(b.quantity)}</bdi><span className="mini"><i style={{ width: pc(b.loaded), background: "#15803d" }} /><i style={{ width: pc(held), background: "#facc15" }} /></span>{b.lines.length > 0 && <button type="button" className="lnk" style={{ fontSize: 13.5, marginTop: 3 }} aria-expanded={Boolean(open[b.id])} data-testid="lp-entries" onClick={() => setOpen((o) => ({ ...o, [b.id]: !o[b.id] }))}>{b.lines.length} {b.lines.length === 1 ? w("entry", "entry") : w("entries", "entries")} {open[b.id] ? "▴" : "▾"}</button>}</td>
            <td className="r"><b><bdi dir="ltr">{money(b.final)}</bdi></b><small>{b.finalCurrency}</small></td><td className="r"><bdi dir="ltr">{money(b.left)}</bdi><small>{b.leftCurrency}{b.condition ? `, ${b.condition}` : ""}</small></td><td><span className={`tg ${TONE[st]}`}>{names[st]}</span></td>
            <td className="r" data-row-menu><span className="lpb"><button type="button" className="dts" aria-label={`${w("actions", "Actions")} ${b.no}`} aria-expanded={menu === b.id} onClick={() => setMenu(menu === b.id ? "" : b.id)}>⋮</button>
              {menu === b.id && <div className="mn" data-testid="lp-row-menu">{items.map((x) => <button type="button" key={x.key} data-testid={x.testId} disabled={!x.run} title={x.why} className={x.next ? "nx" : ""} style={x.next ? { background: COLOUR[x.next] } : x.danger ? { color: "#b91c1c" } : undefined} onClick={() => { setMenu(""); x.run?.(); }}>{x.label}{x.why ? ` (${x.why})` : ""}</button>)}</div>}</span></td></tr>
            {open[b.id] && b.lines.map((l) => <tr key={l.id} className="inn"><td>{w("loading", "Loading")} <bdi dir="ltr">{l.no}</bdi><small>{recordDay(l.date)}</small></td><td>{l.truckNo ? <><b><bdi dir="ltr">{l.truckNo}</bdi></b><small>{[l.registered ? w("permanent", "Permanent") : w("temporary", "Temporary"), l.driver, l.mobile].filter(Boolean).join(", ")}</small></> : w("no_truck_used", "No truck")}</td><td>{loadingKindText(w, l)}<small><bdi>{loadingPlaceText(l) || w("not_written_yet", "Not written")}</bdi></small></td><td className="r"><b><bdi dir="ltr">{fig(l.quantity)}</bdi></b></td><td colSpan={3} /><td><span className={`tg ${l.draft ? "y" : "g"}`}>{l.draft ? w("not_complete", "Not complete") : w("complete_done", "Complete")}</span></td>
              <td className="r">{l.draft ? <button type="button" className="lnk" data-testid="lp-finish" onClick={() => onFinish(b, l)}>{w("finish_it", "Finish it")}</button> : <button type="button" className="lnk" onClick={() => onPrintSlip(b, l)}>{w("print_slip", "Print slip")}</button>}</td></tr>)}</React.Fragment>; })}
          {!state && !shown.length && <tr><td colSpan={9}>{w("no_bill_here", "No bill here.")}</td></tr>}</tbody></table></div></div>
  </div>;
}
