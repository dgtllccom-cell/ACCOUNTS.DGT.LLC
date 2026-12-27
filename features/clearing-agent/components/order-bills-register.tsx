"use client";

import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ClipboardList, Coins, Eye, FolderOpen, Landmark, MoreVertical, Pencil, Phone, Printer, Receipt, Settings2, Truck, User, Warehouse, X } from "lucide-react";
import { demoTabClass } from "@/components/design/demo-kit";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchSelect } from "@/components/ui/search-select";
import { BillLevelCards } from "@/features/clearing-agent/components/bill-level-cards";
import { BillLevelReport, type ReportNeed } from "@/features/clearing-agent/components/bill-level-report";
import { ClearingBand } from "@/features/clearing-agent/components/clearing-band";
import { BillSerials, billMoney, billWork } from "@/features/clearing-agent/components/customer-order-expense-bills";
import { OrderBillForm, accountsOfBranch, billKindName, canPostBills, readBranches, when, type ExpenseAccounts, type ExpenseBranch } from "@/features/clearing-agent/components/order-bill-form";
import { apiGet, apiPut } from "@/lib/api/client";
import { billEditable, billSteps, billTotals, bookOf, invoiceOf, orderBills, type BillAccount, type BillBook, type BillStep, type OrderBillKind, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { billLevelOf, type BillLevel } from "@/lib/clearing/bill-roles";
import { partsWithTruck } from "@/lib/clearing/transport-plan";
import { useBranchUserContext } from "@/lib/hooks/use-branch-user-context";
import { openGeneralBillPrint, openOrderBillPrint } from "@/lib/reports/order-bill-print";
import { Cell } from "@/features/clearing-agent/components/clearing-band";
import { t } from "@/lib/i18n/ui";

type Order = Record<string, any> & { id: string };
type Item = { order: Order; bill: OrderExpenseBill };
type Need = "" | BillStep["key"] | "with_admin" | "done";
const money = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const totals = (bills: OrderExpenseBill[]) => billTotals(bills).map(([c, v]) => `${money(v)} ${c}`).join(" + ");
const day = (v: unknown) => { const d = new Date(String(v || "")); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); };
const written = (b: OrderExpenseBill) => Number(b.amount) > 0;
const routeOf = (o: Order) => [o.loading_country_name, ...((o.intermediate_stages || []) as any[]).map((x) => x.countryName), o.receiving_country_name].filter(Boolean).join(" → ");
/** a bill that has no branch yet still belongs to the country its work is in */
const countryOf = ({ order: o, bill: b }: Item) => b.countryName || (b.type === "customs" && b.place) || o.loading_country_name || "";
const branchOf = ({ order: o, bill: b }: Item) => b.branchName || (b.partyKind === "branch" ? b.partyName : "") || o.branch_name || "";
/** the step a bill waits at */
const needOf = (b: OrderExpenseBill): Exclude<Need, ""> => (b.status === "posted" ? "done" : b.status === "with_admin" ? "with_admin" : !written(b) ? "amount" : !b.debit || !b.credit ? "accounts" : "sent");

export const BILL_BOOKS: Array<{ id: BillBook; href: string; key: string; name: string; icon: typeof Receipt }> = [
  { id: "general", href: "/dashboard/clearing-agent/general-expenses", key: "general_expenses", name: "General Expenses", icon: ClipboardList },
  { id: "invoice", href: "/dashboard/clearing-agent/customer-bill", key: "book_invoice", name: "Customer Bills", icon: Receipt },
  { id: "customer", href: "/dashboard/clearing-agent/customer-expenses", key: "tab_customer", name: "Customer Expenses Bills", icon: User },
  { id: "customs", href: "/dashboard/clearing-agent/customs-expenses", key: "tab_customs", name: "Custom Bills", icon: Landmark },
  { id: "truck", href: "/dashboard/clearing-agent/truck-expenses", key: "tab_truck", name: "Truck Expenses Bills", icon: Truck },
  { id: "freight", href: "/dashboard/clearing-agent/truck-freight-bill", key: "tab_freight", name: "Truck Freight / Rent Bills", icon: Truck },
  { id: "warehouse", href: "/dashboard/clearing-agent/warehouse-expenses", key: "tab_warehouse", name: "Warehouse Expenses Bills", icon: Warehouse },
  { id: "other", href: "/dashboard/clearing-agent/other-expenses", key: "tab_other", name: "Other Expenses Bills", icon: Coins }
];

