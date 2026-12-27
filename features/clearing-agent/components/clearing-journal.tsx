"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, BookOpen, ChevronDown, Eye, FolderOpen, Landmark, MoreVertical, Radio, X } from "lucide-react";
import { demoNewBtn } from "@/components/design/demo-kit";
import { ClearingBand } from "@/features/clearing-agent/components/clearing-band";
import { SendToCustomsForm } from "@/features/clearing-agent/components/customs-form-select";
import { JournalTable, LevelTabs, Tip, useLevel } from "@/features/clearing-agent/components/journal-table";
import { billKindName } from "@/features/clearing-agent/components/order-bill-form";
import { clock, kg, num, orderCells, orderHeads, orderRow, orderText, placeOfOrder, uniq, type Order, type OrderRow } from "@/features/clearing-agent/components/order-cells";
import { OrderPaper } from "@/features/clearing-agent/components/order-paper";
import { afterClosing } from "@/features/clearing-agent/components/paper-view";
import { EventText, stageWords } from "@/features/clearing-agent/components/order-stage-words";
import { KpiCards3 } from "@/components/ui/kpi-cards3";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useBranchUserContext } from "@/lib/hooks/use-branch-user-context";
import { apiGet } from "@/lib/api/client";
import { officePlaces } from "@/lib/clearing/office-work";
import { orderBills } from "@/lib/clearing/order-expense-bills";
import { orderEvents, phaseOf, type Phase } from "@/lib/clearing/order-stages";
import { t } from "@/lib/i18n/ui";

const REFRESH = 15_000;
const phaseIn = (r: OrderRow): Phase => phaseOf(r.stages);
const countriesOf = (o: Order) => uniq([o.loading_country_name, ...((o.intermediate_stages ?? []) as any[]).map((s) => s.countryName), o.receiving_country_name]);
const branchesOf = (o: Order) => uniq([o.branch_name, ...officePlaces(o).filter((p) => p.needed && !p.external).map((p) => p.branchName), ...Object.values((o.sent_to ?? {}) as Record<string, any>).map((x) => x?.branchName)]);

/**
 * All clearing work in one table. "transfer" is the Customer Order Transfer page: loading, receiving, goods, weights and where the order is.
 * "journal" is the Clearing Journal: the same orders by their serials for the super admin, the country and the branch.
 * The list reads itself again, so a step done by another user appears here without pressing anything.
 */
