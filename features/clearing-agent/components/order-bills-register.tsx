"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardList, Coins, Eye, FileDown, FolderOpen, Landmark, MoreVertical, Pencil, Printer, Receipt, Settings2, Truck, User, Warehouse, X } from "lucide-react";
import { demoTabClass } from "@/components/design/demo-kit";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchSelect } from "@/components/ui/search-select";
import { BillLevelCards } from "@/features/clearing-agent/components/bill-level-cards";
import { ClearingBand } from "@/features/clearing-agent/components/clearing-band";
import { billMoney, billWork } from "@/features/clearing-agent/components/customer-order-expense-bills";
import { BillTabs, OrderBillForm, accountsOfBranch, billKindName, canPostBills, readBranches, when, type ExpenseAccounts, type ExpenseBranch } from "@/features/clearing-agent/components/order-bill-form";
import { apiGet, apiPut } from "@/lib/api/client";
import { billEditable, billNumber, billsInOrder, billTotals, bookOf, invoiceOf, orderBills, type BillAccount, type BillBook, type BillStep, type OrderBillKind, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { partsWithTruck } from "@/lib/clearing/transport-plan";
import { useBranchUserContext } from "@/lib/hooks/use-branch-user-context";
import { openGeneralBillPrint, openOrderBillPrint, orderBillHtml } from "@/lib/reports/order-bill-print";
import { JournalTable, LevelTabs, Tip, soft, useLevel, type Head, type WorkTone } from "@/features/clearing-agent/components/journal-table";
import { branchCell, customerCell, orderNoCell, placeOfOrder } from "@/features/clearing-agent/components/order-cells";
import { PaperSheet, PaperView, afterClosing } from "@/features/clearing-agent/components/paper-view";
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

/** The bill pages of Shipping & Clearing in one design. "general" has one line per order with all its bills; every other book has one line per bill. What is still open is red, what is finished is green. */
export function OrderBillsRegister({ lang, book = "general", openBill, entriesHref }: { lang: string; book?: BillBook; /** the page of the same kind of bill entered without an order */ entriesHref?: string; /** "orderId|billKey" of a task's link */ openBill?: string | null }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const me = useBranchUserContext().context, admin = canPostBills(me), router = useRouter();
  const { levels, level, setLevel } = useLevel(me);
  const [orders, setOrders] = useState<Order[]>([]);
  const [find, setFind] = useState("");
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [open, setOpen] = useState<{ order: string; key: string; view?: boolean } | null>(null);
  const [paper, setPaper] = useState("");
  const [setup, setSetup] = useState(false);
  const [only, setOnly] = useState<{ need: Need; country: string; branch: string }>({ need: "", country: "", branch: "" });
  const load = useCallback(async () => {
    try { const res = await apiGet<Order[] | { data?: Order[] }>("/api/erp/clearing-agent/customer-order"), list = Array.isArray(res) ? res : res?.data; setOrders(Array.isArray(list) ? list : []); setState("ready"); } catch { setState("failed"); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (openBill) { const at = openBill.indexOf("|"); setOpen({ order: openBill.slice(0, at), key: openBill.slice(at + 1) }); } }, [openBill]);

  /** the bills of an order are counted in the order they were made: 0008(1), 0008(2) ... */
  const numberOf = (o: Order, b: OrderExpenseBill) => billNumber(o, b);
  // bills are made when an order is saved; one that has no serial yet is not a bill
  const billsOf = (o: Order, of: BillBook): OrderExpenseBill[] => (of === "invoice" ? [invoiceOf(o)].filter((b): b is OrderExpenseBill => !!b?.serials) : billsInOrder(o).filter((b) => of === "general" || bookOf(b) === of));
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
  const posted = (l: Item[]) => l.filter((x) => x.bill.status === "posted").length;
  const needs: Array<[Exclude<Need, "">, string, string]> = [["amount", tt("amount_not_written", "Amount not written"), RED], ["accounts", tt("accounts_open", "DR / CR not chosen"), RED], ["sent", tt("not_sent", "Not transferred"), RED], ["with_admin", tt("tab_admin", "In Roznamcha, not posted"), AMBER], ["done", tt("st_posted", "Posted"), GREEN]];
  const groups = (of: (x: Item) => string, from: Item[]) => [...from.reduce((m, x) => m.set(of(x) || none, [...(m.get(of(x) || none) ?? []), x]), new Map<string, Item[]>())].sort((a, b) => b[1].length - a[1].length);
  const inCountry = all.filter((x) => !only.country || (countryOf(x) || none) === only.country);
  const shareOf = (l: Item[]) => ({ posted: posted(l), waiting: l.filter((x) => x.bill.status === "with_admin").length, open: l.filter((x) => x.bill.status !== "posted" && x.bill.status !== "with_admin").length });
  const sumsOf = (l: Item[]) => billTotals(l.map((x) => x.bill)).map(([c, v]) => `${money(v)} ${c}`);
  const levelRows = (of: (x: Item) => string, from: Item[]) => groups(of, from).map(([name, l]) => ({ id: name, name, sums: sumsOf(l), share: shareOf(l) }));


  const card = "overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";
  // the bill the customer pays has its own form and posting; a written bill opens as it prints, an empty one opens to be written
  const openForm = (o: Order, b: OrderExpenseBill, entry?: boolean) => (b.billId ? (setPaper(""), afterClosing(() => router.push(`/dashboard/clearing-agent/customer-bill?id=${b.billId}&mode=edit` as never))) : setOpen({ order: o.id, key: b.key, view: !entry && written(b) }));
  const step = (b: OrderExpenseBill) => { const n = needOf(b); return n === "done" ? { word: tt("st_posted", "Posted"), ink: GREEN } : { word: b.status === "returned" ? tt("st_returned", "Returned") : needs.find(([id]) => id === n)![1], ink: n === "amount" ? RED : AMBER }; };
  const tone = (l: OrderExpenseBill[]): WorkTone => (l.length && l.every((b) => b.status === "posted") ? "done" : l.some(written) ? "yellow" : "red");
  const account = (side: "DR" | "CR", a?: BillAccount | null) => <span className="flex items-baseline gap-1.5 whitespace-nowrap"><b className={`rounded px-1 text-[10.5px] ${side === "DR" ? "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200" : "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"}`}>{side}</b>{a ? <Tip className="font-semibold" title={a.name} rows={[[tt("account_no", "Account No."), a.code]]}>{a.name}</Tip> : <b className={RED}>{tt("not_chosen", "Not chosen")}</b>}</span>;
  const sum = (b: OrderExpenseBill) => (written(b) ? <b className="whitespace-nowrap">{billMoney(b)}</b> : <b className={RED}>{tt("not_written", "Not written")}</b>);
  /** our own branch: its name and the user; another office: its account number and name */
  const doneBy = (o: Order, b: OrderExpenseBill) => {
    if (b.type === "truck") { const no = b.key.slice(6), c = partsWithTruck(o).find((p) => String(p.carrier.truckNumber).trim().toLowerCase() === no)?.carrier; return <><b>{c?.truckNumber || no}</b><span className={soft}>{[c?.driverName, c?.company].filter(Boolean).join(", ")}</span></>; }
    return <><Tip className="font-bold" title={b.partyName} rows={billFacts(b)}>{b.partyName || "—"}</Tip>{b.partyKind === "branch" ? <span className={soft}>{[tt("own_branch", "Own branch"), b.userName].filter(Boolean).join(", ")}</span> : b.partyKind === "account" ? <span className={soft}>{tt("other_account", "Other account")}{b.accountNo && <span className="ms-1 font-mono" dir="ltr">{b.accountNo}</span>}</span> : null}</>;
  };
  const billFacts = (b: OrderExpenseBill): Array<[string, ReactNode]> => [[tt("bill_for", "Bill For"), [b.partyName, b.userName || b.accountNo].filter(Boolean).join(", ")], [tt("work", "Work"), billWork(lang, b)], [tt("amount", "Amount"), written(b) ? billMoney(b) : tt("not_written", "Not written")], ["DR", b.debit ? `${b.debit.name}, ${b.debit.code}` : tt("not_chosen", "Not chosen")], ["CR", b.credit ? `${b.credit.name}, ${b.credit.code}` : tt("not_chosen", "Not chosen")], [tt("booked_in", "Booked in Branch"), b.branchName], [tt("entry_serial", "Entry Serial"), b.serials?.entry], [tt("common_status", "Status"), step(b).word], [tt("jr_roz_by", "Transferred By"), b.sentBy && `${b.sentBy}, ${when(b.sentAt)}`], [tt("jr_post_by", "Posted By"), b.postedBy && `${b.postedBy}, ${when(b.postedAt)}`]];
  const billBranch = (o: Order, b: OrderExpenseBill) => { const x = { order: o, bill: b }; return <><Tip className="font-bold" title={billKindName(lang, b.type, b.hired)} rows={billFacts(b)}>{branchOf(x) || none}</Tip><span className={soft}>{countryOf(x)}</span></>; };
  const roz = (b: OrderExpenseBill) => (b.status === "posted" ? <><b className={GREEN}>{tt("st_posted", "Posted")}</b>{b.voucherNo && <span className={`${soft} font-mono`} dir="ltr">{b.voucherNo}</span>}</> : <b className={b.status === "with_admin" ? RED : "font-semibold text-slate-600 dark:text-slate-400"}>{b.status === "with_admin" ? tt("tab_admin", "In Roznamcha, not posted") : tt("not_sent", "Not transferred")}</b>);
  const view = (press: () => void) => <button type="button" data-testid="view-bill-row" onClick={(e) => { e.stopPropagation(); press(); }} className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md border border-blue-300 px-2 font-bold text-blue-800 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-300 dark:hover:bg-blue-950"><Eye className="h-4 w-4" />{tt("view_word", "View")}</button>;
  const menu = (o: Order, b?: OrderExpenseBill) => (
    <Drop label={`${tt("more", "More")}, ${b?.serials?.entry ?? o.order_no}`} className={dots} trigger={<MoreVertical className="h-4 w-4" />}>{(close) => <>
      {b ? <button type="button" data-testid="open-bill" className={item} onClick={() => { close(); openForm(o, b, true); }}>{billEditable(b) ? <><Pencil className="h-4 w-4 text-slate-500" />{written(b) ? tt("edit_bill", "Edit bill") : tt("enter_bill", "Enter the bill")}</> : <><FolderOpen className="h-4 w-4 text-slate-500" />{tt("open_bill", "Open bill")}</>}</button>
        : <button type="button" className={item} onClick={() => { close(); setPaper(o.id); }}><Eye className="h-4 w-4 text-slate-500" />{tt("view_word", "View")}</button>}
      {b && !b.billId && billEditable(b) && written(b) && <button type="button" data-testid="menu-view" className={item} onClick={() => { close(); openForm(o, b); }}><Eye className="h-4 w-4 text-slate-500" />{tt("view_transfer", "View and transfer")}</button>}
      <button type="button" className={item} onClick={() => { close(); void (b ? openOrderBillPrint({ lang: lang as never, order: o, bill: b }) : openGeneralBillPrint({ lang: lang as never, order: o })); }}><Printer className="h-4 w-4 text-slate-500" />{tt("print_or_pdf", "Print / PDF")}</button>
    </>}</Drop>);
  const gO = tt("band_order", "Order"), gB = tt("band_bill", "Bill"), gA = tt("band_accounts", "Accounts and Amount"), gR = tt("band_roz", "Roznamcha");
  const orderHead: Head = { group: gO, label: tt("order_no", "Order No."), sub: tt("date", "Date") }, customerHead: Head = { group: gO, label: tt("jr_customer", "Customer Account"), sub: tt("account_no", "Account No."), width: 130 }, branchHead: Head = { group: gO, label: tt("branch", "Branch"), sub: tt("country", "Country"), width: 120 };
  const tail: Head[] = [{ group: gA, label: tt("dr_cr", "DR / CR") }, { group: gA, label: tt("amount", "Amount"), end: true, width: 110 }, { group: gR, label: tt("band_roz", "Roznamcha"), width: 130 }, { group: gR, label: tt("view_word", "View") }];
  const generalHeads: Head[] = [{ group: gB, label: tt("bill_no", "Bill No.") }, { group: gB, label: tt("date", "Date") }, { group: gB, label: tt("bill", "Bill"), width: 135 }, { group: gB, label: tt("done_by", "Work Done By"), width: 190 }, { group: gA, label: "DR", width: 130 }, { group: gA, label: "CR", width: 110 }, { group: gA, label: tt("amount", "Amount"), end: true, width: 100 }, { group: gR, label: tt("band_roz", "Roznamcha"), width: 125 }, { group: gR, label: tt("view_word", "View") }];
  const RANK: Record<WorkTone, number> = { red: 0, yellow: 1, done: 2 };
  // the orders with the most to do come first; inside an order the bills keep their numbers
  const billLines: Item[] = [...lines].sort((a, b) => RANK[tone(a.bills)] - RANK[tone(b.bills)]).flatMap(({ order, bills }) => bills.filter((bill) => fits({ order, bill })).map((bill) => ({ order, bill })));
  /** only the name; the number of the account shows when it is pointed at */
  const oneAccount = (a?: BillAccount | null) => (a ? <Tip className="font-semibold" title={a.name} rows={[[tt("account_no", "Account No."), a.code]]}>{a.name}</Tip> : <span className="text-slate-500">—</span>);
  const bookHeads: Head[] = [{ group: gB, label: tt("bill_no", "Bill No."), sub: tt("date", "Date") }, { group: gB, label: book === "truck" || book === "freight" ? tt("truck", "Truck") : tt("done_by", "Work Done By"), sub: tt("account_no", "Account No."), width: 160 }, ...(level === "branch" ? [{ ...branchHead, group: gB, label: tt("booked_in", "Booked in Branch") }] : []), orderHead, customerHead, ...tail.slice(0, 2), ...(book === "invoice" ? [{ group: gA, label: tt("order_cost", "Order Expenses"), end: true }] : []), ...tail.slice(2)];
  const current = open && orders.find((o) => o.id === open.order), general_ = paper ? orders.find((o) => o.id === paper) : undefined, shown = general ? lines.length : rows.length;
  const barName = `${tt(here.key, here.name)}`, tabs = <LevelTabs lang={lang} levels={levels} level={level} onLevel={setLevel} />;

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
        general ? <JournalTable lang={lang} id="clearing-bills-table" testId="general-bill" title={barName} heads={generalHeads} rows={billLines} keyOf={(x) => x.order.id + x.bill.key} tone={(x) => tone([x.bill])} place={(x) => placeOfOrder(lang, x.order)} level={level} bar={tabs} onOpen={(x) => openForm(x.order, x.bill)} menu={(x) => menu(x.order, x.bill)}
          under={{ key: (x) => x.order.order_no || x.order.id, menu: (l) => menu(l[0].order), head: (l) => { const o = l[0].order, bills = l.map((x) => x.bill), done = bills.filter((b) => b.status === "posted").length; return <span className="flex flex-wrap items-center gap-x-5 gap-y-1"><b dir="ltr" className="font-mono text-[13px] text-blue-800 dark:text-blue-300">{o.order_no}</b><span>{day(o.order_date || o.created_at)}</span><Tip className="font-bold" title={o.customer_name} rows={[[tt("account_no", "Account No."), o.customer_account_no], [tt("phone", "Phone"), o.customer_phone], [tt("route", "Route"), routeOf(o)]]}>{o.customer_name || "—"}</Tip><span className="text-slate-600 dark:text-slate-300">{count(bills.length)}</span><span className={done === bills.length ? GREEN : "text-slate-600 dark:text-slate-300"}>{tt("st_posted", "Posted")}: {tt("n_of_m", "{n} of {m}").replace("{n}", String(done)).replace("{m}", String(bills.length))}</span><b className="ms-auto whitespace-nowrap">{totals(bills) || "—"}</b>{view(() => setPaper(o.id))}</span>; } }}
          cells={({ order: o, bill: b }) => [<b key="n" dir="ltr" className="whitespace-nowrap font-mono text-[12.5px] text-blue-800 dark:text-blue-300">{numberOf(o, b)}</b>, <span key="d" className="whitespace-nowrap">{day(b.date || o.created_at)}</span>, <Tip key="k" className="font-bold" title={`${numberOf(o, b)} ${billKindName(lang, b.type, b.hired)}`} rows={billFacts(b)}>{billKindName(lang, b.type, b.hired)}</Tip>, <span key="w"><b className="font-semibold">{b.partyName || "—"}</b>{(b.userName || b.accountNo) && <span className="text-slate-600 dark:text-slate-400">, {b.userName || b.accountNo}</span>}</span>, oneAccount(b.debit), oneAccount(b.credit), sum(b), <b key="r" className={step(b).ink}>{step(b).word}</b>, view(() => openForm(o, b))]}
          foot={<span className="flex flex-wrap justify-between gap-3"><span>{lines.length} {tt("jr_orders", "orders")}, {count(billLines.length)}</span><span>{tt("total", "Total")}: {totals(billLines.map((x) => x.bill)) || "—"}</span></span>} />
        : <JournalTable lang={lang} id="clearing-bills-table" testId="bill-row" title={barName} heads={bookHeads} rows={rows} keyOf={(x) => x.order.id + x.bill.key} tone={(x) => tone([x.bill])} place={(x) => ({ country: countryOf(x) || none, branch: branchOf(x) || none })} level={level} bar={tabs} onOpen={(x) => openForm(x.order, x.bill)} menu={(x) => menu(x.order, x.bill)}
          cells={({ order: o, bill: b }) => [<span key="n"><b dir="ltr" className="whitespace-nowrap font-mono text-[12.5px] text-blue-800 dark:text-blue-300">{book === "invoice" ? b.serials!.entry : numberOf(o, b)}</b><span className={`${soft} whitespace-nowrap`}>{day(b.date || o.created_at)}</span></span>, doneBy(o, b), ...(level === "branch" ? [billBranch(o, b)] : []), orderNoCell(o), customerCell(lang, o), <span key="a" className="block">{account("DR", b.debit)}{account("CR", b.credit)}</span>, sum(b), ...(book === "invoice" ? [totals(billsOf(o, "general")) ? stack(billsOf(o, "general")) : "—"] : []), roz(b), view(() => openForm(o, b))]}
          foot={<span className="flex flex-wrap justify-between gap-3"><span>{count(rows.length)}</span><span>{tt("total", "Total")}: {totals(rows.map((x) => x.bill)) || "—"}</span></span>} />
      )}
      {general_ && <GeneralPaper lang={lang} order={general_} bills={billsOf(general_, "general")} onBill={(b) => openForm(general_, b)} step={step} onClose={() => setPaper("")} />}
      {current && open && <OrderBillForm key={open.order + open.key} lang={lang} order={current} billKey={open.key} startView={open.view} onClose={() => setOpen(null)} onOpenBill={(key) => { const b = billsInOrder(current).find((x) => x.key === key); if (b) openForm(current, b); }} onBills={(expense_bills, customer_bill) => setOrders((list) => list.map((o) => (o.id === current.id ? { ...o, expense_bills, ...(customer_bill ? { customer_bill } : {}) } : o)))} />}
    </div>
  );
}