/** A small list that opens only when it is pressed, so a row carries no buttons. */
function Drop({ label, trigger, className, children }: { label: string; trigger: ReactNode; className: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><button type="button" aria-label={label} title={label} className={className}>{trigger}</button></PopoverTrigger>
      <PopoverContent align="end" className="w-60 max-w-[calc(100vw-16px)] p-1.5 text-xs text-slate-900 dark:text-white">{children(() => setOpen(false))}</PopoverContent>
    </Popover>
  );
}
const item = "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-semibold hover:bg-slate-100 dark:hover:bg-slate-800";
const dots = "grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800";
const RED = "text-rose-700 dark:text-rose-300", GREEN = "text-emerald-700 dark:text-emerald-300", AMBER = "text-amber-700 dark:text-amber-300";
const soft = "mt-0.5 block text-slate-600 dark:text-slate-400";
const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold";

/** The bill pages of Shipping & Clearing in one design. "general" has one line per order with all its bills; every other book has one line per bill. What is still open is red, what is finished is green. */
export function OrderBillsRegister({ lang, book = "general", openBill, entriesHref }: { lang: string; book?: BillBook; /** the page of the same kind of bill entered without an order */ entriesHref?: string; /** "orderId|billKey" of a task's link */ openBill?: string | null }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const me = useBranchUserContext().context, admin = canPostBills(me), router = useRouter();
  /** each login starts with its own report and may go down, never up */
  const mine = billLevelOf(me), levels: BillLevel[] = mine === "super" ? ["super", "country", "branch"] : mine === "country" ? ["country", "branch"] : ["branch"];
  const [chosen, setLevel] = useState<BillLevel | null>(null), level = chosen && levels.includes(chosen) ? chosen : mine;
  const [orders, setOrders] = useState<Order[]>([]);
  const [find, setFind] = useState("");
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [open, setOpen] = useState<{ order: string; key: string; view?: boolean } | null>(null);
  const [more, setMore] = useState("");
  const [setup, setSetup] = useState(false);
  const [only, setOnly] = useState<{ need: Need; country: string; branch: string }>({ need: "", country: "", branch: "" });
  const load = useCallback(async () => {
    try { const res = await apiGet<Order[] | { data?: Order[] }>("/api/erp/clearing-agent/customer-order"), list = Array.isArray(res) ? res : res?.data; setOrders(Array.isArray(list) ? list : []); setState("ready"); } catch { setState("failed"); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (openBill) { const at = openBill.indexOf("|"); setOpen({ order: openBill.slice(0, at), key: openBill.slice(at + 1) }); } }, [openBill]);

  // bills are made when an order is saved; one that has no serial yet is not a bill
  const billsOf = (o: Order, of: BillBook): OrderExpenseBill[] => (of === "invoice" ? [invoiceOf(o)].filter((b): b is OrderExpenseBill => !!b?.serials) : orderBills(o).filter((b) => b.serials && (of === "general" || bookOf(b) === of)));
  const itemsOf = (of: BillBook): Item[] => orders.flatMap((order) => billsOf(order, of).map((bill) => ({ order, bill })));
  const here = BILL_BOOKS.find((b) => b.id === book)!, HereIcon = here.icon, general = book === "general";
  const all = itemsOf(book), words = find.trim().toLowerCase();
  const text = (o: Order, bills: OrderExpenseBill[]) => [o.order_no, o.customer_name, o.customer_phone, o.truck_number, routeOf(o), ...bills.flatMap((b) => [b.partyName, b.userName, b.accountNo, b.voucherNo, b.place, b.debit?.name, b.credit?.name, ...Object.values(b.serials ?? {})])].join(" ").toLowerCase();
  const stack = (l: OrderExpenseBill[]) => billTotals(l).map(([c, v]) => <span key={c} className="block whitespace-nowrap">{money(v)} {c}</span>);
  const none = tt("no_branch_yet", "No branch yet");
  const fits = (x: Item) => (!only.need || needOf(x.bill) === only.need) && (!only.country || (countryOf(x) || none) === only.country) && (!only.branch || (branchOf(x) || none) === only.branch);
  const rows = all.filter((x) => fits(x) && (!words || text(x.order, [x.bill]).includes(words)));
  const lines = orders.map((order) => ({ order, bills: billsOf(order, "general") })).filter(({ order, bills }) => bills.some((bill) => fits({ order, bill })) && (!words || text(order, bills).includes(words)));
  const flip = <K extends keyof typeof only>(k: K, v: (typeof only)[K]) => () => setOnly({ ...only, [k]: only[k] === v ? "" : v });

  const count = (n: number) => `${n} ${n === 1 ? tt("bill_one", "bill") : tt("bill_many", "bills")}`;
  const ofM = (n: number, m: number) => tt("n_of_m", "{n} of {m}").replace("{n}", String(n)).replace("{m}", String(m));
  const posted = (l: Item[]) => l.filter((x) => x.bill.status === "posted").length;
  const needs: Array<[Exclude<Need, "">, string, string]> = [["amount", tt("amount_not_written", "Amount not written"), RED], ["accounts", tt("accounts_open", "DR / CR not chosen"), RED], ["sent", tt("not_sent", "Not transferred"), RED], ["with_admin", tt("tab_admin", "In Roznamcha, not posted"), AMBER], ["done", tt("st_posted", "Posted"), GREEN]];
  const groups = (of: (x: Item) => string, from: Item[]) => [...from.reduce((m, x) => m.set(of(x) || none, [...(m.get(of(x) || none) ?? []), x]), new Map<string, Item[]>())].sort((a, b) => b[1].length - a[1].length);
  const inCountry = all.filter((x) => !only.country || (countryOf(x) || none) === only.country);
  const shareOf = (l: Item[]) => ({ posted: posted(l), waiting: l.filter((x) => x.bill.status === "with_admin").length, open: l.filter((x) => x.bill.status !== "posted" && x.bill.status !== "with_admin").length });
  const sumsOf = (l: Item[]) => billTotals(l.map((x) => x.bill)).map(([c, v]) => `${money(v)} ${c}`);
  const levelRows = (of: (x: Item) => string, from: Item[]) => groups(of, from).map(([name, l]) => ({ id: name, name, sums: sumsOf(l), share: shareOf(l) }));


  const card = "overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900", th = "whitespace-nowrap px-3 py-2.5 !text-start font-semibold", td = "px-3 py-3 align-top";
  // the bill the customer pays has its own form and posting
  const openForm = (o: Order, b: OrderExpenseBill) => (b.billId ? router.push(`/dashboard/clearing-agent/customer-bill?id=${b.billId}&mode=edit` as never) : setOpen({ order: o.id, key: b.key }));
  const account = (a?: BillAccount | null) => (a ? <><b>{a.name}</b><span className={`${soft} font-mono`} dir="ltr">{a.code}</span></> : <b className={RED}>{tt("not_chosen", "Not chosen")}</b>);
  const side = (name: "DR" | "CR", a?: BillAccount | null) => <span className="flex gap-2 py-0.5"><b className={`w-5 shrink-0 ${name === "DR" ? "text-blue-700 dark:text-blue-300" : GREEN}`}>{name}</b>{a ? <span className="min-w-0 font-semibold">{a.name}</span> : <b className={RED}>{tt("not_chosen", "Not chosen")}</b>}</span>;
  const sum = (b: OrderExpenseBill) => (written(b) ? <b>{billMoney(b)}</b> : <b className={RED}>{tt("not_written", "Not written")}</b>);
  const customer = (o: Order) => <><b>{o.customer_name || "—"}</b>{o.customer_phone && <a href={`tel:${o.customer_phone}`} dir="ltr" onClick={(e) => e.stopPropagation()} className="mt-0.5 flex w-fit items-center gap-1 text-slate-600 hover:text-blue-700 dark:text-slate-400"><Phone className="h-3 w-3" />{o.customer_phone}</a>}</>;
  const orderCell = (o: Order) => <><b className="whitespace-nowrap font-mono" dir="ltr">{o.order_no}</b><span className={soft}>{routeOf(o)}</span></>;
  const forWhom = (o: Order, b: OrderExpenseBill) => {
    if (b.type === "truck") { const no = b.key.slice(6), c = partsWithTruck(o).find((p) => String(p.carrier.truckNumber).trim().toLowerCase() === no)?.carrier; return <><b>{c?.truckNumber || no}</b><span className={soft}>{[c?.driverName, c?.company].filter(Boolean).join(", ")}</span>{c?.driverMobile && <span className={soft} dir="ltr">{c.driverMobile}</span>}</>; }
    return <><b>{[b.partyName, b.userName || b.accountNo].filter(Boolean).join(", ")}</b><span className={soft}>{billWork(lang, b)}</span></>;
  };
  const pill = (tone: "red" | "amber" | "green", label: string) => <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 font-bold ${{ red: "bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200", amber: "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200", green: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" }[tone]}`}>{label}</span>;
  const stepNow = (b: OrderExpenseBill) => { const n = needOf(b); return n === "done" ? pill("green", tt("bill_complete", "Complete")) : pill(n === "with_admin" ? "amber" : "red", b.status === "returned" ? tt("st_returned", "Returned") : needs.find(([id]) => id === n)![1]); };
  const strip = (b: OrderExpenseBill) => { const s = billSteps(b), n = s.filter((x) => x.done).length; return <><span className="block whitespace-nowrap">{stepNow(b)}</span><span className="mt-1.5 flex items-center gap-2"><span className="flex w-20 gap-0.5" aria-hidden="true">{s.map((x) => <i key={x.key} className={`h-1.5 flex-1 rounded-full ${x.done ? "bg-emerald-600" : "bg-rose-500"}`} />)}</span><span className="whitespace-nowrap text-slate-600 dark:text-slate-400">{ofM(n, s.length)}</span></span></>; };
  const menu = (o: Order, b?: OrderExpenseBill) => { const id = o.id + (b?.key ?? ""); return (
    <Drop label={`${tt("more", "More")}, ${b?.serials?.entry ?? o.order_no}`} className={dots} trigger={<MoreVertical className="h-4 w-4" />}>{(close) => <>
      {b && <button type="button" data-testid="open-bill" className={item} onClick={() => { close(); openForm(o, b); }}>{billEditable(b) ? <><Pencil className="h-4 w-4 text-slate-500" />{written(b) ? tt("edit_bill", "Edit bill") : tt("enter_bill", "Enter the bill")}</> : <><FolderOpen className="h-4 w-4 text-slate-500" />{tt("open_bill", "Open bill")}</>}</button>}
      {b && !b.billId && billEditable(b) && written(b) && <button type="button" data-testid="menu-view" className={item} onClick={() => { close(); setOpen({ order: o.id, key: b.key, view: true }); }}><Eye className="h-4 w-4 text-slate-500" />{tt("view_transfer", "View and transfer")}</button>}
      {(!b || !general) && <button type="button" className={item} onClick={() => { close(); setMore(more === id ? "" : id); }}><ClipboardList className="h-4 w-4 text-slate-500" />{b ? tt("full_details", "Full details") : tt("show_bills_of", "Bills of this order")}</button>}
      <button type="button" className={item} onClick={() => { close(); void (b ? openOrderBillPrint({ lang: lang as never, order: o, bill: b }) : openGeneralBillPrint({ lang: lang as never, order: o })); }}><Printer className="h-4 w-4 text-slate-500" />{tt("print_or_pdf", "Print / PDF")}</button>
    </>}</Drop>); };
  const heads = general ? [tt("order_no", "Order No."), tt("customer", "Customer"), tt("customer_exp", "Customer Exp."), tt("custom_exp", "Custom"), tt("truck", "Truck"), tt("freight_exp", "Freight / Rent"), tt("bill_warehouse", "Warehouse"), tt("other_exp", "Other"), tt("total", "Total"), tt("bill_steps", "Bills posted")]
    : [tt("bill_no", "Bill No."), tt("order_no", "Order No."), tt("customer", "Customer"), ...(book === "invoice" || book === "customer" ? [] : [book === "truck" || book === "freight" ? tt("truck", "Truck") : tt("bill_for", "Bill For")]), tt("dr_account", "DR Account"), tt("cr_account", "CR Account"), tt("amount", "Amount"), ...(book === "invoice" ? [tt("order_cost", "Order Expenses")] : []), tt("step", "Step")];
  const kinds: Array<Exclude<BillBook, "general" | "invoice">> = ["customer", "customs", "truck", "freight", "warehouse", "other"];
  const cell = (bills: OrderExpenseBill[]) => { if (!bills.length) return <span className="text-slate-400">—</span>; const n = bills.filter((b) => b.status === "posted").length; return <><b className="whitespace-nowrap">{totals(bills) ? stack(bills) : count(bills.length)}</b><span className={`mt-0.5 block whitespace-nowrap font-semibold ${n === bills.length ? GREEN : bills.every((b) => needOf(b) === "with_admin" || b.status === "posted") ? AMBER : RED}`}>{n === bills.length ? tt("st_posted", "Posted") : bills.length === 1 ? needs.find(([id]) => id === needOf(bills[0]))![1] : ofM(n, bills.length)}</span></>; };
  const current = open && orders.find((o) => o.id === open.order);
  const shown = general ? lines.length : rows.length;
  const rowClass = (on: boolean) => `cursor-pointer border-b border-slate-100 dark:border-slate-800 ${on ? "bg-blue-50/60 dark:bg-blue-950/30" : "hover:bg-slate-50 dark:hover:bg-slate-800/50"}`;

  return (
    <div data-no-hover-title className="space-y-3 text-slate-900 dark:text-white" data-testid="bills-register" data-book={book}>
      <ClearingBand lang={lang} title={tt(here.key, here.name)} icon={<HereIcon />} search={find} onSearch={setFind} searchPlaceholder={tt("find_bills_all", "Search customer, phone, order, truck, account or serial")} onRefresh={() => void load()} printId="clearing-bills-table"
        menu={[...(entriesHref ? [{ key: "entries", label: tt("hand_entries", "Bills entered by hand"), icon: <Pencil className="h-4 w-4" />, onSelect: () => router.push(entriesHref as never) }] : []), ...(admin ? [{ key: "expense-accounts", label: tt("expense_accounts", "Expense Accounts"), icon: <Settings2 className="h-4 w-4" />, onSelect: () => setSetup(!setup) }] : [])]}
        below={<nav aria-label={tt("bill_pages", "Bill pages")} className="flex w-full gap-0.5 overflow-x-auto [scrollbar-width:none]" data-testid="bill-books">{BILL_BOOKS.map((b) => { const l = b.id === "general" ? orders.filter((o) => billsOf(o, "general").length).length : itemsOf(b.id).length; return <Link key={b.id} href={b.href as never} aria-current={b.id === book ? "page" : undefined} className={`${demoTabClass(b.id === book)} shrink-0 whitespace-nowrap !px-2.5`}>{tt(b.key, b.name)}<span className={b.id === book ? "text-slate-600" : "text-blue-100"}>{l}</span></Link>; })}</nav>} />
      {setup && admin && <ExpenseAccountSetup lang={lang} />}
      {state === "ready" && all.length > 0 && <BillLevelCards lang={lang} sums={sumsOf(all)} share={shareOf(all)} countText={count} step={only.need} onStep={(id) => flip("need", id as Need)()}
        steps={needs.map(([id, name]) => ({ id, name, count: all.filter((x) => needOf(x.bill) === id).length, tone: id === "done" ? "posted" : id === "with_admin" ? "waiting" : "open" }))}
        countries={levelRows(countryOf, all)} country={only.country} onCountry={(n) => setOnly({ ...only, country: only.country === n ? "" : n, branch: "" })}
        branches={levelRows(branchOf, inCountry)} branch={only.branch} onBranch={(n) => flip("branch", n)()} branchSums={sumsOf(inCountry.filter((x) => (branchOf(x) || none) === only.branch))} />}
      {(only.need || only.country || only.branch) && <button type="button" onClick={() => setOnly({ need: "", country: "", branch: "" })} className="flex items-center gap-1 text-xs font-bold text-blue-700 hover:underline dark:text-blue-300"><X className="h-3.5 w-3.5" />{tt("show_all", "Show all")}</button>}

      {state !== "ready" || !shown ? <p className={`${card} m-0 p-8 text-center text-xs text-slate-500`}>{state === "failed" ? tt("bills_failed", "The bills could not be read. Press Refresh.") : state === "loading" ? tt("reading", "Reading...") : all.length ? tt("bills_no_match", "No bill matches this search.") : tt("bills_empty", "No bill yet. Save a customer order and its bills come here.")}</p> : (
        <section id="clearing-bills-table" className={card}>
          {levels.length > 1 && <div data-print-exclude role="tablist" aria-label={tt("lv_view", "Report")} className="flex flex-wrap items-center gap-1 border-b border-slate-200 p-2 dark:border-slate-800">{levels.map((l) => <button key={l} type="button" role="tab" data-testid={`level-${l}`} aria-selected={level === l} onClick={() => setLevel(l)} className={`h-9 rounded-lg px-3.5 text-xs font-bold ${level === l ? "bg-blue-700 text-white" : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"}`}>{{ super: tt("lv_super", "All countries"), country: tt("lv_country", "Branches of a country"), branch: tt("lv_branch", "Every bill") }[l]}</button>)}</div>}
          {level !== "branch" ? <BillLevelReport lang={lang} level={level} items={(general ? lines.flatMap((x) => x.bills.map((bill) => ({ order: x.order, bill }))).filter(fits) : rows).map((x) => ({ country: countryOf(x) || none, branch: branchOf(x) || none, kind: billKindName(lang, x.bill.type, x.bill.hired), need: needOf(x.bill) as ReportNeed, bill: x.bill }))}
            onPick={(p) => { setOnly({ need: p.need ?? "", country: p.country, branch: p.branch ?? "" }); setLevel(p.branch || p.need ? "branch" : "country"); }} /> : <div className="overflow-x-auto"><table className="w-full border-collapse text-xs" data-testid={general ? "general-table" : "bill-table"}>
          <thead className="border-b border-blue-100 bg-blue-50 text-indigo-950 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-200"><tr>{heads.map((h) => <th key={h} className={th}>{h}</th>)}<th data-print-exclude className={th}><span className="sr-only">{tt("more", "More")}</span></th></tr></thead>
          <tbody>{general ? lines.map(({ order: o, bills }) => { const on = more === o.id, n = bills.filter((b) => b.status === "posted").length; return (
            <Fragment key={o.id}>
              <tr data-testid="general-bill" onClick={() => setMore(on ? "" : o.id)} className={rowClass(on)}>
                <Cell className={`${td} min-w-[150px]`}><button type="button" data-print-text aria-expanded={on} dir="ltr" className="whitespace-nowrap font-mono font-bold text-blue-800 hover:underline dark:text-blue-300">{o.order_no}</button><span className={soft}>{day(o.order_date || o.created_at)}</span><span className={soft}>{routeOf(o)}</span></Cell>
                <Cell className={`${td} min-w-[150px]`}>{customer(o)}</Cell>
                {kinds.map((k) => <Cell key={k} className={td}>{cell(bills.filter((b) => bookOf(b) === k))}</Cell>)}
                <Cell className={`${td} whitespace-nowrap font-bold`}>{totals(bills) ? stack(bills) : "—"}</Cell>
                <Cell className={td}>{pill(n === bills.length ? "green" : "red", ofM(n, bills.length))}<span className="mt-1.5 flex w-20 gap-0.5" aria-hidden="true">{bills.map((b) => <i key={b.key} className={`h-1.5 flex-1 rounded-full ${b.status === "posted" ? "bg-emerald-600" : b.status === "with_admin" ? "bg-amber-500" : "bg-rose-500"}`} />)}</span></Cell>
                <Cell className={`${td} text-end`} data-print-exclude onClick={(e) => e.stopPropagation()}>{menu(o)}</Cell>
              </tr>
              {on && <tr data-print-exclude className="border-b border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/40"><td colSpan={heads.length + 1} className="p-4" data-testid="bill-details">
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white text-start dark:border-slate-800 dark:bg-slate-900"><table data-no-cards className="w-full border-collapse text-xs" data-testid="order-bills">
                  <thead className="border-b border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-300"><tr>{[tt("bill", "Bill"), tt("bill_for", "Bill For"), tt("dr_cr", "DR / CR"), tt("amount", "Amount"), tt("step", "Step")].map((h) => <th key={h} className={th}>{h}</th>)}<th className={th}><span className="sr-only">{tt("more", "More")}</span></th></tr></thead>
                  <tbody>{bills.map((b) => { const I = BILL_BOOKS.find((x) => x.id === bookOf(b))!.icon; return <tr key={b.key} data-testid="order-bill" onClick={() => openForm(o, b)} className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-blue-50/50 dark:border-slate-800 dark:hover:bg-slate-800/50">
                    <td className={`${td} w-px whitespace-nowrap`}><span className="flex items-start gap-2.5"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"><I className="h-4 w-4" /></span><span><b>{billKindName(lang, b.type, b.hired)}</b><span className={`${soft} font-mono`} dir="ltr">{b.serials!.entry}</span></span></span></td>
                    <td className={`${td} min-w-[180px]`}>{forWhom(o, b)}</td>
                    <td className={`${td} min-w-[200px]`}>{side("DR", b.debit)}{side("CR", b.credit)}</td>
                    <td className={`${td} w-px whitespace-nowrap`}>{sum(b)}</td><td className={`${td} w-px`}>{strip(b)}</td>
                    <td className={`${td} w-px`} onClick={(e) => e.stopPropagation()}>{menu(o, b)}</td></tr>; })}</tbody>
                </table></div></td></tr>}
            </Fragment>); }) : rows.map(({ order: o, bill: b }) => { const id = o.id + b.key, on = more === id; return (
            <Fragment key={id}>
              <tr data-testid="bill-row" onClick={() => setMore(on ? "" : id)} className={rowClass(on)}>
                <Cell className={td}><span className="flex items-start gap-2.5"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"><HereIcon className="h-4 w-4" /></span><span><button type="button" data-print-text aria-expanded={on} dir="ltr" className="whitespace-nowrap font-mono font-bold text-blue-800 hover:underline dark:text-blue-300">{b.serials!.entry}</button><span className={soft}>{day(b.date || o.created_at)}</span></span></span></Cell>
                <Cell className={`${td} min-w-[150px]`}>{orderCell(o)}</Cell><Cell className={`${td} min-w-[150px]`}>{customer(o)}</Cell>
                {book !== "invoice" && book !== "customer" && <Cell className={`${td} min-w-[150px]`}>{forWhom(o, b)}</Cell>}
                <Cell className={`${td} min-w-[120px]`}>{account(b.debit)}</Cell><Cell className={`${td} min-w-[120px]`}>{account(b.credit)}</Cell>
                <Cell className={`${td} whitespace-nowrap`}>{sum(b)}</Cell>
                {book === "invoice" && <Cell className={`${td} whitespace-nowrap`}>{totals(billsOf(o, "general")) ? stack(billsOf(o, "general")) : "—"}</Cell>}
                <Cell className={td}>{strip(b)}</Cell><Cell className={`${td} text-end`} data-print-exclude onClick={(e) => e.stopPropagation()}>{menu(o, b)}</Cell>
              </tr>
              {on && <tr data-print-exclude className="border-b border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/40"><td colSpan={heads.length + 1} className="p-0"><BillDetails lang={lang} order={o} bill={b} onOpen={() => openForm(o, b)} /></td></tr>}
            </Fragment>); })}</tbody>
          {!general && <tfoot><tr className="bg-blue-50 font-bold text-indigo-950 dark:bg-slate-800 dark:text-slate-200"><td colSpan={heads.length + 1} className="px-3 py-2.5"><span className="flex flex-wrap justify-between gap-3"><span>{count(rows.length)}</span><span>{tt("total", "Total")}: {totals(rows.map((r) => r.bill)) || "—"}</span></span></td></tr></tfoot>}
        </table></div>}</section>
      )}
      {current && open && <OrderBillForm key={open.order + open.key} lang={lang} order={current} billKey={open.key} startView={open.view} onClose={() => setOpen(null)} onBills={(expense_bills, customer_bill) => setOrders((list) => list.map((o) => (o.id === current.id ? { ...o, expense_bills, ...(customer_bill ? { customer_bill } : {}) } : o)))} />}
    </div>
  );
}

/** Everything about one bill under its line: the customer, the bill's numbers, its rows, and its steps with what is still open in red. */
function BillDetails({ lang, order: o, bill: b, onOpen }: { lang: string; order: Order; bill: OrderExpenseBill; onOpen: () => void }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const facts = (rows: Array<[string, ReactNode]>) => <dl className="m-0 space-y-1.5">{rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="shrink-0 text-slate-600 dark:text-slate-400">{k}</dt><dd className="m-0 min-w-0 break-words text-end font-semibold">{v}</dd></div>)}</dl>;
  const names: Record<BillStep["key"], [string, string]> = { amount: [tt("amount_written", "Amount written"), tt("write_amount", "Write the amount")], accounts: [tt("accounts_chosen", "DR and CR accounts chosen"), tt("choose_accounts", "Choose the DR and CR accounts")], sent: [tt("sent_admin", "Transferred to the Roznamcha"), tt("send_admin", "Transfer it to the Roznamcha")], posted: [tt("in_ledger", "Posted in the ledger"), tt("post_ledger", "Admin posts it in the ledger")] };
  const goods = ((o.goods_items || []) as any[]).filter((g) => String(g.goodsName || "").trim()), h = "m-0 mb-2.5 text-[13px] font-bold", box = "rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900";
  return (
    <div className="space-y-3 p-4 text-start text-xs" data-testid="bill-details">
      <div className="grid gap-3 lg:grid-cols-3">
        <section className={box}><h4 className={h}>{tt("customer", "Customer")}</h4>{facts([[tt("name", "Name"), o.customer_name], [tt("account_no", "Account No."), o.customer_account_no], [tt("company", "Company"), o.customer_company], [tt("phone", "Phone"), o.customer_phone && <a key="t" href={`tel:${o.customer_phone}`} dir="ltr" className="text-blue-700 hover:underline dark:text-blue-300">{o.customer_phone}</a>], [tt("email", "Email"), o.customer_email], [tt("address", "Address"), o.customer_address], [tt("route", "Route"), routeOf(o)], [tt("goods", "Goods"), goods.map((g) => `${g.goodsName}, ${Number(g.quantity).toLocaleString("en-US")} ${g.unit}`).join("; ")]])}</section>
        <section className={box}><h4 className={h}>{billKindName(lang, b.type, b.hired)}</h4>{b.serials && <BillSerials lang={lang} serials={b.serials} />}<div className="mt-2.5">{facts([[tt("booked_in", "Booked in Branch"), b.branchName], [tt("work", "Work"), billWork(lang, b)], [tt("voucher_no", "Voucher No."), b.voucherNo], [tt("remarks", "Remarks"), b.remarks]])}</div></section>
        <section className={box}><h4 className={h}>{tt("bill_step_title", "Step by step")}</h4>
          <ol className="m-0 list-none space-y-2.5 p-0">{billSteps(b).map((s) => <li key={s.key} data-done={s.done} className="flex gap-2.5"><span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-white ${s.done ? "bg-emerald-600" : "bg-rose-600"}`}>{s.done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : <X className="h-3.5 w-3.5" strokeWidth={3} />}</span><span className="min-w-0 pt-0.5"><b className={s.done ? "" : RED}>{names[s.key][s.done ? 0 : 1]}</b>{s.done && (s.at || s.by) && <span className={soft}>{[s.by, s.at && when(s.at)].filter(Boolean).join(", ")}</span>}{s.key === "sent" && b.status === "returned" && b.returnReason && <span className={`mt-0.5 block font-semibold ${RED}`}>{tt("returned_why", "Returned by the admin")}: {b.returnReason}</span>}</span></li>)}</ol>
        </section>
      </div>
      {!!b.lines?.length && <div className={`${box} overflow-x-auto !p-0`}><table data-no-cards className="w-full border-collapse"><thead className="border-b border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-300"><tr><th className="px-3 py-2 !text-start font-semibold">{tt("details", "Details")}</th>{[tt("qty", "Qty"), tt("unit_price", "Unit Price"), tt("tax_amount", "Tax Amount"), tt("total", "Total")].map((x) => <th key={x} className="px-3 py-2 !text-end font-semibold">{x}</th>)}</tr></thead>
        <tbody>{b.lines.map((l) => <tr key={l.id} className="border-b border-slate-100 last:border-0 dark:border-slate-800"><td className="px-3 py-2 font-semibold">{l.details}</td><td className="px-3 py-2 text-end">{Number(l.qty) || "—"}</td><td className="px-3 py-2 text-end">{Number(l.unitPrice) ? money(Number(l.unitPrice)) : "—"}</td><td className="px-3 py-2 text-end">{l.tax ? money(l.tax) : "—"}</td><td className="px-3 py-2 text-end font-bold">{money(l.total)} {b.baseCurrency}</td></tr>)}</tbody></table></div>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onOpen} className={`${btn} bg-blue-700 text-white hover:bg-blue-800`}>{billEditable(b) ? <><Pencil className="h-4 w-4" />{tt("edit_bill", "Edit bill")}</> : <><FolderOpen className="h-4 w-4" />{tt("open_bill", "Open bill")}</>}</button>
        <button type="button" onClick={() => void openOrderBillPrint({ lang: lang as never, order: o, bill: b })} className={`${btn} border border-slate-300 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900`}><Printer className="h-4 w-4" />{tt("print_or_pdf", "Print / PDF")}</button>
      </div>
    </div>
  );
}

/** The company's expense account for each kind of bill, one set per branch: set once by the admin, then it is the DR of every such bill. */
function ExpenseAccountSetup({ lang }: { lang: string }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string; code?: string; scope?: string | null; city_branch_id?: string | null; country_branch_id?: string | null }>>([]);
  const [branches, setBranches] = useState<ExpenseBranch[]>([]);
  const [branch, setBranch] = useState("");
  const [chosen, setChosen] = useState<ExpenseAccounts>({});
  const [note, setNote] = useState("");
  useEffect(() => { void Promise.all([apiGet<any>("/api/erp/accounting/accounts?limit=1000"), apiGet<{ accounts: ExpenseAccounts }>("/api/erp/clearing-agent/expense-accounts"), apiGet<any>("/api/branch-management/city-branches")]).then(([a, d, c]) => {
    const list = readBranches(c);
    setAccounts(Array.isArray(a) ? a : a.accounts ?? []); setChosen(d.accounts ?? {}); setBranches(list); setBranch((now) => now || list[0]?.id || "");
  }).catch(() => setNote(tt("err_accounts", "The accounts could not be read.")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const save = async (kind: OrderBillKind, accountId: string) => {
    if (!accountId || !branch) return;
    setNote("");
    try { setChosen((await apiPut<{ accounts: ExpenseAccounts }>("/api/erp/clearing-agent/expense-accounts", { branchId: branch, kind, accountId })).accounts); setNote(tt("accounts_saved", "Saved. New bills take this account as DR.")); } catch (e: any) { setNote(e?.message || tt("accounts_not_saved", "Not saved. Try again.")); }
  };
  const here = accountsOfBranch(accounts, branches.find((b) => b.id === branch));
  return (
    <section data-testid="expense-accounts" className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="m-0 text-sm font-bold">{tt("expense_accounts_title", "Company expense account for each bill (DR)")}</h2>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SearchSelect label={tt("branch", "Branch")} value={branch} placeholder={tt("select_branch", "Select branch...")} options={branches.map((c) => ({ value: c.id, label: c.name }))} onValueChange={setBranch} />
        {([["customer", tt("tab_customer", "Customer Expenses Bills")], ["customs", tt("tab_customs", "Custom Bills")], ["truck", tt("tab_truck", "Truck Expenses Bills")], ["warehouse", tt("tab_warehouse", "Warehouse Expenses Bills")], ["other", tt("tab_other", "Other Expenses Bills")]] as Array<[OrderBillKind, string]>).map(([kind, name]) => <SearchSelect key={kind} label={name} value={chosen[branch]?.[kind]?.id || ""} placeholder={tt("select_erp_account", "Account no. or name...")} options={here.map((a) => ({ value: a.id, label: a.name, code: a.code }))} onValueChange={(id) => void save(kind, id)} />)}
      </div>
      {note && <p role="status" className="m-0 mt-3 text-xs font-semibold">{note}</p>}
    </section>
  );
}