export function ClearingJournal({ lang, view, onTransfer }: { lang: string; view: "transfer" | "journal"; /** opens the transfer window of an order */ onTransfer?: (orderId: string) => void }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}`, f);
  const [orders, setOrders] = useState<Order[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [find, setFind] = useState("");
  const [only, setOnly] = useState<{ phase?: Phase; unit?: string; country?: string; branch?: string }>({});
  const [open, setOpen] = useState(""), router = useRouter(), { levels, level, setLevel } = useLevel(useBranchUserContext().context);
  const [customs, setCustoms] = useState("");
  const [feed, setFeed] = useState(false);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [readAt, setReadAt] = useState<Date | null>(null);
  const known = useRef<Set<string> | null>(null);
  const load = useCallback(async () => {
    try {
      const res = await apiGet<any>("/api/erp/clearing-agent/customer-order"), list: Order[] = Array.isArray(res) ? res : res?.data ?? [];
      const ids = list.flatMap(orderEvents).map((e) => e.id);
      if (known.current) { const news = ids.filter((i) => !known.current!.has(i)); if (news.length) { setFresh(new Set(news)); setTimeout(() => setFresh(new Set()), 9000); } }
      known.current = new Set(ids);
      setOrders(list); setState("ready"); setReadAt(new Date());
    } catch { setState((s) => (s === "ready" ? s : "failed")); }
  }, []);
  useEffect(() => {
    void load();
    const again = () => { if (document.visibilityState === "visible") void load(); };
    const timer = setInterval(again, REFRESH);
    document.addEventListener("visibilitychange", again);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", again); };
  }, [load]);

  const all = useMemo(() => orders.map(orderRow), [orders]);
  const events = useMemo(() => orders.flatMap(orderEvents).sort((a, b) => b.at.localeCompare(a.at)), [orders]);
  const holder = (r: OrderRow) => (!r.now ? "" : r.now.whoKind === "office" ? tt("jr_other_office", "Other office") : r.now.whoKind === "carrier" ? tt("jr_on_way", "On the way") : r.now.where || tt("jr_not_sent", "Not sent to anyone"));
  const words = find.trim().toLowerCase();
  const rows = all.filter((r) => (!only.phase || phaseIn(r) === only.phase) && (!only.unit || r.goods.some((g) => String(g.unit).toUpperCase() === only.unit)) && (!only.country || countriesOf(r.o).includes(only.country)) && (!only.branch || (view === "transfer" ? holder(r) === only.branch : branchesOf(r.o).includes(only.branch)))
    && (!words || orderText(r).includes(words)));

  const pick = (on: boolean, label: string, press: () => void) => <button type="button" aria-pressed={on} onClick={press} className={`text-start font-semibold hover:underline ${on ? "text-blue-700 underline dark:text-blue-300" : ""}`}>{label}</button>;
  const phases: Array<[Phase, string]> = [["truck", tt("jr_truck", "Truck and loading")], ["goods", tt("jr_goods", "Goods entry")], ["customs", tt("jr_in_customs", "In customs")], ["way", tt("jr_on_way", "On the way")], ["delivered", tt("jr_delivered", "Delivered")]];
  const tally = (names: string[]) => [...names.reduce((m, n) => m.set(n, (m.get(n) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const unitSum = [...all.flatMap((r) => r.goods).reduce<Map<string, number>>((m, g) => { const u = String(g.unit || "").toUpperCase(); return u ? m.set(u, (m.get(u) ?? 0) + num(g.quantity)) : m; }, new Map<string, number>())];
  const total = (f: (r: OrderRow) => number) => all.reduce((n, r) => n + f(r), 0);
  const same = <K extends keyof typeof only>(k: K, v: (typeof only)[K]) => () => setOnly({ ...only, [k]: only[k] === v ? undefined : v });
  const statusRows = phases.map(([p, name]) => [pick(only.phase === p, name, same("phase", p)), all.filter((r) => phaseIn(r) === p).length] as [ReactNode, ReactNode]);
  const cards = view === "transfer" ? [
    { title: tt("jr_by_status", "By Status"), sub: tt("jr_by_status_sub", "Where the orders are now"), value: `${all.length} ${tt("jr_orders", "orders")}`, rows: statusRows },
    { title: tt("jr_by_qty", "By Quantity"), sub: tt("jr_by_qty_sub", "All goods of these orders"), value: kg(total((r) => r.gross)), rows: [...unitSum.map(([u, n]) => [pick(only.unit === u, u, same("unit", u)), n.toLocaleString("en-US")] as [ReactNode, ReactNode]), [tt("jr_net", "Net weight"), kg(total((r) => r.net))] as [ReactNode, ReactNode]] },
    { title: tt("jr_by_branch", "By Branch"), sub: tt("jr_by_branch_sub", "Who has the work now"), value: `${all.filter((r) => r.now).length} ${tt("jr_open_orders", "open")}`, rows: tally(all.filter((r) => r.now).map(holder)).map(([b, n]) => [pick(only.branch === b, b, same("branch", b)), n] as [ReactNode, ReactNode]) }
  ] : [
    { title: tt("card_super", "Super Admin"), sub: tt("card_super_sub", "All countries and branches"), value: `${all.length} ${tt("jr_orders", "orders")}`, rows: statusRows },
    { title: tt("card_country", "Country Admin"), sub: only.country || tt("jr_country_sub", "Orders that pass each country"), value: `${uniq(all.flatMap((r) => countriesOf(r.o))).length} ${tt("jr_countries", "countries")}`, rows: tally(all.flatMap((r) => countriesOf(r.o))).map(([c, n]) => [pick(only.country === c, c, same("country", c)), n] as [ReactNode, ReactNode]) },
    { title: tt("jr_branch_admin", "Branch Admin"), sub: only.branch || tt("jr_branch_sub", "Orders with work at each branch"), value: `${uniq(all.flatMap((r) => branchesOf(r.o))).length} ${tt("jr_branches", "branches")}`, rows: tally(all.flatMap((r) => branchesOf(r.o))).map(([b, n]) => [pick(only.branch === b, b, same("branch", b)), n] as [ReactNode, ReactNode]) }
  ];

  const card = "overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900", latest = events[0], current = open ? orders.find((o) => o.id === open) : undefined;
  const bills = (o: Order) => { const l = orderBills(o).filter((b) => b.serials), n = l.filter((b) => b.status === "posted").length; return l.length ? <Tip className="font-bold" title={tt("bills_of_order", "Bills of This Order")} rows={l.map((b) => [billKindName(lang, b.type, b.hired), b.status === "posted" ? tt("st_posted", "Posted") : b.status === "with_admin" ? tt("tab_admin", "In Roznamcha, not posted") : Number(b.amount) > 0 ? tt("not_sent", "Not transferred") : tt("amount_not_written", "Amount not written")] as [string, ReactNode])}><span className={n === l.length ? "text-emerald-700 dark:text-emerald-300" : n || l.some((b) => Number(b.amount) > 0) ? "text-amber-800 dark:text-amber-300" : "text-rose-700 dark:text-rose-300"}>{tt("n_of_m", "{n} of {m}").replace("{n}", String(n)).replace("{m}", String(l.length))}</span></Tip> : "—"; };
  const heads = view === "transfer" ? orderHeads(lang, level === "branch") : orderHeads(lang, level === "branch").map((h, i, l) => (i === l.length - 1 ? { ...h, sub: tt("jr_bills_posted", "Bills Posted") } : h));
  return (
    <div data-no-hover-title className="space-y-3 text-slate-900 dark:text-white" data-testid={`clearing-${view}`}>
      <ClearingBand lang={lang} title={view === "transfer" ? tt("jr_transfer_title", "Customer Order Transfer") : tt("jr_title", "Clearing Journal")} icon={view === "transfer" ? <ArrowRightLeft /> : <BookOpen />} search={find} onSearch={setFind} searchPlaceholder={tt("jr_find", "Search order, customer, goods, truck or serial")} onRefresh={() => void load()} printId="clearing-journal-table">
        <Link href="/dashboard/clearing-agent/customer-order" className={demoNewBtn}>{tt("jr_new", "+ New Order")}</Link>
      </ClearingBand>

      {state === "ready" && all.length > 0 && <KpiCards3 cards={cards} />}

      {latest && (
        <section className={card} data-testid="live-line">
          <button type="button" aria-expanded={feed} onClick={() => setFeed(!feed)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-start text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50">
            <span className="flex shrink-0 items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300"><Radio className="h-4 w-4" />{tt("jr_live", "Live")}</span>
            <span key={latest.id} className="min-w-0 flex-1 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1" aria-live="polite"><span className="font-mono font-bold text-blue-800 dark:text-blue-300" dir="ltr">{latest.orderNo}</span> <EventText lang={lang} e={latest} /><span className="text-slate-600 dark:text-slate-400"> {[latest.by, clock(latest.at)].filter(Boolean).join(", ")}</span></span>
            {readAt && <span className="hidden shrink-0 text-slate-500 md:inline">{tt("jr_read_at", "Updated {time}").replace("{time}", readAt.toLocaleTimeString("en-GB"))}</span>}
            <span className="flex shrink-0 items-center gap-1 font-bold text-blue-700 dark:text-blue-300">{tt("jr_messages", "Messages")} ({events.length})<ChevronDown className={`h-4 w-4 transition-transform ${feed ? "rotate-180" : ""}`} /></span>
          </button>
          {feed && <ol className="m-0 max-h-72 list-none overflow-y-auto border-t border-slate-200 p-0 text-xs dark:border-slate-800" data-testid="live-feed">{events.slice(0, 60).map((e) => (
            <li key={e.id} className={`flex flex-wrap gap-x-3 gap-y-0.5 border-b border-slate-100 px-3.5 py-2 last:border-0 dark:border-slate-800 ${fresh.has(e.id) ? "bg-emerald-50 dark:bg-emerald-950/40" : ""}`}>
              <span className="w-28 shrink-0 text-slate-600 dark:text-slate-400">{clock(e.at)}</span>
              <button type="button" dir="ltr" onClick={() => { setFind(""); setOnly({}); setOpen(e.orderId); }} className="shrink-0 font-mono font-bold text-blue-800 hover:underline dark:text-blue-300">{e.orderNo}</button>
              <span className="min-w-[200px] flex-1"><EventText lang={lang} e={e} /></span><span className="text-slate-600 dark:text-slate-400">{e.by}</span>
            </li>))}</ol>}
        </section>
      )}

      {Object.values(only).some(Boolean) && <button type="button" onClick={() => setOnly({})} className="flex items-center gap-1 text-xs font-bold text-blue-700 hover:underline dark:text-blue-300"><X className="h-3.5 w-3.5" />{tt("jr_show_all", "Show all orders")}</button>}

      {state !== "ready" ? <p className={`${card} m-0 p-8 text-center text-xs text-slate-500`}>{state === "failed" ? tt("jr_failed", "The orders could not be read. Press Refresh.") : tt("reading", "Reading...")}</p>
        : !rows.length ? <p className={`${card} m-0 p-8 text-center text-xs text-slate-500`}>{all.length ? tt("jr_no_match", "No order matches.") : tt("jr_empty", "No order yet. Save a customer order and it comes here.")}</p> : (
          <JournalTable lang={lang} id="clearing-journal-table" title={view === "transfer" ? tt("jr_transfer_title", "Customer Order Transfer") : tt("jr_title", "Clearing Journal")} heads={heads} rows={rows} keyOf={(r) => r.o.id} tone={(r) => r.tone} place={(r) => placeOfOrder(lang, r.o)} level={level} bar={<LevelTabs lang={lang} levels={levels} level={level} onLevel={setLevel} />}
            cells={(r) => { const l = orderCells(lang, r, level === "branch"); return view === "journal" ? [...l.slice(0, -1), <span key="next" className="block whitespace-nowrap">{l.at(-1)}<span className="block text-[10.5px]">{tt("band_bill", "Bill")}: {bills(r.o)}</span></span>] : l; }} onOpen={(r) => setOpen(r.o.id)} menu={(r) => <RowMenu lang={lang} o={r.o} onView={() => setOpen(r.o.id)} onTransfer={onTransfer} onCustoms={() => setCustoms(r.o.id)} />}
            foot={<span className="flex flex-wrap justify-between gap-3"><span>{rows.length} {tt("jr_orders", "orders")}</span><span>{tt("jr_gross", "Gross")}: {kg(rows.reduce((n, r) => n + r.gross, 0))}, {tt("jr_net_col", "Net")}: {kg(rows.reduce((n, r) => n + r.net, 0))}</span></span>} />
        )}
      {current && <OrderPaper lang={lang} order={current} onClose={() => setOpen("")} onSaved={load} onEdit={() => { setOpen(""); afterClosing(() => router.push(`/dashboard/clearing-agent/customer-order?id=${current.id}` as never)); }} onCustoms={() => setCustoms(current.id)} onTransfer={onTransfer ? () => { setOpen(""); afterClosing(() => onTransfer(current.id)); } : undefined} />}
      {customs && orders.some((o) => o.id === customs) && <SendToCustomsForm lang={lang} order={orders.find((o) => o.id === customs)!} onClose={() => setCustoms("")} onSent={load} />}
    </div>
  );
}

function RowMenu({ lang, o, onView, onTransfer, onCustoms }: { lang: string; o: Order; onView: () => void; onCustoms: () => void; onTransfer?: (id: string) => void }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}`, f), [open, setOpen] = useState(false), item = "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-semibold hover:bg-slate-100 dark:hover:bg-slate-800";
  return <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><button type="button" aria-label={`${tt("more", "More")}, ${o.order_no}`} className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><MoreVertical className="h-4 w-4" /></button></PopoverTrigger>
    <PopoverContent align="end" className="w-56 p-1.5 text-xs text-slate-900 dark:text-white">
      <button type="button" className={item} onClick={() => { setOpen(false); onView(); }}><Eye className="h-4 w-4 text-slate-500" />{tt("view_word", "View")}</button>
      <Link href={`/dashboard/clearing-agent/customer-order?id=${o.id}` as never} className={item}><FolderOpen className="h-4 w-4 text-slate-500" />{tt("jr_open_order", "Open order")}</Link>
      <button type="button" data-testid="to-customs-form" className={item} onClick={() => { setOpen(false); onCustoms(); }}><Landmark className="h-4 w-4 text-slate-500" />{tt("cf_send_menu", "Transfer to customs form")}</button>
      {onTransfer && <button type="button" className={item} onClick={() => { setOpen(false); onTransfer(o.id); }}><ArrowRightLeft className="h-4 w-4 text-slate-500" />{tt("jr_transfer", "Transfer")}</button>}
    </PopoverContent></Popover>;
}

