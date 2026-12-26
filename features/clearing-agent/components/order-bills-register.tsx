"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ChevronDown, FolderOpen, MoreVertical, Printer, Receipt, RefreshCw, Settings2 } from "lucide-react";
import { DemoTopBar, demoGhostBtn } from "@/components/design/demo-kit";
import { KpiCards3 } from "@/components/ui/kpi-cards3";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchSelect } from "@/components/ui/search-select";
import { billMoney, billWork } from "@/features/clearing-agent/components/customer-order-expense-bills";
import { BillStatusChip, OrderBillForm, accountsOfBranch, canPostBills, readBranches, type ExpenseAccounts, type ExpenseBranch } from "@/features/clearing-agent/components/order-bill-form";
import { apiGet, apiPut } from "@/lib/api/client";
import { billTotals, orderBills, type OrderBillKind, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { useBranchUserContext } from "@/lib/hooks/use-branch-user-context";
import { openGeneralBillPrint, openOrderBillPrint } from "@/lib/reports/order-bill-print";
import { t } from "@/lib/i18n/ui";

type Order = Record<string, any> & { id: string };
type Tab = "general" | OrderBillKind | "admin";
const totals = (bills: OrderExpenseBill[]) => billTotals(bills).map(([c, v]) => `${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${c}`).join(" + ");

const countryCode = (b: OrderExpenseBill) => b.serials?.country.split("-")[0] ?? "";
const branchCode = (b: OrderExpenseBill) => b.serials?.branch.split("-")[0] ?? "";
const day = (v: unknown) => { const d = new Date(String(v || "")); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); };
const written = (b: OrderExpenseBill) => Number(b.amount) > 0;

/** A small list that opens only when it is pressed, so a row carries no buttons. */
function Drop({ label, trigger, className, align = "start", children }: { label: string; trigger: ReactNode; className: string; align?: "start" | "end"; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><button type="button" aria-label={label} title={label} className={className}>{trigger}</button></PopoverTrigger>
      <PopoverContent align={align} className="max-h-[70vh] w-80 max-w-[calc(100vw-16px)] overflow-y-auto p-1.5 text-xs text-slate-900 dark:text-white">{children(() => setOpen(false))}</PopoverContent>
    </Popover>
  );
}
const item = "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-semibold hover:bg-slate-100 dark:hover:bg-slate-800";
const dots = "grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800";

