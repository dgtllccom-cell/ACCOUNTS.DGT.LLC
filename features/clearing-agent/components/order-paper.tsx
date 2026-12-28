"use client";

/**
 * A customer order opened over the whole screen (owner's approved demo, 28-Dec-2026): on the left where the goods are, step by step; on
 * top the order, the customer, the way and the bills; under them the goods, the trucks and containers, the expense bills and the history,
 * each as a table of its own. The country and branch lists show the work of one place only. The paper itself is Print / PDF.
 */
import "@/components/design/record-view.css";
import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { billMoney } from "@/features/clearing-agent/components/customer-order-expense-bills";
import { partName } from "@/features/clearing-agent/components/customer-order-transport-plan";
import { billKindName } from "@/features/clearing-agent/components/order-bill-form";
import { clock, day, holderFacts, num, orderRow, placeOfOrder, uniq, type Order } from "@/features/clearing-agent/components/order-cells";
import { EventText, stageWords } from "@/features/clearing-agent/components/order-stage-words";
import { useBackCloses, useDialogFocus, useEscapeCloses } from "@/features/clearing-agent/components/paper-view";
import { RecordCards, RecordIcon, RecordTableView, recordQty as fig, type RecordCard, type RecordTable } from "@/components/design/record-view";
import { apiPost } from "@/lib/api/client";
import { useBranchUserContext } from "@/lib/hooks/use-branch-user-context";
import { scenarioLabel } from "@/lib/clearing/customer-order-flows";
import { orderBills } from "@/lib/clearing/order-expense-bills";
import { orderEvents, type OrderStage } from "@/lib/clearing/order-stages";
import { containerOf, transportPlan } from "@/lib/clearing/transport-plan";
import { t } from "@/lib/i18n/ui";
import { openCustomerOrderPrint } from "@/lib/reports/customer-order-print";

type Table = { key: string; ic: "stock" | "load" | "pay"; title: string; note: string; table: RecordTable; words?: (row: number) => React.ReactNode };

