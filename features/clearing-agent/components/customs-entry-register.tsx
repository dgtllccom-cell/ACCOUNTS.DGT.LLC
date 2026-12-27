"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Boxes, CheckCircle2, FileText, Landmark, MapPin, MoreVertical, Pencil, Phone, Printer, Receipt, Save, User, X } from "lucide-react";
import { demoTabClass } from "@/components/design/demo-kit";
import { KpiCards3 } from "@/components/ui/kpi-cards3";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Cell, ClearingBand } from "@/features/clearing-agent/components/clearing-band";
import { BillSerials, billMoney } from "@/features/clearing-agent/components/customer-order-expense-bills";
import { customsFormName } from "@/features/clearing-agent/components/customs-form-select";
import { OrderBillForm, canPostBills, when } from "@/features/clearing-agent/components/order-bill-form";
import { apiGet, apiPost } from "@/lib/api/client";
import { CUSTOMS_FORMS, ENTRY_FIELDS, ENTRY_STATUSES, chargesOf, customsLink, customsWorks, missingToClear, readEntry, startValues, workState, type CustomsForm, type CustomsWork, type EntryField, type EntryStatus, type WorkState } from "@/lib/clearing/customs-entries";
import { orderBills, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { partsWithTruck } from "@/lib/clearing/transport-plan";
import { openCustomsPrint } from "@/lib/reports/order-bill-print";
import { useBranchUserContext } from "@/lib/hooks/use-branch-user-context";
import { t } from "@/lib/i18n/ui";

type Order = Record<string, any> & { id: string };
type Row = { o: Order; w: CustomsWork };
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (v: unknown) => { const d = new Date(String(v || "")); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); };
const goodsOf = (o: Order) => ((o.goods_items ?? []) as any[]).filter((g) => String(g?.goodsName || "").trim());
const weightOf = (o: Order) => Number(o.goods_gross_weight) || goodsOf(o).reduce((n, g) => n + (Number(g.grossWeight || g.totalKg) || 0), 0);
const billOf = (o: Order, key: string): OrderExpenseBill | undefined => orderBills(o).find((b) => b.type === "customs" && b.key.startsWith(`${key}:`) && b.serials);
const TONE: Record<WorkState, string> = { new: "bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200", submitted: "bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200", under_inspection: "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200", rejected: "bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200", cleared: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" };
const stateName = (lang: string, s: WorkState) => t(lang as never, `com.ce_${s}` as never, { new: "Not written yet", submitted: "Submitted", under_inspection: "Under inspection", rejected: "Rejected", cleared: "Cleared" }[s]);
const Chip = ({ lang, s }: { lang: string; s: WorkState }) => <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${TONE[s]}`}>{stateName(lang, s)}</span>;
const card = "overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900", soft = "mt-0.5 block text-slate-600 dark:text-slate-400";

/** One of the four customs forms of the Clearing Agent: the work that was sent to it as a table, and the entry itself when a line is opened. */
export function CustomsEntryRegister({ lang, form, openWork }: { lang: string; form: CustomsForm; /** "orderId|place" of a task's link */ openWork?: string | null }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f), router = useRouter(), me = useBranchUserContext().context;
  const [orders, setOrders] = useState<Order[]>([]), [state, setState] = useState<"loading" | "ready" | "failed">("loading"), [find, setFind] = useState("");
  const [only, setOnly] = useState<{ state?: WorkState; country?: string; office?: string; mine?: boolean }>({}), [open, setOpen] = useState(openWork ?? "");
  const load = useCallback(async () => {
    try { const res = await apiGet<any>("/api/erp/clearing-agent/customer-order"); setOrders(Array.isArray(res) ? res : res?.data ?? []); setState("ready"); } catch { setState((s) => (s === "ready" ? s : "failed")); }
  }, []);
  useEffect(() => { void load(); const again = () => { if (document.visibilityState === "visible") void load(); }; document.addEventListener("visibilitychange", again); return () => document.removeEventListener("visibilitychange", again); }, [load]);
  useEffect(() => { setOpen(openWork ?? ""); }, [openWork]);

  const every = useMemo(() => orders.flatMap((o) => customsWorks(o).filter((w) => w.sent).map((w): Row => ({ o, w }))), [orders]);
  const all = every.filter((r) => r.w.form === form), idOf = (r: Row) => `${r.o.id}|${r.w.key}`, current = open ? every.find((r) => idOf(r) === open) : undefined;
  // the work was moved to another form after its link was made
  useEffect(() => { if (openWork && current && current.w.form !== form) router.replace(customsLink(current.w.form, current.o.id, current.w.key) as never); }, [openWork, current, form, router]);
  const isMine = (r: Row) => Boolean(me?.userId && r.w.userId === me.userId), words = find.trim().toLowerCase(), trucks = (o: Order) => partsWithTruck(o).map((p) => p.carrier.truckNumber).filter(Boolean).join(", ");
  const rows = all.filter((r) => (!only.state || workState(r.w) === only.state) && (!only.country || r.w.place === only.country) && (!only.office || r.w.officeName === only.office) && (!only.mine || isMine(r))
    && (!words || [r.o.order_no, r.o.customer_name, r.o.customer_phone, r.w.place, r.w.from, r.w.to, r.w.officeName, r.w.userName, r.w.entry?.values.declarationNo, r.w.entry?.serials?.entry, r.w.carrier.containerNo, trucks(r.o), ...goodsOf(r.o).map((g) => g.goodsName)].join(" ").toLowerCase().includes(words)));
  const flip = <K extends keyof typeof only>(k: K, v: (typeof only)[K]) => () => setOnly({ ...only, [k]: only[k] === v ? undefined : v });
  const pick = (on: boolean, label: string, press: () => void) => <button type="button" aria-pressed={on} onClick={press} className={`text-start font-semibold hover:underline ${on ? "text-blue-700 underline dark:text-blue-300" : ""}`}>{label}</button>;
  const tally = (names: string[]) => [...names.reduce((m, n) => m.set(n, (m.get(n) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const open_ = all.filter((r) => workState(r.w) !== "cleared"), mine = open_.filter(isMine).length;
  const cards = [
    { title: tt("jr_by_status", "By Status"), sub: tt("ce_by_status_sub", "Where the entries are now"), value: `${all.length} ${tt("ce_entries", "entries")}`, rows: (["new", ...ENTRY_STATUSES] as WorkState[]).map((s) => [pick(only.state === s, stateName(lang, s), flip("state", s)), all.filter((r) => workState(r.w) === s).length] as [ReactNode, ReactNode]) },
    { title: tt("ce_by_place", "By Country"), sub: tt("ce_by_place_sub", "Where the customs work is"), value: `${tally(all.map((r) => r.w.place)).length} ${tt("jr_countries", "countries")}`, rows: tally(all.map((r) => r.w.place)).map(([c, n]) => [pick(only.country === c, c, flip("country", c)), n] as [ReactNode, ReactNode]) },
    { title: tt("ce_by_office", "By Office"), sub: tt("jr_by_branch_sub", "Who has the work now"), value: `${open_.length} ${tt("jr_open_orders", "open")}`, rows: [...(mine ? [[pick(Boolean(only.mine), tt("ce_with_me", "With me"), flip("mine", true)), mine] as [ReactNode, ReactNode]] : []), ...tally(open_.map((r) => r.w.officeName)).map(([b, n]) => [pick(only.office === b, b, flip("office", b)), n] as [ReactNode, ReactNode])] }
  ];
  const heads = [tt("ce_entry_no", "Entry No."), tt("order_no", "Order No."), tt("customer", "Customer"), tt("ce_place", "Customs Place"), tt("ce_carrier", "Truck / Container"), tt("jr_goods_col", "Goods"), tt("ce_with", "Work With"), tt("ce_declaration_no", "Declaration No. (GD)"), tt("common_status", "Status")];
  const th = "whitespace-nowrap px-3 py-2.5 !text-start font-semibold", td = "px-3 py-3 align-top", name = customsFormName(lang, form);

  return (
    <div data-no-hover-title className="space-y-3 text-slate-900 dark:text-white" data-testid="customs-register">
      <ClearingBand lang={lang} title={name} icon={<Landmark />} search={find} onSearch={setFind} searchPlaceholder={tt("ce_find", "Search order, customer, declaration, truck")} onRefresh={() => void load()} printId="customs-entry-table"
        below={<nav aria-label={tt("ce_forms", "Customs forms")} className="flex gap-1 overflow-x-auto">{CUSTOMS_FORMS.map((f) => <Link key={f.id} href={f.href as never} aria-current={f.id === form ? "page" : undefined} className={demoTabClass(f.id === form)}>{customsFormName(lang, f.id)}<span className="ms-1.5">{every.filter((r) => r.w.form === f.id).length}</span></Link>)}</nav>} />
      {state === "ready" && all.length > 0 && <KpiCards3 cards={cards} />}
      {Object.values(only).some(Boolean) && <button type="button" onClick={() => setOnly({})} className="flex items-center gap-1 text-xs font-bold text-blue-700 hover:underline dark:text-blue-300"><X className="h-3.5 w-3.5" />{tt("ce_show_all", "Show all entries")}</button>}
      {state !== "ready" ? <p className={`${card} m-0 p-8 text-center text-xs text-slate-500`}>{state === "failed" ? tt("jr_failed", "The orders could not be read. Press Refresh.") : tt("reading", "Reading...")}</p>
        : !rows.length ? <p className={`${card} m-0 p-8 text-center text-xs text-slate-500`}>{all.length ? tt("ce_no_match", "No entry matches.") : tt("ce_empty", "Nothing was sent to this form yet. Send the customs work from the customer order or from Customer Order Transfer, and it comes here.")}</p> : (
          <section id="customs-entry-table" className={card}><div className="overflow-x-auto"><table className="w-full border-collapse text-xs" data-testid="customs-table">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300"><tr>{heads.map((h) => <th key={h} className={th}>{h}</th>)}<th data-print-exclude className={th}><span className="sr-only">{tt("more", "More")}</span></th></tr></thead>
            <tbody>{rows.map((r) => { const { o, w } = r, s = workState(w), g = goodsOf(o), kg = weightOf(o), truck = trucks(o); return (
              <tr key={idOf(r)} data-testid="customs-row" onClick={() => setOpen(idOf(r))} className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-blue-50/50 dark:border-slate-800 dark:hover:bg-slate-800/50">
                <Cell className={`${td} whitespace-nowrap`}><button type="button" data-print-text dir="ltr" className="font-mono font-bold text-blue-800 hover:underline dark:text-blue-300">{(w.entry?.form === w.form && w.entry.serials?.entry) || tt("ce_open_entry", "Open entry")}</button>{w.sentAt && <span className={soft}>{day(w.sentAt)}</span>}</Cell>
                <Cell className={`${td} whitespace-nowrap font-mono`} dir="ltr">{o.order_no}</Cell>
                <Cell className={`${td} min-w-[150px]`}><b>{o.customer_name || "—"}</b>{o.customer_phone && <a href={`tel:${o.customer_phone}`} dir="ltr" onClick={(e) => e.stopPropagation()} className="mt-0.5 flex w-fit items-center gap-1 text-slate-600 hover:text-blue-700 dark:text-slate-400"><Phone className="h-3 w-3" />{o.customer_phone}</a>}</Cell>
                <Cell className={`${td} min-w-[130px]`}><b>{w.place}</b>{(w.from || w.to) && <span className={soft}>{[w.from, w.to].filter(Boolean).join(" → ")}</span>}</Cell>
                <Cell className={`${td} min-w-[110px]`}>{truck || w.carrier.containerNo ? <><b dir="ltr">{truck}</b>{w.carrier.containerNo && <span className={truck ? soft : "font-bold"} dir="ltr">{w.carrier.containerNo}</span>}</> : "—"}</Cell>
                <Cell className={`${td} min-w-[120px]`}>{g.length ? g.map((x) => x.goodsName).join(", ") : <span className="text-slate-500">{tt("jr_no_goods", "Not written yet")}</span>}{kg > 0 && <span className={soft}>{kg.toLocaleString("en-US")} kg</span>}</Cell>
                <Cell className={`${td} min-w-[130px]`}><b>{w.userName || w.officeName}</b>{w.userName && <span className={soft}>{w.officeName}</span>}</Cell>
                <Cell className={`${td} whitespace-nowrap font-mono`} dir="ltr">{w.entry?.values.declarationNo || "—"}</Cell>
                <Cell className={td}><Chip lang={lang} s={s} />{w.done && w.doneAt && <span className={soft}>{day(w.doneAt)}</span>}</Cell>
                <Cell className={`${td} text-end`} data-print-exclude onClick={(e) => e.stopPropagation()}><Dots lang={lang} r={r} onOpen={() => setOpen(idOf(r))} onSaved={load} /></Cell>
              </tr>); })}</tbody>
          </table></div></section>)}
      {current && current.w.form === form && <CustomsEntryForm key={open} lang={lang} row={current} admin={canPostBills(me)} userId={me?.userId ?? ""} onClose={() => { setOpen(""); if (openWork) router.replace(CUSTOMS_FORMS.find((f) => f.id === form)!.href as never); }} onSaved={load} />}
    </div>
  );
}

function Dots({ lang, r, onOpen, onSaved }: { lang: string; r: Row; onOpen: () => void; onSaved: () => Promise<void> }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f), [open, setOpen] = useState(false), [bill, setBill] = useState(""), item = "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-semibold hover:bg-slate-100 dark:hover:bg-slate-800", b = billOf(r.o, r.w.key);
  return <><Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><button type="button" aria-label={`${tt("more", "More")}, ${r.o.order_no}`} className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><MoreVertical className="h-4 w-4" /></button></PopoverTrigger>
    <PopoverContent align="end" className="w-56 p-1.5 text-xs text-slate-900 dark:text-white">
      <button type="button" className={item} onClick={() => { setOpen(false); onOpen(); }}><Pencil className="h-4 w-4 text-slate-500" />{tt("ce_open_entry", "Open entry")}</button>
      <button type="button" className={item} onClick={() => { setOpen(false); void openCustomsPrint({ lang: lang as never, order: r.o, work: r.w, values: startValues(r.o, r.w), at: b }); }}><Printer className="h-4 w-4 text-slate-500" />{tt("print_or_pdf", "Print / PDF")}</button>
      {b && <button type="button" className={item} onClick={() => { setOpen(false); setBill(b.key); }}><Receipt className="h-4 w-4 text-slate-500" />{tt("kind_custom_bill", "Custom Bill")}</button>}
    </PopoverContent></Popover>
    {bill && <OrderBillForm lang={lang} order={r.o} billKey={bill} onClose={() => setBill("")} onBills={onSaved} />}</>;
}

/** The entry of one customs place in the ERP's bill layout: what the order already knows on top, what the agent writes below. */
function CustomsEntryForm({ lang, row, admin, userId, onClose, onSaved }: { lang: string; row: Row; admin: boolean; userId: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f), { o, w } = row, bill = billOf(o, w.key), cleared = w.entry?.status === "cleared";
  const edit = admin || (!cleared && (!w.userId || w.userId === userId));
  const [values, setValues] = useState<Record<string, string>>(() => ({ currency: bill?.baseCurrency || "USD", ...startValues(o, w) }));
  const [status, setStatus] = useState<EntryStatus>(w.entry?.status && w.entry.status !== "cleared" ? w.entry.status : "submitted");
  const [currencies, setCurrencies] = useState<string[]>(["USD"]), [problems, setProblems] = useState<string[]>([]), [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [billOpen, setBillOpen] = useState(false);
  useEffect(() => { let live = true; apiGet<any>("/api/erp/locations/countries?all=true").then((d) => { if (live) setCurrencies([...new Set<string>(["USD", ...((d.countries ?? []) as any[]).map((c) => String(c.currency_code || "").toUpperCase()).filter((c) => /^[A-Z]{3}$/.test(c)).sort()])]); }).catch(() => null); return () => { live = false; }; }, []);
  const fields = ENTRY_FIELDS[w.form], total = chargesOf(w.form, values), word = (x: EntryField) => tt(x.word, x.name), title = customsFormName(lang, w.form);
  const save = async (next: EntryStatus) => {
    const { wrong } = readEntry(w.form, values), missing = next === "cleared" ? missingToClear(w.form, values) : [];
    setMessage(""); setProblems([...wrong.map((x) => `${word(x)}: ${tt("ce_wrong", "this value is not right")}`), ...missing.map((x) => `${word(x)}: ${tt("ce_missing", "write this before the goods are cleared")}`)]);
    if (wrong.length || missing.length) return;
    setBusy(true);
    try {
      await apiPost(`/api/erp/clearing-agent/customer-order/${o.id}/office-work`, { action: "customs_entry", key: w.key, status: next, values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v ?? "")])) });
      await onSaved(); setMessage(next === "cleared" ? tt("ce_saved_cleared", "Customs cleared. The order went on to its next step.") : tt("ce_saved", "Entry saved."));
    } catch (e: any) { setProblems([e?.message || tt("jr_not_saved", "This was not saved. Try again.")]); } finally { setBusy(false); }
  };
  const print = () => openCustomsPrint({ lang: lang as never, order: o, work: w, values, at: bill });
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold disabled:opacity-60", box = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800", cap = "mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-300";
  const facts = (l: Array<[string, ReactNode]>) => <dl className="m-0 space-y-1.5 text-xs">{l.filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="shrink-0 text-slate-600 dark:text-slate-400">{k}</dt><dd className="m-0 min-w-0 break-words text-end font-semibold">{v}</dd></div>)}</dl>;
  const top = (n: number, name: string, icon: ReactNode, line: string, body: ReactNode) => <section className={`rounded-2xl border border-t-[3px] border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 ${line}`}><h2 className="m-0 mb-2.5 flex items-center gap-1.5 border-b border-slate-100 pb-2 text-xs font-bold dark:border-slate-800">{icon}{n}. {name}</h2>{body}</section>;
  const input = (x: EntryField) => <label key={x.key} className="min-w-0"><span className={cap}>{word(x)}{x.must ? " *" : ""}</span>{edit ? <input data-testid={`ce-${x.key}`} type={x.type} min={x.type === "number" ? 0 : undefined} step={x.type === "number" ? "any" : undefined} dir={x.type === "text" ? "auto" : "ltr"} value={values[x.key] ?? ""} onChange={(e) => setValues({ ...values, [x.key]: e.target.value })} className={box} /> : <output className="block min-h-9 rounded-lg bg-slate-50 px-2.5 py-2 text-xs font-semibold dark:bg-slate-800">{x.type === "date" ? day(values[x.key]) || "—" : values[x.key] || "—"}</output>}</label>;
  const block = (name: string, group: EntryField["group"], more?: ReactNode) => <fieldset className="m-0 min-w-0 border-0 border-b border-slate-200 p-3.5 dark:border-slate-800"><legend className="float-start mb-2.5 w-full p-0 text-xs font-bold text-blue-800 dark:text-blue-300">{name}</legend><div className="clear-both grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-4 xl:grid-cols-6">{fields.filter((x) => x.group === group).map(input)}{more}</div></fieldset>;
  // an entry that moved to another form gets that form's number when it is saved
  const serials = w.entry?.form === w.form ? w.entry.serials : undefined, c = w.carrier, truck = partsWithTruck(o).map((p) => [p.carrier.truckNumber, p.carrier.driverName].filter(Boolean).join(", "));

  return createPortal(
    <div role="dialog" data-full-page aria-modal="true" aria-label={title} data-testid="customs-form-page" dir={["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr"} className="fixed inset-0 z-[70] overflow-y-auto bg-slate-100 p-3 !pb-24 text-slate-900 sm:p-4 dark:bg-slate-950 dark:text-white">
      <div className="mx-auto max-w-[1700px] space-y-3">
        <header className="flex flex-wrap items-center gap-2 rounded-2xl bg-blue-900 px-4 py-3 text-white">
          <Landmark className="h-5 w-5" /><div className="me-auto min-w-0"><h1 className="m-0 text-base font-bold">{title}</h1><p className="m-0 text-xs text-blue-200">{w.place} · <span dir="ltr">{o.order_no}</span></p></div>
          <Chip lang={lang} s={workState(w)} />
          {bill && <button type="button" onClick={() => setBillOpen(true)} className={`${btn} border border-blue-400 text-white hover:bg-blue-800`}><Receipt className="h-4 w-4" />{tt("kind_custom_bill", "Custom Bill")}{Number(bill.amount) > 0 ? `: ${billMoney(bill)}` : ""}</button>}
          <button type="button" onClick={() => void print()} className={`${btn} border border-blue-400 text-white hover:bg-blue-800`}><Printer className="h-4 w-4" />{tt("print_or_pdf", "Print / PDF")}</button>
          <button type="button" onClick={onClose} className={`${btn} bg-white text-blue-900`}><ArrowLeft className="h-4 w-4 rtl:rotate-180" />{tt("back", "Back")}</button>
        </header>
        {message && <p role="status" className="m-0 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"><CheckCircle2 className="h-4 w-4" />{message}</p>}
        {problems.length > 0 && <ul role="alert" className="m-0 list-none space-y-1 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {top(1, tt("ce_card_entry", "Entry"), <FileText className="h-3.5 w-3.5" />, "border-t-indigo-500", <>{serials ? <BillSerials lang={lang} serials={serials} /> : <p className="m-0 mb-2 text-xs text-slate-600 dark:text-slate-400">{tt("ce_number_later", "The number comes when the entry is saved.")}</p>}<div className="mt-2">{facts([[tt("ce_sent_by", "Sent By"), [w.sentBy, when(w.sentAt)].filter(Boolean).join(", ")], [tt("ce_with", "Work With"), [w.userName, w.officeName].filter(Boolean).join(", ")], [tt("ce_last_saved", "Last Saved"), w.entry ? [w.entry.savedBy, when(w.entry.savedAt)].filter(Boolean).join(", ") : ""], [tt("ce_cleared", "Cleared"), w.entry?.clearedAt ? [w.entry.clearedBy, when(w.entry.clearedAt)].filter(Boolean).join(", ") : w.done ? when(w.doneAt) : ""]])}</div></>)}
            {top(2, tt("customer", "Customer"), <User className="h-3.5 w-3.5" />, "border-t-sky-500", facts([[tt("customer", "Customer"), o.customer_name || "—"], [tt("phone", "Phone"), o.customer_phone && <span dir="ltr">{o.customer_phone}</span>], [tt("exporter", "Exporter"), o.exporter_name], [tt("importer", "Importer"), o.importer_name], [tt("order_no", "Order No."), <span key="n" dir="ltr">{o.order_no}</span>]]))}
            {top(3, tt("ce_card_way", "Route and Truck"), <MapPin className="h-3.5 w-3.5" />, "border-t-blue-600", facts([[tt("route", "Route"), [o.loading_country_name, ...((o.intermediate_stages ?? []) as any[]).map((s) => s.countryName), o.receiving_country_name].filter(Boolean).join(" → ")], [tt("ce_place", "Customs Place"), [w.place, [w.from, w.to].filter(Boolean).join(" → ")].filter(Boolean).join(", ")], [tt("truck", "Truck"), truck.length > 0 && truck.map((x) => <span key={x} className="block">{x}</span>)], [tt("ce_container", "Container No."), c.containerNo], [tt("ce_seal", "Seal No."), c.sealNo], [tt("ce_bl", "BL / Waybill No."), c.blNo || c.waybillNo]]))}
            {top(4, tt("jr_goods_col", "Goods"), <Boxes className="h-3.5 w-3.5" />, "border-t-amber-500", <><ul className="m-0 mb-2 list-none space-y-1 p-0 text-xs">{goodsOf(o).length ? goodsOf(o).map((g, i) => <li key={i} className="flex justify-between gap-3"><span className="min-w-0 break-words font-semibold">{g.goodsName}</span><span className="shrink-0 text-slate-600 dark:text-slate-300">{Number(g.quantity).toLocaleString("en-US")} {g.unit}</span></li>) : <li className="text-slate-500">{tt("no_goods_yet", "No goods added yet")}</li>}</ul>{weightOf(o) > 0 && facts([[tt("total_gross_weight_col", "Total Gross Weight"), `${weightOf(o).toLocaleString("en-US")} kg`]])}</>)}
          </div>
          <section className={card}>
            {block(tt("ce_group_declaration", "Declaration"), "declaration", <label className="min-w-0"><span className={cap}>{tt("currency", "Currency")}</span>{edit ? <select data-testid="ce-currency" value={values.currency || ""} onChange={(e) => setValues({ ...values, currency: e.target.value })} className={box}>{[...new Set([values.currency, ...currencies])].filter(Boolean).map((x) => <option key={x}>{x}</option>)}</select> : <output className="block min-h-9 rounded-lg bg-slate-50 px-2.5 py-2 text-xs font-semibold dark:bg-slate-800">{values.currency}</output>}</label>)}
            {block(w.form === "import" ? tt("ce_group_arrival", "Arrival and Release") : w.form === "export" ? tt("ce_group_exit", "Shipment and Exit") : tt("ce_group_transit", "Entry and Exit of the Country"), "way")}
            {block(tt("ce_group_charges", "Duty and Charges"), "charges", <div><span className={cap}>{tt("total", "Total")}</span><output data-testid="ce-total" className="flex h-9 items-center justify-end rounded-lg bg-slate-100 px-2.5 text-xs font-bold tabular-nums dark:bg-slate-800">{money(total)} {values.currency}</output></div>)}
            <div className="p-3.5"><label><span className={cap}>{tt("remarks", "Remarks")}</span>{edit ? <textarea rows={2} value={values.remarks ?? ""} onChange={(e) => setValues({ ...values, remarks: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" /> : <p className="m-0 text-xs">{values.remarks || "—"}</p>}</label></div>
          </section>
        </div>
        <footer className={`${card} flex flex-wrap items-center gap-2 p-3.5`}>
          {!edit ? <p className="m-0 text-xs font-semibold text-slate-600 dark:text-slate-300">{cleared ? tt("ce_locked", "This entry is cleared. Only the admin can change it.") : tt("ce_not_yours", "This work is with {name}. Only that user or the admin can write it.").replace("{name}", w.userName || w.officeName)}</p> : <>
            {!w.done && <label className="me-auto flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">{tt("common_status", "Status")}<select data-testid="ce-status" value={status} onChange={(e) => setStatus(e.target.value as EntryStatus)} className={`${box} !w-44`}>{ENTRY_STATUSES.filter((s) => s !== "cleared").map((s) => <option key={s} value={s}>{stateName(lang, s)}</option>)}</select></label>}
            <button type="button" data-testid="ce-save" disabled={busy} onClick={() => void save(cleared ? "cleared" : status)} className={`${btn} ms-auto border border-slate-300 dark:border-slate-700`}><Save className="h-4 w-4" />{tt("save", "Save")}</button>
            {!cleared && <button type="button" data-testid="ce-clear" disabled={busy} onClick={() => void save("cleared")} className={`${btn} bg-emerald-700 text-white hover:bg-emerald-800`}><CheckCircle2 className="h-4 w-4" />{tt("jr_customs_act", "Customs cleared")}</button>}
          </>}
        </footer>
      </div>
      {billOpen && bill && <OrderBillForm lang={lang} order={o} billKey={bill.key} onClose={() => setBillOpen(false)} onBills={onSaved} />}
    </div>, document.body);
}