/** General Expenses: one General Expenses Bill per order with everything it cost, the bills of each kind on their own, and what waits for the admin. */
export function OrderBillsRegister({ lang, openBill }: { lang: string; /** "orderId|billKey" of a task's link */ openBill?: string | null }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const admin = canPostBills(useBranchUserContext().context);
  const [orders, setOrders] = useState<Order[]>([]);
  const [tab, setTab] = useState<Tab>("general");
  const [find, setFind] = useState("");
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [open, setOpen] = useState<{ order: string; key: string } | null>(null);
  const [setup, setSetup] = useState(false);
  const load = useCallback(async () => {
    try { const res = await apiGet<Order[] | { data?: Order[] }>("/api/erp/clearing-agent/customer-order"), list = Array.isArray(res) ? res : res?.data; setOrders(Array.isArray(list) ? list : []); setState("ready"); } catch { setState("failed"); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (openBill) { const at = openBill.indexOf("|"); setOpen({ order: openBill.slice(0, at), key: openBill.slice(at + 1) }); } }, [openBill]);

  // bills are made when an order is saved; one that has no serial yet is not a bill
  const billsOf = (o: Order) => orderBills(o).filter((b) => b.serials);
  const [at, setAt] = useState({ country: "", branch: "" });
  const here = (b: OrderExpenseBill) => (!at.country || countryCode(b) === at.country) && (!at.branch || branchCode(b) === at.branch);
  const fits = (b: OrderExpenseBill) => tab === "general" || (tab === "admin" ? b.status === "with_admin" : b.type === tab);
  const words = find.trim().toLowerCase();
  const found = (o: Order, b?: OrderExpenseBill) => !words || [o.order_no, o.customer_name, o.truck_number, ...(b ? [b.partyName, b.userName, b.accountNo, b.voucherNo, ...Object.values(b.serials ?? {})] : [])].join(" ").toLowerCase().includes(words);
  const everything = orders.flatMap((order) => billsOf(order).map((bill) => ({ order, bill })));
  const all = everything.filter(({ bill }) => here(bill));
  const rows = all.filter(({ order, bill }) => fits(bill) && found(order, bill));
  const general = orders.filter((o) => billsOf(o).some(here) && (found(o) || billsOf(o).some((b) => found(o, b))));
  const tabs: Array<[Tab, string, number]> = [["general", tt("tab_general", "General Expenses Bill"), orders.filter((o) => billsOf(o).some(here)).length], ...([["customer", tt("tab_customer", "Customer Expenses Bills")], ["customs", tt("tab_customs", "Custom Bills")], ["truck", tt("tab_truck", "Truck Expenses Bills")], ["warehouse", tt("tab_warehouse", "Warehouse Expenses Bills")], ["other", tt("tab_other", "Other Expenses Bills")]] as Array<[Tab, string]>).map(([id, name]) => [id, name, all.filter(({ bill }) => bill.type === id).length] as [Tab, string, number]), ["admin", admin ? tt("tab_admin", "Waiting to Post") : tt("tab_sent", "With Admin"), all.filter(({ bill }) => bill.status === "with_admin").length]];
  const th = "whitespace-nowrap px-3 py-2 text-start font-semibold", td = "px-3 py-2.5 align-top", mono = `${td} whitespace-nowrap font-mono`;
  const sum = (b: OrderExpenseBill) => Number(b.amount) > 0 ? <b>{billMoney(b)}</b> : <span className="font-semibold text-amber-700 dark:text-amber-300">{tt("not_written", "Not written")}</span>;
  const openBillForm = (order: Order, bill: OrderExpenseBill) => setOpen({ order: order.id, key: bill.key });
  /** the bills behind one cell; pressing one opens it */
  const billList = (order: Order, bills: OrderExpenseBill[], close: () => void) => bills.map((b) => (
    <button key={b.key} type="button" data-testid="open-bill" onClick={() => { close(); openBillForm(order, b); }} className="block w-full rounded-lg px-2.5 py-2 text-start hover:bg-slate-100 dark:hover:bg-slate-800">
      <span className="flex justify-between gap-3"><b className="font-mono" dir="ltr">{b.serials!.entry}</b>{sum(b)}</span>
      <span className="mt-0.5 block font-semibold">{[b.partyName, b.userName || b.accountNo].filter(Boolean).join(", ")}</span>
      <span className="mt-0.5 block text-slate-500 dark:text-slate-400">{billWork(lang, b)}</span>
      {b.status && b.status !== "draft" && <span className="mt-1 block"><BillStatusChip lang={lang} bill={b} /></span>}
    </button>
  ));
  const cell = (order: Order, name: string, bills: OrderExpenseBill[]) => !bills.length ? <span className="text-slate-400">—</span> : (
    <Drop label={`${name}, ${order.order_no}`} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md py-1 font-semibold hover:text-blue-700 dark:hover:text-blue-300 ${bills.every(written) ? "" : "text-amber-700 dark:text-amber-300"}`}
      trigger={<>{totals(bills) || `${bills.length} ${bills.length === 1 ? tt("bill_one", "bill") : tt("bill_many", "bills")}`}<ChevronDown className="h-3.5 w-3.5 opacity-60" /></>}>{(close) => billList(order, bills, close)}</Drop>
  );
  const kinds: Array<[OrderBillKind, string]> = [["customer", tt("customer_exp", "Customer Exp.")], ["customs", tt("custom_exp", "Custom")], ["truck", tt("truck", "Truck")], ["warehouse", tt("bill_warehouse", "Warehouse")], ["other", tt("other_exp", "Other")]];

  // cards: the whole company, then every country, then every branch; pressing one shows only its bills
  const names = new Map<string, string>([["GLB", tt("no_branch_yet", "No branch yet")], ...everything.filter(({ bill: b }) => b.branchName).map(({ bill: b }) => [branchCode(b), b.branchName!] as [string, string])]);
  const countryNames = new Map(everything.filter(({ bill: b }) => b.countryName).map(({ bill: b }) => [countryCode(b), b.countryName!]));
  const countryName = (code: string) => { if (code === "GLB") return tt("no_branch_yet", "No branch yet"); const known = countryNames.get(code); if (known) return known; try { return new Intl.DisplayNames([lang || "en"], { type: "region" }).of(code) || code; } catch { return code; } };
  const group = (of: (b: OrderExpenseBill) => string, from: OrderExpenseBill[]) => [...new Set(from.map(of))].filter(Boolean).sort().map((code) => [code, from.filter((b) => of(b) === code)] as const);
  const allBills = everything.map((x) => x.bill), inCountry = allBills.filter((b) => !at.country || countryCode(b) === at.country);
  const count = (bills: OrderExpenseBill[]) => `${bills.length} ${bills.length === 1 ? tt("bill_one", "bill") : tt("bill_many", "bills")}`;
  const pick = (on: boolean, label: string, press: () => void) => <button type="button" aria-pressed={on} onClick={press} className={`text-start font-semibold hover:underline ${on ? "text-blue-700 underline dark:text-blue-300" : ""}`}>{label}</button>;
  const figure = (bills: OrderExpenseBill[]) => totals(bills) || count(bills);
  const cards = [
    { title: tt("card_super", "Super Admin"), sub: tt("card_super_sub", "All countries and branches"), value: figure(allBills), rows: [[tt("customer_orders", "Customer orders"), orders.filter((o) => billsOf(o).length).length], [tt("amount_not_written", "Amount not written"), allBills.filter((b) => !written(b)).length], [tt("tab_admin", "Waiting to Post"), allBills.filter((b) => b.status === "with_admin").length]] as Array<[ReactNode, ReactNode]> },
    { title: tt("card_country", "Country Admin"), sub: at.country ? countryName(at.country) : tt("card_all_countries", "All countries"), value: figure(inCountry), rows: group(countryCode, allBills).map(([code, bills]) => [pick(at.country === code, countryName(code), () => setAt({ country: at.country === code ? "" : code, branch: "" })), figure(bills)] as [ReactNode, ReactNode]) },
    { title: tt("branch", "Branch"), sub: at.branch ? names.get(at.branch) || at.branch : tt("card_all_branches", "All branches"), value: figure(inCountry.filter(here)), rows: group(branchCode, inCountry).map(([code, bills]) => [pick(at.branch === code, names.get(code) || code, () => setAt({ ...at, branch: at.branch === code ? "" : code })), figure(bills)] as [ReactNode, ReactNode]) }
  ];
  const card = "overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";
  const current = open && orders.find((o) => o.id === open.order);

  return (
    <div className="space-y-3 text-slate-900 dark:text-white" data-testid="bills-register">
      <DemoTopBar title={tt("general_expenses", "General Expenses")} icon={<Receipt />} search={find} onSearch={setFind} searchPlaceholder={tt("find_bills", "Search customer, order, truck or serial")}>
        <Drop label={tt("more", "More")} align="end" className={demoGhostBtn} trigger={<><MoreVertical className="h-3.5 w-3.5" />{tt("more", "More")}</>}>{(close) => <>
          <button type="button" className={item} onClick={() => { close(); void load(); }}><RefreshCw className="h-4 w-4 text-slate-500" />{tt("refresh", "Refresh")}</button>
          {admin && <button type="button" className={item} onClick={() => { close(); setSetup(!setup); }}><Settings2 className="h-4 w-4 text-slate-500" />{tt("expense_accounts", "Expense Accounts")}</button>}
        </>}</Drop>
      </DemoTopBar>
      {setup && admin && <ExpenseAccountSetup lang={lang} />}
      {state === "ready" && everything.length > 0 && <KpiCards3 cards={cards} />}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <select data-testid="bills-kind" aria-label={tt("show_bills", "Bills to show")} value={tab} onChange={(e) => setTab(e.target.value as Tab)} className="h-10 min-w-[240px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-900">
          {tabs.map(([id, name, n]) => <option key={id} value={id}>{name} ({n})</option>)}
        </select>
        {(at.country || at.branch) && <button type="button" onClick={() => setAt({ country: "", branch: "" })} className="font-bold text-blue-700 hover:underline dark:text-blue-300">{tt("show_all", "Show all")}</button>}
      </div>

      {state !== "ready" ? <p className={`${card} m-0 p-8 text-center text-xs text-slate-500`}>{state === "failed" ? tt("bills_failed", "The bills could not be read. Press Refresh.") : tt("reading", "Reading...")}</p>
        : tab === "general" ? (general.length ? (
          <section className={card}><div className="overflow-x-auto"><table className="w-full border-collapse text-xs" data-testid="general-table">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300"><tr>{[tt("order_no", "Order No."), tt("date", "Date"), tt("bill_no", "Bill No."), tt("customer", "Customer"), tt("route", "Route"), ...kinds.map(([, name]) => name), tt("total", "Total"), tt("st_posted", "Posted")].map((h) => <th key={h} className={th}>{h}</th>)}<th className={th}><span className="sr-only">{tt("more", "More")}</span></th></tr></thead>
            <tbody>{general.map((o) => {
              const bills = billsOf(o).filter(here), main = bills.find((b) => b.type === "customer") ?? bills[0];
              return (
                <tr key={o.id} data-testid="general-bill" className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50 [&>td]:!align-middle">
                  <td className={`${mono} font-bold`} dir="ltr">{o.order_no}</td>
                  <td className={`${td} whitespace-nowrap`}>{day(main.date || o.order_date || o.created_at)}</td>
                  <td className={`${mono} font-bold text-blue-800 dark:text-blue-300`} dir="ltr">{main.serials!.entry}</td>
                  <td className={`${td} whitespace-nowrap font-semibold`}>{o.customer_name || "—"}</td>
                  <td className={`${td} min-w-[170px]`}>{[o.loading_country_name, ...((o.intermediate_stages || []) as any[]).map((x) => x.countryName), o.receiving_country_name].filter(Boolean).join(" → ")}</td>
                  {kinds.map(([kind, name]) => <td key={kind} className={td}>{cell(o, name, bills.filter((b) => b.type === kind))}</td>)}
                  <td className={`${td} whitespace-nowrap font-bold`}>{totals(bills) || "—"}</td>
                  <td className={`${td} whitespace-nowrap`}>{tt("n_of_m", "{n} of {m}").replace("{n}", String(bills.filter((b) => b.status === "posted").length)).replace("{m}", String(bills.length))}</td>
                  <td className={`${td} text-end`}><Drop label={`${tt("more", "More")}, ${o.order_no}`} align="end" className={dots} trigger={<MoreVertical className="h-4 w-4" />}>{(close) => <>
                    <button type="button" className={`${item} mb-1 border-b border-slate-100 dark:border-slate-800`} onClick={() => { close(); void openGeneralBillPrint({ lang: lang as never, order: o }); }}><Printer className="h-4 w-4 text-slate-500" />{tt("print_general", "Print General Expenses Bill")}</button>
                    {billList(o, bills, close)}
                  </>}</Drop></td>
                </tr>
              );
            })}</tbody>
          </table></div></section>
        ) : <p className={`${card} m-0 p-8 text-center text-xs text-slate-500`}>{words ? tt("bills_no_match", "No bill matches this search.") : tt("bills_empty", "No bill yet. Save a customer order and its bills come here.")}</p>)
          : (
            <section className={card}>
              {!rows.length ? <p className="m-0 p-8 text-center text-xs text-slate-500">{words ? tt("bills_no_match", "No bill matches this search.") : tab === "admin" ? tt("none_waiting", "No bill is waiting for the admin.") : tt("bills_empty", "No bill yet. Save a customer order and its bills come here.")}</p> : (
                <div className="overflow-x-auto"><table className="w-full border-collapse text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300"><tr>{[tt("date", "Date"), tt("serial_super", "Super Admin Serial"), tt("country_serial", "Country Serial"), tt("branch_serial", "Branch Serial"), tt("entry_serial", "Entry Serial"), tt("order_no", "Order No."), tt("customer", "Customer"), tt("bill_for", "Bill For"), "DR / CR", tt("status", "Status")].map((h) => <th key={h} className={th}>{h}</th>)}<th className={`${th} !text-end`}>{tt("amount", "Amount")}</th><th className={th}><span className="sr-only">{tt("open_bill", "Open bill")}</span></th></tr></thead>
                  <tbody>{rows.map(({ order: o, bill: b }) => <tr key={o.id + b.key} className="border-b border-slate-100 last:border-0 dark:border-slate-800"><td className={`${td} whitespace-nowrap`}>{day(b.date)}</td><td className={`${mono} font-bold text-blue-800 dark:text-blue-300`}>{b.serials!.superAdmin}</td><td className={mono}>{b.serials!.country}</td><td className={mono}>{b.serials!.branch}</td><td className={mono}>{b.serials!.entry}</td><td className={mono}>{o.order_no}</td><td className={`${td} font-semibold`}>{o.customer_name || "—"}</td><td className={`${td} min-w-[180px]`}><b>{[b.partyName, b.userName || b.accountNo].filter(Boolean).join(", ")}</b><span className="mt-0.5 block text-slate-500 dark:text-slate-400">{billWork(lang, b)}</span></td><td className={`${td} min-w-[140px]`}>{b.credit ? <><span className="block">DR {b.debit?.name || "—"}</span><span className="block">CR {b.credit.name}</span></> : "—"}</td><td className={td}>{!b.status || b.status === "draft" ? <span className="text-slate-500">{tt("st_draft", "Draft")}</span> : <BillStatusChip lang={lang} bill={b} />}</td><td className={`${td} whitespace-nowrap text-end`}>{sum(b)}</td><td className={`${td} text-end`}><Drop label={`${tt("more", "More")}, ${b.serials!.entry}`} align="end" className={dots} trigger={<MoreVertical className="h-4 w-4" />}>{(close) => <>
                    <button type="button" data-testid="open-bill" className={item} onClick={() => { close(); openBillForm(o, b); }}><FolderOpen className="h-4 w-4 text-slate-500" />{tt("open_bill", "Open bill")}</button>
                    <button type="button" className={item} onClick={() => { close(); void openOrderBillPrint({ lang: lang as never, order: o, bill: b }); }}><Printer className="h-4 w-4 text-slate-500" />{tt("print_or_pdf", "Print / PDF")}</button>
                  </>}</Drop></td></tr>)}</tbody>
                  <tfoot><tr className="bg-slate-50 font-bold dark:bg-slate-800"><td colSpan={10} className="px-3 py-2.5 text-end">{tt("total", "Total")}</td><td className="whitespace-nowrap px-3 py-2.5 text-end">{totals(rows.map((r) => r.bill)) || "—"}</td><td /></tr></tfoot>
                </table></div>
              )}
            </section>
          )}
      {current && <OrderBillForm key={open.order + open.key} lang={lang} order={current} billKey={open.key} onClose={() => setOpen(null)} onBills={(expense_bills) => setOrders((list) => list.map((o) => (o.id === current.id ? { ...o, expense_bills } : o)))} />}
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