/** All bills of one order, each on its own sheet, one below the other as they print. */
function GeneralPaper({ lang, order: o, bills, onBill, step, onClose }: { lang: string; order: Order; bills: OrderExpenseBill[]; onBill: (b: OrderExpenseBill) => void; step: (b: OrderExpenseBill) => { word: string; ink: string }; onClose: () => void }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback), print = () => void openGeneralBillPrint({ lang: lang as never, order: o }), sheetOf = (key: string) => `sheet-${key}`;
  return (
    <PaperView lang={lang} testId="general-paper" title={tt("bills_of_order", "Bills of This Order")} sub={<><span dir="ltr">{o.order_no}</span>{o.customer_name ? `, ${o.customer_name}` : ""}, {placeOfOrder(lang, o).branch}</>} onClose={onClose}
      actions={[{ key: "print", label: `${tt("print_word", "Print")}: ${tt("general_bill", "General Expenses Bill")}`, icon: <Printer />, onSelect: print }, { key: "pdf", label: `${tt("pdf_word", "PDF")}: ${tt("general_bill", "General Expenses Bill")}`, icon: <FileDown />, onSelect: print }]}>
      <BillTabs lang={lang} order={o} onOpen={(key) => document.getElementById(sheetOf(key))?.scrollIntoView({ behavior: "smooth", block: "start" })} />
      {bills.map((b) => <section key={b.key} id={sheetOf(b.key)} data-testid="bill-sheet" className="mx-auto max-w-[820px] scroll-mt-20"><div className="flex flex-wrap items-center gap-3 pb-2 text-xs"><b dir="ltr" className="font-mono text-[13px] text-blue-800 dark:text-blue-300">{billNumber(o, b)}</b><b>{billKindName(lang, b.type, b.hired)}</b><span className={`font-bold ${step(b).ink}`}>{step(b).word}</span><button type="button" data-testid="paper-bill" onClick={() => onBill(b)} className="ms-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-2.5 font-bold text-blue-800 hover:bg-blue-50 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300"><Eye className="h-4 w-4" />{written(b) ? tt("open_bill", "Open bill") : tt("enter_bill", "Enter the bill")}</button></div>
        <PaperSheet lang={lang} testId="sheet" mark={JSON.stringify(b)} html={() => orderBillHtml(lang as never, o, b)} /></section>)}
    </PaperView>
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