export function OrderPaper({ lang, order: o, customer, account, onClose, onSaved, onEdit, onCustoms, onTransfer }: { lang: string; order: Order; customer?: Record<string, any> | null; account?: Record<string, any> | null; onClose: () => void; onSaved?: () => Promise<void> | void; onEdit?: () => void; onCustoms?: () => void; onTransfer?: () => void }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f), w = (k: string, f: string) => t(lang as never, `rv.${k}` as never, f), r = useMemo(() => orderRow(o), [o]), place = placeOfOrder(lang, o);
  const me = useBranchUserContext().context, [note, setNote] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [country, setCountry] = useState(""), [branch, setBranch] = useState(""), [picked, setPicked] = useState(""), table = useRef<HTMLDivElement>(null);
  const box = useDialogFocus<HTMLDivElement>(); useBackCloses(onClose); useEscapeCloses(onClose);
  const who = customer ?? { customer_name: o.customer_name, mobile: o.customer_phone, email: o.customer_email, address: o.customer_address, company_name: o.customer_company }, print = () => void openCustomerOrderPrint({ lang: lang as never, order: o, customer: who, account: account ?? (o.customer_account_no ? { code: o.customer_account_no } : null) });
  const mark = async (key: string, done: boolean) => { setBusy(true); setError(""); try { await apiPost(`/api/erp/clearing-agent/customer-order/${o.id}/office-work`, { action: "progress", key, done, note: note.trim() || undefined }); setNote(""); await onSaved?.(); } catch (e: any) { setError(e?.message || tt("jr_not_saved", "This was not saved. Try again.")); } finally { setBusy(false); } };
  // customs work sent to a user is closed by that user or the Super Admin; the server refuses everyone else
  // a step can be taken back until its own office closed the work
  const last = r.stages.filter((s) => s.done && (s.kind === "move" || s.kind === "customs") && o.progress?.[s.key] && !(s.key.startsWith("customs-") && o.office_tasks?.[s.key.slice(8)])).at(-1), task = r.now?.kind === "customs" ? o.office_tasks?.[r.now.key.slice(8)] : null, mine = !task || task.status === "completed" || Boolean(me && (me.isSuperAdmin || me.userId === task.userId)), can = onSaved && mine && r.now && (r.now.kind === "move" || r.now.kind === "customs") ? r.now : null;

  const bills = orderBills(o).filter((b) => b.serials), plan = transportPlan(o), countries = uniq([place.country, ...r.stages.map((s) => s.place), ...bills.map((b) => b.countryName)]), branches = uniq([place.branch, ...r.stages.map((s) => s.where), ...bills.map((b) => b.branchName)]);
  const ofStage = (s: OrderStage) => (!country || [s.place, s.from, s.to].some((x) => String(x || "").includes(country)) || (s.kind === "order" && place.country === country)) && (!branch || s.where === branch || (s.kind === "order" && place.branch === branch));
  const steps = r.stages.filter(ofStage), shownBills = bills.filter((b) => (!country || b.countryName === country) && (!branch || b.branchName === branch)), posted = bills.filter((b) => b.status === "posted").length, done = r.stages.filter((s) => s.done).length;
  const events = useMemo(() => orderEvents(o).sort((a, b) => a.at.localeCompare(b.at)), [o]), shownEvents = events.filter((e) => !e.stage || ofStage(e.stage));
  const chosen = steps.find((s) => s.key === picked) ?? (r.now && steps.includes(r.now) ? r.now : steps[steps.length - 1]), holder = chosen?.kind === "customs" ? holderFacts(lang, o, chosen.key.slice(8)) : null;
  const from = [o.loading_country_name, o.loading_place].filter(Boolean).join(", "), to = [o.receiving_country_name, o.receiving_place || o.final_destination_city].filter(Boolean).join(", "), qty = r.qty.map(([u, n]) => `${fig(n)} ${u}`.trim()).join(", "), nowText = r.now ? stageWords(lang, r.now).title : w("work_finished", "Finished");

  const cards: RecordCard[] = [
    { title: w("order_branch", "Order and branch"), c: "bl", main: o.order_no || tt("status_draft", "Draft"), under: `${w("since", "Since")} ${day(o.order_date || o.created_at)}`, rows: [[w("work", "Work"), o.movement_scenario ? scenarioLabel(lang, o.movement_scenario) : ""], [tt("branch", "Branch"), place.branch], [tt("made_by", "Entered By"), o.created_by_name], [w("steps_done", "Steps done"), `${done} / ${r.stages.length}`]] },
    { title: tt("customer", "Customer"), c: "dr", main: who.customer_name || "—", under: account?.code || o.customer_account_no || "", rows: [[tt("company", "Company"), who.company_name], [tt("phone", "Phone"), who.mobile || who.phone], [tt("country", "Country"), who.country_name || ""]] },
    { title: w("from_where_to_where", "From where, to where"), c: "cr", main: [from, to].filter(Boolean).join(" → ") || "—", under: `${w("now", "Now")}: ${nowText}`, rows: [[tt("loading_date", "Loading Date"), day(o.loading_date)], [w("goods", "Goods"), qty], [w("gross", "Gross"), r.gross ? `${fig(r.gross)} kg` : ""]] },
    { title: w("expense_bills", "Expense bills"), c: "am", main: `${posted} / ${bills.length} ${w("posted", "posted")}`, under: w("by_branches", "by the branches"), rows: [[w("written", "Written"), bills.filter((b) => Number(b.amount) > 0).length], [w("not_made", "Not made"), bills.filter((b) => !(Number(b.amount) > 0)).length], [w("trucks_n", "Trucks and containers"), plan.length]] },
  ].map((c) => ({ ...c, rows: (c.rows as unknown as Array<readonly [string, any]>).filter(([, v]) => v != null && v !== "") })) as RecordCard[];

  const tables: Table[] = [
    { key: "goods", ic: "stock", title: w("goods", "Goods"), note: qty, table: { cols: [["#"], [w("goods", "Goods")], [tt("hs_code_col", "HS Code")], [w("origin", "Origin")], [w("quantity", "Quantity"), 1], [w("gross_kg", "Gross (kg)"), 1], [w("net_kg", "Net (kg)"), 1]],
      rows: r.goods.map((g, i) => [String(i + 1), [g.goodsName, [g.brandQuality, g.size].filter(Boolean).join(", ")], g.goodsChsCode || "—", g.originCountry || "—", [fig(num(g.quantity)), g.unit], num(g.grossWeight || g.totalKg) ? fig(num(g.grossWeight || g.totalKg)) : "—", num(g.netWeight) ? fig(num(g.netWeight)) : "—"]),
      empty: o.goods_name || tt("jr_no_goods", "Not written yet"), foot: r.goods.length ? ["", w("total", "Total"), "", "", fig(r.qty.reduce((s, [, n]) => s + n, 0)), r.gross ? fig(r.gross) : "", r.net ? fig(r.net) : ""] : null } },
    { key: "trucks", ic: "load", title: w("trucks_containers", "Trucks and containers"), note: String(plan.length), table: { cols: [["#"], [w("part", "Part")], [w("truck_or_container", "Truck or container")], [w("driver", "Driver")], [w("company", "Company")], [w("from_to", "From, to")], [w("bl_no", "B/L no.")], [w("status", "Status")]],
      rows: plan.map((p, i) => { const c = p.carrier, sea = p.way === "by_sea" ? c : containerOf(o, p), st = r.stages.find((s) => s.key === `move-${p.key}`), number = p.way === "by_road" ? c.truckNumber : c.containerNo || c.waybillNo;
        return [String(i + 1), partName(lang, p), number ? [number, p.way === "by_road" ? c.vehicleType : [c.vessel, c.carriageNo].filter(Boolean).join(", "), p.way === "by_road" ? sea?.containerNo : ""] : w("not_booked", "Not booked yet"), c.driverName || c.driverMobile ? [c.driverName || "—", c.driverMobile] : "—", c.company || "—", [p.from || "—", p.to], sea?.blNo || "—",
          st?.done ? { tag: w("reached", "Reached"), c: "g" as const } : st && st === r.now ? { tag: w("on_the_way", "On the way"), c: "y" as const } : { tag: w("waiting", "Waiting") }]; }), empty: w("no_way", "The way is not written yet") } },
    { key: "bills", ic: "pay", title: w("expense_bills", "Expense bills"), note: `${posted} / ${bills.length} ${w("posted", "posted")}`, table: { cols: [["#"], [w("bill", "Bill")], [tt("branch", "Branch")], [w("paid_to", "Paid to")], [w("date", "Date")], [w("amount", "Amount"), 1], [w("status", "Status")]],
      rows: shownBills.map((b, i) => { const begun = Number(b.amount) > 0; return [String(i + 1), [billKindName(lang, b.type, b.hired), b.place, b.serials?.entry], [b.branchName || "—", b.countryName], [b.partyName || "—", b.accountNo], day(b.date || b.postedAt) || "—", begun ? [billMoney(b)] : "—", b.status === "posted" ? { tag: tt("bill_posted", "Posted"), c: "g" as const } : begun ? { tag: w("written", "Written"), c: "y" as const } : { tag: w("not_made", "Not made"), c: "x" as const }]; }), empty: w("no_bill_here", "No bill here.") } },
    { key: "history", ic: "load", title: w("history", "History"), note: String(shownEvents.length), table: { cols: [[w("date", "Date")], [w("by_word", "By")]], rows: shownEvents.map((e) => [clock(e.at), e.by || "—"]), empty: "—" }, words: (i) => <EventText lang={lang} e={shownEvents[i]} /> },
  ];
  if (typeof document === "undefined") return null;
  return createPortal(<div ref={box} tabIndex={-1} className="rv fw od print:hidden" role="dialog" aria-modal="true" aria-label={`${tt("co_print_title", "Customer Order")} ${o.order_no ?? ""}`} dir={["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr"} data-testid="order-paper">
    <div className="pg o8 ods">
      <div className="pbar"><button type="button" className="fk" data-testid="paper-back" onClick={onClose}>{w("back", "Back")}</button><h1>{tt("co_print_title", "Customer Order")}</h1><span className={`tg ${r.tone === "done" ? "g" : r.tone === "red" ? "x" : "y"}`}><bdi dir="ltr">{o.order_no}</bdi>, {nowText}</span><span style={{ flex: 1 }} />
        {countries.length > 1 && <select aria-label={tt("country", "Country")} value={country} onChange={(e) => { setCountry(e.target.value); setBranch(""); }}><option value="">{w("all_countries", "All countries")}</option>{countries.map((x) => <option key={x}>{x}</option>)}</select>}
        {branches.length > 1 && <select aria-label={tt("branch", "Branch")} value={branch} onChange={(e) => setBranch(e.target.value)}><option value="">{w("all_branches", "All branches")}</option>{branches.map((x) => <option key={x}>{x}</option>)}</select>}
        {onEdit && <button type="button" className="fk" onClick={onEdit}>{tt("edit_order", "Edit order")}</button>}{onCustoms && <button type="button" className="fk" onClick={onCustoms}>{tt("cf_send_menu", "Transfer to customs form")}</button>}{onTransfer && <button type="button" className="fk pr" onClick={onTransfer}>{tt("jr_transfer", "Transfer")}</button>}
        <button type="button" className="fk" data-testid="paper-print" onClick={print}>{w("print_pdf", "Print / PDF")}</button></div>
      <div className="o8g"><div className="bx rt"><h2>{w("where_goods", "Where the goods are")}</h2>
        <ul data-testid="step-list">{steps.map((s) => { const state = s.done ? "d" : s === r.now ? "n" : ""; return <li key={s.key} className={`${state} ${s === chosen ? "on" : ""}`}><button type="button" aria-pressed={s === chosen} onClick={() => setPicked(s.key)}><i /><b>{s.done ? stageWords(lang, s).done : stageWords(lang, s).title}</b><small>{s.done ? day(s.at) : s === r.now ? w("now", "Now") : w("waiting", "Waiting")}</small></button></li>; })}</ul>
        {chosen && <div className="now"><b>{chosen.done ? stageWords(lang, chosen).done : stageWords(lang, chosen).title}</b> <span className={`tg ${chosen.done ? "g" : chosen === r.now ? "y" : ""}`}>{chosen.done ? w("done", "Done") : chosen === r.now ? w("now_here", "Now here") : w("waiting", "Waiting")}</span>
          {[[chosen.from, chosen.to].filter(Boolean).join(" → ") || chosen.place, holder ? [holder.name, holder.under, holder.code].filter(Boolean).join(", ") : [chosen.done && chosen.by ? chosen.by : chosen.who, chosen.where].filter(Boolean).join(", "), chosen.done ? clock(chosen.at) : "", chosen.note].filter(Boolean).map((x, i) => <p key={i}><bdi>{x}</bdi></p>)}
          {can && can === chosen && <div className="mk"><input aria-label={tt("jr_note", "Note")} placeholder={can.kind === "customs" ? tt("jr_note_customs", "Declaration or gate pass no. (optional)") : tt("jr_note", "Note")} value={note} onChange={(e) => setNote(e.target.value)} /><button type="button" data-testid="mark-step" disabled={busy} onClick={() => void mark(can.key, true)}>✓ {stageWords(lang, can).act || stageWords(lang, can).done}</button></div>}
          {last && last === chosen && onSaved && <button type="button" className="lnk" disabled={busy} onClick={() => void mark(last.key, false)}>{tt("undo_step", "Undo")}</button>}
          {error && <p role="alert" className="wrong">{error}</p>}</div>}</div>
        <div ref={table}><RecordCards cards={cards} className="o8c" />
          <div className="o8t">{tables.map((x) => <section className={`bx hh ${x.ic}`} key={x.key} data-testid={`order-${x.key}`}><h2><RecordIcon name={x.ic} />{x.title}{x.note && <small><bdi>{x.note}</bdi></small>}</h2><RecordTableView t={x.table} extra={x.words && { label: w("what_done", "What was done"), cell: x.words }} /></section>)}</div></div></div>
    </div>
  </div>, document.body);
}
