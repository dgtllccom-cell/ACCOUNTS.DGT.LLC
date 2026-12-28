"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Boxes, CheckCircle2, FileDown, FileText, Landmark, MapPin, MoreVertical, Pencil, Plus, Printer, Receipt, Save, User, UserPlus, X } from "lucide-react";
import { demoNewBtn, demoTabClass } from "@/components/design/demo-kit";
import { KpiCards3 } from "@/components/ui/kpi-cards3";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchSelect } from "@/components/ui/search-select";
import { ClearingBand } from "@/features/clearing-agent/components/clearing-band";
import { BillSerials, billMoney } from "@/features/clearing-agent/components/customer-order-expense-bills";
import { customsFormName } from "@/features/clearing-agent/components/customs-form-select";
import { JournalTable, LevelTabs, Tip, mono, soft, useLevel, type Head } from "@/features/clearing-agent/components/journal-table";
import { amountCell, customerCell, goodsCell, holderFacts, orderNoCell, orderRow, shortCountry, statusCell } from "@/features/clearing-agent/components/order-cells";
import { BackCloses, Facts, PaperView, afterClosing, useDialogFocus, SideCard, StepList, type PaperStep } from "@/features/clearing-agent/components/paper-view";
import { CustomsNumbersEditor, CustomsNumbersTable, NO_DRAFT } from "@/features/clearing-agent/components/customs-numbers";
import { besideNumbers, namesFor, numbersOf, wayOfPlace, withNumbers, type NumberName } from "@/lib/clearing/customs-numbers";
import { useEntrySetup } from "@/features/clearing-agent/components/use-entry-fields";
import { fieldsOf, type EntrySetup } from "@/lib/clearing/entry-fields";
import { OrderBillForm, canPostBills, when } from "@/features/clearing-agent/components/order-bill-form";
import { apiGet, apiPost } from "@/lib/api/client";
import { CUSTOMS_FORMS, ENTRY_STATUSES, chargesOf, customsLink, customsWorks, missingToClear, readEntry, startValues, workState, type CustomsForm, type CustomsWork, type EntryField, type EntryStatus, type WorkState } from "@/lib/clearing/customs-entries";
import { orderBills, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { partsWithTruck } from "@/lib/clearing/transport-plan";
import { customsHtml, openCustomsPrint } from "@/lib/reports/order-bill-print";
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
const Chip = ({ lang, s }: { lang: string; s: WorkState }) => <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${TONE[s]}`}>{stateName(lang, s)}</span>;
const card = "overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";

/** One of the four customs forms of the Clearing Agent: the work that was sent to it as a table, and the entry itself when a line is opened. */
export function CustomsEntryRegister({ lang, form, openWork }: { lang: string; form: CustomsForm; /** "orderId|place" of a task's link */ openWork?: string | null }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f), router = useRouter(), me = useBranchUserContext().context;
  const [orders, setOrders] = useState<Order[]>([]), [state, setState] = useState<"loading" | "ready" | "failed">("loading"), [find, setFind] = useState("");
  const [only, setOnly] = useState<{ state?: WorkState; country?: string; office?: string; mine?: boolean }>({}), [open, setOpen] = useState(openWork ?? ""), [newOpen, setNewOpen] = useState(false), setup = useEntrySetup();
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
    && (!words || [r.o.order_no, r.o.customer_name, r.o.customer_phone, r.w.place, r.w.from, r.w.to, r.w.officeName, r.w.userName, r.w.entry?.values.declarationNo, r.w.entry?.values.numbers, r.w.entry?.serials?.entry, r.w.carrier.containerNo, trucks(r.o), ...goodsOf(r.o).map((g) => g.goodsName)].join(" ").toLowerCase().includes(words)));
  const flip = <K extends keyof typeof only>(k: K, v: (typeof only)[K]) => () => setOnly({ ...only, [k]: only[k] === v ? undefined : v });
  const pick = (on: boolean, label: string, press: () => void) => <button type="button" aria-pressed={on} onClick={press} className={`text-start font-semibold hover:underline ${on ? "text-blue-700 underline dark:text-blue-300" : ""}`}>{label}</button>;
  const tally = (names: string[]) => [...names.reduce((m, n) => m.set(n, (m.get(n) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const open_ = all.filter((r) => workState(r.w) !== "cleared"), mine = open_.filter(isMine).length;
  const cards = [
    { title: tt("jr_by_status", "By Status"), sub: tt("ce_by_status_sub", "Where the entries are now"), value: `${all.length} ${tt("ce_entries", "entries")}`, rows: (["new", ...ENTRY_STATUSES] as WorkState[]).map((s) => [pick(only.state === s, stateName(lang, s), flip("state", s)), all.filter((r) => workState(r.w) === s).length] as [ReactNode, ReactNode]) },
    { title: tt("ce_by_place", "By Country"), sub: tt("ce_by_place_sub", "Where the customs work is"), value: `${tally(all.map((r) => r.w.place)).length} ${tt("jr_countries", "countries")}`, rows: tally(all.map((r) => r.w.place)).map(([c, n]) => [pick(only.country === c, c, flip("country", c)), n] as [ReactNode, ReactNode]) },
    { title: tt("ce_by_office", "By Office"), sub: tt("jr_by_branch_sub", "Who has the work now"), value: `${open_.length} ${tt("jr_open_orders", "open")}`, rows: [...(mine ? [[pick(Boolean(only.mine), tt("ce_with_me", "With me"), flip("mine", true)), mine] as [ReactNode, ReactNode]] : []), ...tally(open_.map((r) => r.w.officeName)).map(([b, n]) => [pick(only.office === b, b, flip("office", b)), n] as [ReactNode, ReactNode])] }
  ];
  const name = customsFormName(lang, form), { levels, level, setLevel } = useLevel(me), gE = tt("band_entry", "Entry"), gO = tt("band_order", "Order"), gW = tt("band_work", "Customs Work"), gS = tt("band_status", "Status");
  const heads: Head[] = [{ group: gE, label: tt("ce_entry_no", "Entry No."), sub: tt("ce_sent_on", "Received") }, { group: gE, label: tt("ce_with", "Work With"), sub: tt("account_no", "Account No.") },
    { group: gO, label: tt("order_no", "Order No."), sub: tt("date", "Date") }, { group: gO, label: tt("jr_customer", "Customer Account"), sub: tt("account_no", "Account No.") }, { group: gO, label: tt("jr_goods_col", "Goods"), sub: `${tt("brand_size", "Brand, Size")}, ${tt("origin_word", "Origin")}` }, { group: gO, label: tt("jr_qty", "Total Qty"), sub: tt("jr_gross", "Gross"), end: true },
    { group: gW, label: tt("ce_place", "Customs Place"), sub: tt("ce_carrier", "Truck / Container") }, { group: gW, label: tt("ce_declaration_no", "Declaration No. (GD)"), sub: tt("ce_group_charges", "Duty and Charges") }, { group: gS, label: tt("common_status", "Status") }];
  /** who has the bill: his name, and under it our own branch or the other office's account */
  const holder = (r: Row) => { const h = holderFacts(lang, r.o, r.w.key); return <><Tip className="whitespace-nowrap font-bold" title={h?.name ?? r.w.officeName} rows={[[tt("ce_sent_by", "Sent By"), r.w.sentBy], [tt("ce_sent_on", "Received"), when(r.w.sentAt)], [tt("ce_last_saved", "Last Saved"), r.w.entry ? [r.w.entry.savedBy, when(r.w.entry.savedAt)].filter(Boolean).join(", ") : ""], [tt("ce_cleared", "Cleared"), r.w.entry?.clearedAt ? [r.w.entry.clearedBy, when(r.w.entry.clearedAt)].filter(Boolean).join(", ") : ""]]}>{h?.name ?? r.w.officeName}</Tip><span className={`${soft} whitespace-nowrap`}>{h?.own ? r.w.officeName : <span className="font-mono" dir="ltr">{h?.code || h?.under}</span>}</span></>; };
  const chargesIn = (r: Row) => { const v = r.w.entry?.values, n = v ? chargesOf(r.w.form, v, fieldsOf(r.w.form, setup)) : 0; return n ? <b className="whitespace-nowrap">{money(n)} {v!.currency}</b> : "—"; };

  return (
    <div data-no-hover-title className="space-y-3 text-slate-900 dark:text-white" data-testid="customs-register">
      <ClearingBand lang={lang} title={name} icon={<Landmark />} search={find} onSearch={setFind} searchPlaceholder={tt("ce_find", "Search order, customer, declaration, truck")} onRefresh={() => void load()} printId="customs-entry-table" menu={[{ key: "agent-account", label: tt("cf_new_account", "New agent account"), icon: <UserPlus className="h-4 w-4" />, onSelect: () => router.push("/dashboard/accounts/setup" as never) }]}
        below={<nav aria-label={tt("ce_forms", "Customs forms")} className="flex gap-1 overflow-x-auto">{CUSTOMS_FORMS.map((f) => <Link key={f.id} href={f.href as never} aria-current={f.id === form ? "page" : undefined} className={demoTabClass(f.id === form)}>{customsFormName(lang, f.id)}<span className="ms-1.5">{every.filter((r) => r.w.form === f.id).length}</span></Link>)}</nav>}>
        <button type="button" data-testid="new-entry" onClick={() => setNewOpen(true)} className={demoNewBtn}><Plus className="h-4 w-4" />{tt("new_word", "New")}</button>
      </ClearingBand>
      {state === "ready" && all.length > 0 && <KpiCards3 cards={cards} />}
      {Object.values(only).some(Boolean) && <button type="button" onClick={() => setOnly({})} className="flex items-center gap-1 text-xs font-bold text-blue-700 hover:underline dark:text-blue-300"><X className="h-3.5 w-3.5" />{tt("ce_show_all", "Show all entries")}</button>}
      {state !== "ready" ? <p className={`${card} m-0 p-8 text-center text-xs text-slate-500`}>{state === "failed" ? tt("jr_failed", "The orders could not be read. Press Refresh.") : tt("reading", "Reading...")}</p>
        : (
          <JournalTable lang={lang} id="customs-entry-table" empty={all.length ? tt("ce_no_match", "No entry matches.") : tt("ce_empty", "Nothing was sent to this form yet. Send the customs work from the customer order or from Customer Order Transfer, and it comes here.")} testId="customs-row" title={name} heads={heads} rows={rows} keyOf={idOf} tone={(r) => (workState(r.w) === "cleared" ? "done" : r.w.entry ? "yellow" : "red")} place={(r) => ({ country: r.w.place, branch: r.w.external ? `${tt("other_account", "Other account")}: ${r.w.officeName}` : r.w.officeName })} level={level} bar={<LevelTabs lang={lang} levels={levels} level={level} onLevel={setLevel} />} onOpen={(r) => setOpen(idOf(r))} menu={(r) => <Dots lang={lang} r={r} setup={setup} onOpen={() => setOpen(idOf(r))} onSaved={load} />}
            cells={(r) => { const { o, w } = r, s = workState(w), full = orderRow(o), truck = trucks(o); return [
              <span key="n"><b dir="ltr" className={`whitespace-nowrap ${mono} text-blue-800 dark:text-blue-300`}>{(w.entry?.form === w.form && w.entry.serials?.entry) || tt("ce_open_entry", "Open entry")}</b>{w.sentAt && <span className={soft}>{day(w.sentAt)}</span>}</span>, holder(r), orderNoCell(o), customerCell(lang, o), goodsCell(lang, full), amountCell(lang, full),
              <span key="p"><Tip className="whitespace-nowrap font-bold" title={w.place} rows={[[tt("route", "Route"), [...new Set([w.from, w.to].filter(Boolean))].join(" → ")], [tt("truck", "Truck"), truck], [tt("ce_container", "Container No."), w.carrier.containerNo]]}>{shortCountry(w.place)}</Tip><span className={`${soft} whitespace-nowrap`} dir="ltr">{truck.split(", ")[0] || w.carrier.containerNo || ""}{truck.includes(", ") ? ` +${truck.split(", ").length - 1}` : ""}</span></span>,
              <span key="d" dir="ltr" className={`${mono} whitespace-nowrap`}>{w.entry?.values.declarationNo || "—"}<span className="block font-sans">{chargesIn(r)}</span></span>, <span key="s"><Chip lang={lang} s={s} /></span>]; }} />)}
      {newOpen && <NewEntry lang={lang} form={form} orders={orders} onClose={() => setNewOpen(false)} onSaved={load} onMade={(id) => { setNewOpen(false); setOpen(id); }} />}
      {setup && current && current.w.form === form && <CustomsEntryForm key={open} lang={lang} setup={setup} row={current} admin={canPostBills(me)} userId={me?.userId ?? ""} onClose={() => { setOpen(""); if (openWork) afterClosing(() => router.replace(CUSTOMS_FORMS.find((f) => f.id === form)!.href as never)); }} onSaved={load} />}
    </div>
  );
}

function Dots({ lang, r, setup, onOpen, onSaved }: { lang: string; r: Row; setup: EntrySetup | null; onOpen: () => void; onSaved: () => Promise<void> }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f), [open, setOpen] = useState(false), [bill, setBill] = useState(""), item = "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-semibold hover:bg-slate-100 dark:hover:bg-slate-800", b = billOf(r.o, r.w.key);
  return <><Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><button type="button" aria-label={`${tt("more", "More")}, ${r.o.order_no}`} className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><MoreVertical className="h-4 w-4" /></button></PopoverTrigger>
    <PopoverContent align="end" className="w-56 p-1.5 text-xs text-slate-900 dark:text-white">
      <button type="button" className={item} onClick={() => { setOpen(false); onOpen(); }}><Pencil className="h-4 w-4 text-slate-500" />{tt("ce_open_entry", "Open entry")}</button>
      <button type="button" className={item} onClick={() => { setOpen(false); void openCustomsPrint({ lang: lang as never, order: r.o, work: r.w, values: startValues(r.o, r.w), at: b, fields: fieldsOf(r.w.form, setup) }); }}><Printer className="h-4 w-4 text-slate-500" />{tt("print_or_pdf", "Print / PDF")}</button>
      {b && <button type="button" className={item} onClick={() => { setOpen(false); setBill(b.key); }}><Receipt className="h-4 w-4 text-slate-500" />{tt("kind_custom_bill", "Custom Bill")}</button>}
    </PopoverContent></Popover>
    {bill && <OrderBillForm lang={lang} order={r.o} billKey={bill} onClose={() => setBill("")} onBills={onSaved} />}</>;
}

/** A new entry of this form: the order is chosen, then the customs place it is for. */
function NewEntry({ lang, form, orders, onClose, onSaved, onMade }: { lang: string; form: CustomsForm; orders: Order[]; onClose: () => void; onSaved: () => Promise<void>; onMade: (id: string) => void }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f), [id, setId] = useState(""), [busy, setBusy] = useState(""), [error, setError] = useState("");
  const box = useDialogFocus<HTMLDivElement>();
  const free = useMemo(() => orders.map((o) => ({ o, works: customsWorks(o).filter((w) => !w.done && !w.entry && !(w.sent && w.form === form)) })).filter((x) => x.works.length), [orders, form]), at = free.find((x) => x.o.id === id);
  const make = async (w: CustomsWork) => {
    setBusy(w.key); setError("");
    try { const done = await apiPost<any>(`/api/erp/clearing-agent/customer-order/${id}/office-work`, { action: "customs_form", key: w.key, form }); if (done?.failed) { setError(done.failed); return; } await onSaved(); onMade(`${id}|${w.key}`); } catch (e: any) { setError(e?.message || tt("jr_not_saved", "This was not saved. Try again.")); } finally { setBusy(""); }
  };
  return createPortal(
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={customsFormName(lang, form)} data-testid="new-entry-form" className="outline-none fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-slate-900/50 p-3" dir={["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr"} onClick={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === "Escape" && !e.defaultPrevented && onClose()}>
      <section className="w-full max-w-xl rounded-2xl bg-white text-xs text-slate-900 dark:bg-slate-900 dark:text-white">
        <header className="flex items-center gap-2 rounded-t-2xl bg-blue-900 px-4 py-3 text-white"><Landmark className="h-5 w-5" /><h2 className="m-0 me-auto text-sm font-bold">{tt("new_word", "New")}: {customsFormName(lang, form)}</h2><button type="button" aria-label={tt("close", "Close")} onClick={onClose} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-blue-800"><X className="h-4 w-4" /></button></header>
        <div className="space-y-4 p-4">
          <SearchSelect label={`${tt("cf_pick_order", "Customer order")} *`} value={id} placeholder={tt("cf_pick_order_ph", "Order no. or customer...")} options={free.map(({ o }) => ({ value: o.id, label: [o.order_no, o.customer_name, [o.loading_country_name, o.receiving_country_name].filter(Boolean).join(" → ")].filter(Boolean).join(", ") }))} onValueChange={setId} />
          {!free.length && <p className="m-0 text-slate-600 dark:text-slate-300">{tt("cf_none_free", "Every customs place that has an office already has its entry. First save a customer order and choose who does its customs work.")}</p>}
          {at && <div><b className="mb-2 block">{tt("cf_pick_place", "For which customs place?")}</b><ul className="m-0 list-none space-y-2 p-0">{at.works.map((w) => <li key={w.key}><button type="button" data-testid="new-entry-place" disabled={!!busy} onClick={() => void make(w)} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3 text-start hover:border-blue-500 hover:bg-blue-50 disabled:opacity-60 dark:border-slate-700 dark:hover:bg-slate-800"><MapPin className="h-4 w-4 shrink-0 text-blue-700" /><span className="min-w-0 flex-1"><b className="block">{w.place}</b><span className="mt-0.5 block text-slate-600 dark:text-slate-400">{holderFacts(lang, at.o, w.key)?.name}, {holderFacts(lang, at.o, w.key)?.under}</span></span><Plus className="h-4 w-4" /></button></li>)}</ul></div>}
          {error && <p role="alert" className="m-0 font-bold text-rose-700 dark:text-rose-300">{error}</p>}
        </div>
      </section>
    </div>, document.body);
}

/** The entry of one customs place in the ERP's bill layout: what the order already knows on top, what the agent writes below. */
function CustomsEntryForm({ lang, row, setup, admin, userId, onClose, onSaved }: { lang: string; row: Row; setup: EntrySetup; admin: boolean; userId: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f), { o, w } = row, bill = billOf(o, w.key), cleared = w.entry?.status === "cleared";
  const edit = admin || (!cleared && (!w.userId || w.userId === userId));
  const [values, setValues] = useState<Record<string, string>>(() => ({ currency: bill?.baseCurrency || "USD", ...startValues(o, w) }));
  const [status, setStatus] = useState<EntryStatus>(w.entry?.status && w.entry.status !== "cleared" ? w.entry.status : "submitted");
  const [currencies, setCurrencies] = useState<string[]>(["USD"]), [problems, setProblems] = useState<string[]>([]), [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [billOpen, setBillOpen] = useState(false), [view, setView] = useState(Boolean(w.entry));
  useEffect(() => { let live = true; apiGet<any>("/api/erp/locations/countries?all=true").then((d) => { if (live) setCurrencies([...new Set<string>(["USD", ...((d.countries ?? []) as any[]).map((c) => String(c.currency_code || "").toUpperCase()).filter((c) => /^[A-Z]{3}$/.test(c)).sort()])]); }).catch(() => null); return () => { live = false; }; }, []);
  const [added, setAdded] = useState<NumberName[]>([]), names = useMemo(() => [...namesFor(setup.names, w.place, w.form, wayOfPlace(o, w.key)), ...added], [setup.names, w.place, w.form, w.key, o, added]);
  const [numbers, setNumbers] = useState(() => numbersOf(startValues(o, w), names)), [draft, setDraft] = useState(NO_DRAFT);
  const fields = fieldsOf(w.form, setup), written = besideNumbers(fields, names), total = chargesOf(w.form, values, fields), word = (x: EntryField) => (x.word ? tt(x.word, x.name) : x.name), title = customsFormName(lang, w.form);
  const save = async (next: EntryStatus) => {
    // a number still standing in the boxes belongs to the entry too
    if (draft.no.trim() && !draft.name) { setProblems([tt("cn_pick_first", "First choose which number it is.")]); return; }
    const list = draft.no.trim() && !numbers.some((x) => x.name === draft.name && x.no === draft.no.trim()) ? [...numbers, { ...draft, no: draft.no.trim() }] : numbers, all = withNumbers(values, list, names);
    if (list !== numbers) { setNumbers(list); setDraft(NO_DRAFT); }
    const { wrong } = readEntry(w.form, all, fields), missing = next === "cleared" ? missingToClear(w.form, all, fields) : [];
    setMessage(""); setProblems([...wrong.map((x) => `${word(x)}: ${tt("ce_wrong", "this value is not right")}`), ...missing.map((x) => `${(x.key.startsWith("declaration") && names.find((n) => n.main)?.name) || word(x)}${x.key === "declarationDate" ? ` (${tt("date", "Date")})` : ""}: ${tt("ce_missing", "write this before the goods are cleared")}`)]);
    if (wrong.length || missing.length) return;
    setBusy(true);
    try {
      await apiPost(`/api/erp/clearing-agent/customer-order/${o.id}/office-work`, { action: "customs_entry", key: w.key, status: next, values: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, String(v ?? "")])) });
      await onSaved(); setMessage(next === "cleared" ? tt("ce_saved_cleared", "Customs cleared. The order went on to its next step.") : tt("ce_saved", "Entry saved.")); setView(true);
    } catch (e: any) { setProblems([e?.message || tt("jr_not_saved", "This was not saved. Try again.")]); } finally { setBusy(false); }
  };
  const newName = async (name: string) => { const x = (await apiPost<{ name: NumberName }>("/api/erp/clearing-agent/entry-fields", { name, country: w.place, form: w.form })).name; setAdded((l) => [...l, x]); return x; };
  const paper = withNumbers(values, numbers, names);
  const print = () => void openCustomsPrint({ lang: lang as never, order: o, work: w, values: paper, at: bill, fields });
  const steps: PaperStep[] = [
    { key: "sent", title: tt("ce_step_sent", "Received"), state: "done", who: w.sentBy, at: when(w.sentAt) },
    { key: "saved", title: w.entry ? tt("ce_step_written", "Entry written") : tt("ce_step_write", "Write the entry"), state: w.entry || w.done ? "done" : "now", who: w.entry?.savedBy, at: when(w.entry?.savedAt) },
    { key: "check", title: tt("ce_under_inspection", "Under inspection"), state: w.done || w.entry?.status === "cleared" ? "done" : w.entry ? "now" : "later", note: w.entry?.status === "rejected" ? tt("ce_rejected", "Rejected") : undefined },
    { key: "clear", title: w.done ? tt("ce_cleared", "Cleared") : tt("jr_customs_act", "Customs cleared"), state: w.done ? "done" : "later", who: w.entry?.clearedBy, at: when(w.entry?.clearedAt || w.doneAt) },
    ...(bill ? [{ key: "bill", title: tt("kind_custom_bill", "Custom Bill"), state: bill.status === "posted" ? "done" : Number(bill.amount) > 0 ? "now" : "later", note: Number(bill.amount) > 0 ? billMoney(bill) : tt("amount_not_written", "Amount not written") } as PaperStep] : [])
  ];
  const h = holderFacts(lang, o, w.key), full = orderRow(o);
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold disabled:opacity-60", box = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800", cap = "mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-300";
  const facts = (l: Array<[string, ReactNode]>) => <dl className="m-0 space-y-1.5 text-xs">{l.filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="shrink-0 text-slate-600 dark:text-slate-400">{k}</dt><dd className="m-0 min-w-0 break-words text-end font-semibold">{v}</dd></div>)}</dl>;
  const top = (n: number, name: string, icon: ReactNode, line: string, body: ReactNode) => <section className={`rounded-2xl border border-t-[3px] border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 ${line}`}><h2 className="m-0 mb-2.5 flex items-center gap-1.5 border-b border-slate-100 pb-2 text-xs font-bold dark:border-slate-800">{icon}{n}. {name}</h2>{body}</section>;
  const back = () => (w.entry ? setView(true) : onClose());
  const input = (x: EntryField) => <label key={x.key} className="min-w-0"><span className={cap}>{word(x)}{x.must ? " *" : ""}</span>{edit ? <input data-testid={`ce-${x.key}`} type={x.type} min={x.type === "number" ? 0 : undefined} step={x.type === "number" ? "any" : undefined} dir={x.type === "text" ? "auto" : "ltr"} value={values[x.key] ?? ""} onChange={(e) => setValues({ ...values, [x.key]: e.target.value })} className={box} /> : <output className="block min-h-9 rounded-lg bg-slate-50 px-2.5 py-2 text-xs font-semibold dark:bg-slate-800">{x.type === "date" ? day(values[x.key]) || "—" : values[x.key] || "—"}</output>}</label>;
  const part = (n: number, name: string, body: ReactNode) => <section className={`${card} p-3.5`}><h2 className="m-0 mb-3 flex items-center gap-2 text-xs font-bold text-blue-900 dark:text-blue-200"><span className="grid h-6 w-6 place-items-center rounded-full bg-blue-800 text-white">{n}</span>{name}</h2>{body}</section>;
  const boxes = (group: EntryField["group"], more?: ReactNode) => <div className="grid grid-cols-1 items-end gap-3 min-[420px]:grid-cols-2">{written.filter((x) => x.group === group).map(input)}{more}</div>;
  const said = (group: EntryField["group"]) => written.filter((x) => x.group === group && String(values[x.key] ?? "").trim()).map((x): [string, ReactNode] => [word(x), <bdi key={x.key} dir={x.type === "text" ? "auto" : "ltr"}>{x.type === "number" ? `${money(Number(values[x.key]) || 0)} ${values.currency || ""}` : values[x.key]}</bdi>]);
  const wayName = w.form === "import" ? tt("ce_group_arrival", "Arrival and Release") : w.form === "export" ? tt("ce_group_exit", "Shipment and Exit") : tt("ce_group_transit", "Entry and Exit of the Country");
  // an entry that moved to another form gets that form's number when it is saved
  const serials = w.entry?.form === w.form ? w.entry.serials : undefined, c = w.carrier, truck = partsWithTruck(o).map((p) => [p.carrier.truckNumber, p.carrier.driverName].filter(Boolean).join(", "));

  if (view) return <>
    <PaperView lang={lang} testId="customs-paper" title={title} sub={<>{w.place}, <span dir="ltr">{o.order_no}</span></>} chip={<Chip lang={lang} s={workState(w)} />} onClose={onClose} mark={JSON.stringify([paper, w.entry, setup])} html={() => customsHtml({ lang: lang as never, order: o, work: w, values: paper, at: bill, fields })}
      main={edit ? <button type="button" data-testid="ce-edit" onClick={() => { setMessage(""); setView(false); }} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}><Pencil className="h-4 w-4" />{tt("ce_edit", "Edit entry")}</button> : undefined}
      actions={[...(edit ? [{ key: "edit", label: tt("ce_edit", "Edit entry"), icon: <Pencil />, onSelect: () => { setMessage(""); setView(false); } }] : []), { key: "print", label: tt("print_word", "Print"), icon: <Printer />, onSelect: print }, { key: "pdf", label: tt("pdf_word", "PDF"), icon: <FileDown />, onSelect: print }, ...(bill ? [{ key: "bill", label: tt("kind_custom_bill", "Custom Bill"), icon: <Receipt />, onSelect: () => setBillOpen(true) }] : [])]}
      side={<>
        <SideCard title={tt("ce_with", "Work With")}><Facts rows={[[tt("name", "Name"), h?.name ?? w.officeName], [h?.own ? tt("branch", "Branch") : tt("other_office_account", "Other Office Account"), h?.own ? w.officeName : h?.code || w.officeName], [tt("ce_sent_by", "Sent By"), [w.sentBy, when(w.sentAt)].filter(Boolean).join(", ")]]} /></SideCard>
        <SideCard title={tt("where_now", "Where It Is Now")}><StepList steps={steps} /></SideCard>
        <SideCard title={tt("where_order", "The Order")}><div className="mb-3">{statusCell(lang, full)}</div><Facts rows={[[tt("customer", "Customer"), [o.customer_name, o.customer_account_no].filter(Boolean).join(", ")], [tt("route", "Route"), [o.loading_country_name, ...((o.intermediate_stages ?? []) as any[]).map((s) => s.countryName), o.receiving_country_name].filter(Boolean).join(" → ")], [tt("jr_goods_col", "Goods"), full.goods.map((g) => g.goodsName).join(", ")]]} /></SideCard>
      </>}>{message && <p role="status" className="m-0 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"><CheckCircle2 className="h-4 w-4" />{message}</p>}</PaperView>
    {billOpen && bill && <OrderBillForm lang={lang} order={o} billKey={bill.key} startView={Number(bill.amount) > 0} onClose={() => setBillOpen(false)} onBills={onSaved} />}
  </>;

  return createPortal(
    <div role="dialog" data-full-page aria-modal="true" aria-label={title} data-testid="customs-form-page" dir={["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr"} className="fixed inset-0 z-[70] overflow-y-auto bg-slate-100 p-3 !pb-24 text-slate-900 sm:p-4 dark:bg-slate-950 dark:text-white">
      <BackCloses onClose={back} />
      <div className="mx-auto max-w-[1700px] space-y-3">
        <header className="flex flex-wrap items-center gap-2 rounded-2xl bg-blue-900 px-4 py-3 text-white">
          <Landmark className="h-5 w-5" /><div className="me-auto min-w-0"><h1 className="m-0 text-base font-bold">{title}</h1><p className="m-0 text-xs text-blue-200">{w.place} · <span dir="ltr">{o.order_no}</span></p></div>
          <Chip lang={lang} s={workState(w)} />
          <button type="button" onClick={back} className={`${btn} bg-white text-blue-900`}><ArrowLeft className="h-4 w-4 rtl:rotate-180" />{tt("back", "Back")}</button>
        </header>
        {message && <p role="status" className="m-0 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"><CheckCircle2 className="h-4 w-4" />{message}</p>}
        {problems.length > 0 && <ul role="alert" className="m-0 list-none space-y-1 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[440px_minmax(0,1fr)]">
          <div className="space-y-3" data-testid="ce-entry-side">
            {part(1, tt("cn_title", "Customs numbers"), <>{edit ? <CustomsNumbersEditor lang={lang} names={names} numbers={numbers} draft={draft} onDraft={setDraft} onChange={setNumbers} onNewName={newName} /> : <CustomsNumbersTable lang={lang} numbers={numbers} />}<p className="m-0 mt-2.5 text-[11px] text-slate-600 dark:text-slate-400">{tt("cn_from_master", "The names are those of {country} in the Agent Entry Master Form.").replace("{country}", w.place)}</p></>)}
            {part(2, tt("ce_group_declaration", "Declaration"), boxes("declaration", <label className="min-w-0"><span className={cap}>{tt("currency", "Currency")}</span>{edit ? <select data-testid="ce-currency" value={values.currency || ""} onChange={(e) => setValues({ ...values, currency: e.target.value })} className={box}>{[...new Set([values.currency, ...currencies])].filter(Boolean).map((x) => <option key={x}>{x}</option>)}</select> : <output className="block min-h-9 rounded-lg bg-slate-50 px-2.5 py-2 text-xs font-semibold dark:bg-slate-800">{values.currency}</output>}</label>))}
            {part(3, wayName, boxes("way"))}
            {part(4, tt("ce_group_charges", "Duty and Charges"), boxes("charges", <div><span className={cap}>{tt("total", "Total")}</span><output data-testid="ce-total" className="flex h-9 items-center justify-end rounded-lg bg-slate-100 px-2.5 text-xs font-bold tabular-nums dark:bg-slate-800">{money(total)} {values.currency}</output></div>))}
            <section className={`${card} p-3.5`}><label><span className={cap}>{tt("remarks", "Remarks")}</span>{edit ? <textarea rows={2} value={values.remarks ?? ""} onChange={(e) => setValues({ ...values, remarks: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" /> : <p className="m-0 text-xs">{values.remarks || "—"}</p>}</label></section>
          </div>
          <div className="space-y-3 lg:sticky lg:top-0" data-testid="ce-live-report">
            <h2 className="m-0 flex items-center gap-2 rounded-xl bg-[#16314f] px-3.5 py-2.5 text-xs font-bold text-white"><FileText className="h-4 w-4" />{tt("cn_live", "Live report")}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {top(1, tt("ce_card_entry", "Entry"), <FileText className="h-3.5 w-3.5" />, "border-t-indigo-500", <>{serials ? <BillSerials lang={lang} serials={serials} /> : <p className="m-0 mb-2 text-xs text-slate-600 dark:text-slate-400">{tt("ce_number_later", "The number comes when the entry is saved.")}</p>}<div className="mt-2">{facts([[tt("ce_sent_by", "Sent By"), [w.sentBy, when(w.sentAt)].filter(Boolean).join(", ")], [tt("ce_with", "Work With"), [w.userName, w.officeName].filter(Boolean).join(", ")], [tt("ce_last_saved", "Last Saved"), w.entry ? [w.entry.savedBy, when(w.entry.savedAt)].filter(Boolean).join(", ") : ""], [tt("ce_cleared", "Cleared"), w.entry?.clearedAt ? [w.entry.clearedBy, when(w.entry.clearedAt)].filter(Boolean).join(", ") : w.done ? when(w.doneAt) : ""]])}</div></>)}
            {top(2, tt("customer", "Customer"), <User className="h-3.5 w-3.5" />, "border-t-sky-500", facts([[tt("customer", "Customer"), o.customer_name || "—"], [tt("phone", "Phone"), o.customer_phone && <span dir="ltr">{o.customer_phone}</span>], [tt("exporter", "Exporter"), o.exporter_name], [tt("importer", "Importer"), o.importer_name], [tt("order_no", "Order No."), <span key="n" dir="ltr">{o.order_no}</span>]]))}
            {top(3, tt("ce_card_way", "Route and Truck"), <MapPin className="h-3.5 w-3.5" />, "border-t-blue-600", facts([[tt("route", "Route"), [o.loading_country_name, ...((o.intermediate_stages ?? []) as any[]).map((s) => s.countryName), o.receiving_country_name].filter(Boolean).join(" → ")], [tt("ce_place", "Customs Place"), [w.place, [w.from, w.to].filter(Boolean).join(" → ")].filter(Boolean).join(", ")], [tt("truck", "Truck"), truck.length > 0 && truck.map((x) => <span key={x} className="block">{x}</span>)], [tt("ce_container", "Container No."), c.containerNo], [tt("ce_seal", "Seal No."), c.sealNo], [tt("ce_bl", "BL / Waybill No."), c.blNo || c.waybillNo]]))}
            {top(4, tt("jr_goods_col", "Goods"), <Boxes className="h-3.5 w-3.5" />, "border-t-amber-500", <><ul className="m-0 mb-2 list-none space-y-1 p-0 text-xs">{goodsOf(o).length ? goodsOf(o).map((g, i) => <li key={i} className="flex justify-between gap-3"><span className="min-w-0 break-words font-semibold">{g.goodsName}</span><span className="shrink-0 text-slate-600 dark:text-slate-300">{Number(g.quantity).toLocaleString("en-US")} {g.unit}</span></li>) : <li className="text-slate-500">{tt("no_goods_yet", "No goods added yet")}</li>}</ul>{weightOf(o) > 0 && facts([[tt("total_gross_weight_col", "Total Gross Weight"), `${weightOf(o).toLocaleString("en-US")} kg`]])}</>)}
          </div>
            <section className={`${card} p-3.5`}><h3 className="m-0 mb-2.5 text-xs font-bold">{tt("cn_title", "Customs numbers")}</h3><CustomsNumbersTable lang={lang} numbers={draft.name && draft.no.trim() ? [...numbers, draft] : numbers} /></section>
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
              {([[tt("ce_group_declaration", "Declaration"), "declaration"], [wayName, "way"], [tt("ce_group_charges", "Duty and Charges"), "charges"]] as const).map(([name, group]) => <section key={group} className={`${card} p-3.5`}><h3 className="m-0 mb-2.5 text-xs font-bold">{name}</h3>{facts(said(group).length ? said(group) : [["—", " "]])}{group === "charges" && <p className="m-0 mt-2 flex justify-between border-t border-slate-200 pt-2 text-xs font-bold dark:border-slate-700"><span>{tt("total", "Total")}</span><bdi dir="ltr">{money(total)} {values.currency}</bdi></p>}</section>)}
            </div>
          </div>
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
