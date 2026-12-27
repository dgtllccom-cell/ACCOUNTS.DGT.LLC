"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Boxes, Building2, CheckCircle2, Eye, FileDown, FileText, MoreVertical, Landmark, Pencil, Plus, Printer, Save, Send, Trash2, Undo2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchSelect } from "@/components/ui/search-select";
import { PaperSheet, SideCard, StepList, StepsButton, useBackCloses, type PaperStep } from "@/features/clearing-agent/components/paper-view";
import { BillSerials, billWork } from "@/features/clearing-agent/components/customer-order-expense-bills";
import { apiGet, apiPost } from "@/lib/api/client";
import { mayPostOrderBills } from "@/lib/clearing/bill-roles";
import { billByKey, billCurrency, billEditable, billNumber, billSteps, billsInOrder, type BillAccount, type BillLine, type OrderBillKind, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";
import { partsWithTruck } from "@/lib/clearing/transport-plan";
import { calculateExpenseLine } from "@/lib/finance/expense-line-calculator";
import { useBranchUserContext } from "@/lib/hooks/use-branch-user-context";
import { openOrderBillPrint, orderBillHtml } from "@/lib/reports/order-bill-print";
import { printStore } from "@/lib/store/print-store";
import { t } from "@/lib/i18n/ui";

type Account = { id: string; name: string; code?: string | null; currency?: string | null; current_balance?: number | string | null; scope?: string | null; city_branch_id?: string | null; country_branch_id?: string | null; country_id?: string | null; is_active?: boolean | null; category?: string | null };
/** city branch id → kind of bill → the company's expense account (DR) */
export type ExpenseAccounts = Record<string, Partial<Record<OrderBillKind, BillAccount>>>;
type TaxChoice = { code: string; name: string; rate: number };
export type ExpenseBranch = { id: string; name: string; countryBranchId: string | null; countryId?: string | null };
export const readBranches = (d: any): ExpenseBranch[] => (Array.isArray(d) ? d : d?.cityBranches ?? []).map((b: any) => ({ id: b.id, name: b.name, countryBranchId: b.country_branch_id ?? b.countryBranchId ?? null, countryId: b.country_id ?? b.countryId ?? null }));
/** Accounts the ledger takes for a branch: its own and its main branch's. */
export const accountsOfBranch = <A extends { scope?: string | null; city_branch_id?: string | null; country_branch_id?: string | null }>(accounts: A[], branch?: ExpenseBranch): A[] =>
  !branch ? [] : accounts.filter((a) => a.scope !== "country" && a.scope !== "super_admin" && (!a.city_branch_id || a.city_branch_id === branch.id) && (!a.country_branch_id || a.country_branch_id === branch.countryBranchId));
const amount = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const when = (v?: string) => { const d = new Date(v || ""); return Number.isNaN(d.getTime()) ? v || "" : d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); };
const blankLine = (currency: string): BillLine => ({ id: "", details: "", qty: "", unitPrice: "", amount: "", currency, operation: "*", exchangeRate: "", taxPct: "", converted: 0, tax: 0, total: 0 });

export const canPostBills = mayPostOrderBills;

export function billKindName(lang: string, kind: OrderExpenseBill["type"], hired?: boolean): string {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  if (kind === "truck" && hired) return tt("kind_freight_bill", "Truck Freight / Rent Bill");
  return { invoice: tt("kind_invoice", "Customer Bill"), customer: tt("kind_customer_bill", "Customer Expenses Bill"), customs: tt("kind_custom_bill", "Custom Bill"), truck: tt("kind_truck_bill", "Truck Expenses Bill"), warehouse: tt("kind_warehouse_bill", "Warehouse Expenses Bill"), other: tt("kind_other_bill", "Other Expenses Bill") }[kind];
}

export function BillStatusChip({ lang, bill }: { lang: string; bill: OrderExpenseBill }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const at = bill.status ?? "draft";
  if (at === "draft") return null;
  const look = { with_admin: ["bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200", tt("st_with_admin", "In Roznamcha, not posted")], returned: ["bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200", tt("st_returned", "Returned")], posted: ["bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200", tt("st_posted", "Posted")] }[at];
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${look[0]}`}>{look[1]}</span>;
}

/** The bills of one order side by side by their numbers: 0008(1), 0008(2) ... */
export function BillTabs({ lang, order, current, onOpen }: { lang: string; order: Record<string, any>; current?: string; onOpen: (key: string) => void }) {
  return <nav aria-label={t(lang as never, "com.bills_of_order" as never, "Bills of This Order")} data-testid="bill-tabs" className="flex flex-wrap justify-center gap-1.5">{billsInOrder(order).map((b) => <button key={b.key} type="button" title={billKindName(lang, b.type, b.hired)} aria-current={b.key === current ? "true" : undefined} onClick={() => onOpen(b.key)} className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold ${b.key === current ? "border-blue-900 bg-blue-900 text-white" : "border-slate-300 bg-white hover:border-blue-500 dark:border-slate-700 dark:bg-slate-900"}`}><i className={`h-2 w-2 rounded-full ${b.status === "posted" ? "bg-emerald-500" : Number(b.amount) > 0 ? "bg-amber-400" : "bg-rose-500"}`} /><span dir="ltr" className="font-mono">{billNumber(order, b)}</span></button>)}</nav>;
}

/** One expense bill of a customer order in the ERP's bill layout: five cards on top, its rows below. It is written, looked at as it prints, and transferred to the Roznamcha; there the branch, country or Super Admin posts it. */
export function OrderBillForm({ lang, order, billKey, startView, onClose, onBills, onOpenBill }: { lang: string; order: Record<string, any> & { id: string }; billKey: string; /** opens the bill as it prints, not its entry */ startView?: boolean; onClose: () => void; /** goes to another bill of the same order */ onOpenBill?: (key: string) => void; onBills: (bills: OrderExpenseBill[], invoice?: OrderExpenseBill) => Promise<void> | void }) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const session = useBranchUserContext().context;
  const saved = useMemo(() => billByKey(order, billKey), [order, billKey]);
  const [bill, setBill] = useState<OrderExpenseBill | undefined>(saved);
  const [accounts, setAccounts] = useState<Account[]>([]);
  /** the currencies of the ERP's countries (Location Management), and the dollar */
  const [currencies, setCurrencies] = useState<string[]>(["USD"]);
  const [defaults, setDefaults] = useState<ExpenseAccounts>({});
  const [branches, setBranches] = useState<ExpenseBranch[]>([]);
  /** what the ERP knows about the bill's branch: its base currency, country and tax codes */
  const [at, setAt] = useState<{ baseCurrency: string; countryId: string | null; taxOptions: TaxChoice[] } | null>(null);
  const base = at?.baseCurrency || (bill ? billCurrency(bill) : "") || "";
  const [line, setLine] = useState<BillLine>(() => blankLine(base));
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [ask, setAsk] = useState<"" | "post" | "return">("");
  const [view, setView] = useState(Boolean(startView) || Boolean(saved && !billEditable(saved)));
  const [reason, setReason] = useState(""), [menu, setMenu] = useState(false), [showSteps, setShowSteps] = useState(false);
  useBackCloses(onClose);

  useEffect(() => {
    let live = true;
    void Promise.all([apiGet<any>("/api/erp/accounting/accounts?limit=1000"), apiGet<any>("/api/erp/clearing-agent/expense-accounts")])
      .then(([a, d]) => { if (live) { setAccounts(Array.isArray(a) ? a : a.accounts ?? []); setDefaults(d.accounts ?? {}); } })
      .catch((e) => { if (live) setProblems([e?.message || tt("err_accounts", "The accounts could not be read.")]); });
    apiGet<any>("/api/erp/locations/countries?all=true").then((d) => { if (live) setCurrencies([...new Set<string>(["USD", ...((d.countries ?? []) as any[]).map((c) => String(c.currency_code || "").toUpperCase()).filter((c) => /^[A-Z]{3}$/.test(c)).sort()])]); }).catch(() => null);
    apiGet<any>("/api/branch-management/city-branches").then((d) => { if (live) setBranches(readBranches(d)); }).catch(() => null);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const branchId = bill?.branchId || "";
  useEffect(() => {
    let live = true;
    if (!branchId) { setAt(null); return; }
    apiGet<any>(`/api/erp/expenses/branch-context?branchId=${encodeURIComponent(branchId)}`)
      .then((d) => { if (!live) return; const c = d?.data ?? d; setAt({ baseCurrency: c.baseCurrency, countryId: c.countryId ?? null, taxOptions: c.taxOptions ?? [] }); setLine((l) => (l.details ? l : blankLine(c.baseCurrency))); })
      .catch(() => { if (live) setAt(null); });
    return () => { live = false; };
  }, [branchId]);
  useEffect(() => { const close = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("[cmdk-root]") && !printStore.getState().isOpen) onClose(); }; window.addEventListener("keydown", close); return () => window.removeEventListener("keydown", close); }, [onClose]);
  if (!bill || typeof document === "undefined") return null;

  const edit = billEditable(bill), admin = canPostBills(session);
  const as = (id?: string): BillAccount | null => { const a = accounts.find((x) => x.id === id); return a ? { id: a.id, code: a.code || "", name: a.name } : null; };
  // the account chosen on the bill; until one is chosen, the customer's own account (his bill) or the branch's expense account
  const own = bill.type === "invoice" ? accounts.find((a) => (a as any).customer_id && (a as any).customer_id === bill.partyId) : undefined;
  const debit = bill.debit ?? (!edit ? null : bill.type === "invoice" ? as(own?.id) : defaults[branchId]?.[bill.type] ?? null);
  const lines = bill.lines ?? [];
  const homeOf = (a: Account) => branches.find((b) => b.id === a.city_branch_id) ?? branches.find((b) => b.countryBranchId && b.countryBranchId === a.country_branch_id);
  const countryOfAccount = (a: Account) => a.country_id ?? homeOf(a)?.countryId ?? null, billCountry = branches.find((b) => b.id === branchId)?.countryId ?? null;
  // every account the user may see (the server gives the Super Admin all, a country its own, a branch its own); the ledger never books two
  // countries in one bill, so once the other side or a row is there the list keeps to that country. Investment and customer AR accounts of the whole company cannot be booked by a branch.
  const choices = (other?: BillAccount | null) => accounts.filter((a) => a.id !== other?.id && a.is_active !== false && a.scope !== "country" && a.scope !== "super_admin" && (!(lines.length || other) || !billCountry || !countryOfAccount(a) || countryOfAccount(a) === billCountry))
    .map((a) => ({ value: a.id, label: [a.name, homeOf(a)?.name, a.currency].filter(Boolean).join(", "), code: a.code || (a as any).account_number || undefined, keywords: (a as any).account_number || undefined }));
  /** choosing an account also books the bill in its branch, unless it already has one of the same country */
  const choose = (side: "debit" | "credit", id: string) => {
    const a = accounts.find((x) => x.id === id), home = a && (a.city_branch_id ? homeOf(a) : branches.filter((b) => b.countryBranchId === a.country_branch_id).length === 1 ? homeOf(a) : undefined);
    const move = a && home && !lines.length && (!branchId || (billCountry && countryOfAccount(a) !== billCountry));
    setBill({ ...bill, [side]: as(id), ...(move ? { branchId: home.id, branchName: home.name, baseCurrency: "" } : {}) });
  };
  const total = Math.round(lines.reduce((n, l) => n + l.total, 0) * 100) / 100;
  const goods = ((order.goods_items || []) as any[]).filter((g) => String(g.goodsName || "").trim() && (bill.type !== "warehouse" || g.warehouseName === bill.partyName));
  const gross = goods.reduce((n, g) => n + (Number(g.grossWeight || g.totalKg) || 0), 0);
  const route = [order.loading_country_name, ...((order.intermediate_stages || []) as any[]).map((s) => s.countryName), order.receiving_country_name].filter(Boolean).join(" → ");

  const worked = (() => { try { return calculateExpenseLine({ qty: Number(line.qty), unitPrice: Number(line.unitPrice), amount: Number(line.amount), currency: line.currency, baseCurrency: base, operation: line.operation, exchangeRate: Number(line.exchangeRate), taxMode: Number(line.taxPct) > 0 ? "exclusive" : "exempt", taxPct: Number(line.taxPct) }); } catch { return null; } })();
  const putLine = () => {
    if (!base) { setProblems([tt("need_branch", "Choose the branch of this bill first.")]); return; }
    const missing = [...(line.details.trim() ? [] : [tt("need_details", "Write the details of the row.")]), ...(!(Number(line.amount) > 0) && !(Number(line.qty) > 0 && Number(line.unitPrice) > 0) ? [tt("need_amount", "Write quantity and unit price, or an amount.")] : []), ...(line.currency !== base && !(Number(line.exchangeRate) > 0) ? [tt("need_rate", "Write the rate from {a} to {b}.").replace("{a}", line.currency).replace("{b}", base)] : [])];
    if (missing.length || !worked) { setProblems(missing.length ? missing : [tt("need_amount", "Write quantity and unit price, or an amount.")]); return; }
    const done: BillLine = { ...line, id: line.id || `l${Date.now()}`, amount: String(worked.originalAmount), exchangeRate: String(worked.exchangeRate), converted: worked.convertedAmount, tax: worked.taxAmount, total: worked.grandAmount };
    setBill({ ...bill, lines: line.id ? lines.map((l) => (l.id === line.id ? done : l)) : [...lines, done] });
    setLine(blankLine(base)); setProblems([]); setMessage("");
  };

  /** what is missing before the bill can be saved, or booked */
  const ready = (whole: boolean) => {
    const missing = [...(branchId ? [] : [tt("need_branch", "Choose the branch of this bill first.")]), ...(line.details.trim() ? [tt("row_not_added", "One row is written but not added. Press Add Row first.")] : []),
      ...(whole ? [...(lines.length ? [] : [tt("need_row", "Add at least one row.")]), ...(debit ? [] : [tt("need_debit_pick", "Select the debit (DR) account.")]), ...(bill.credit ? [] : [tt("need_credit", "Select the credit (CR) account.")]), ...(debit && bill.credit?.id === debit.id ? [tt("same_account", "DR and CR must be two different accounts.")] : [])] : [])];
    setProblems(missing);
    return !missing.length;
  };

  const act = async (action: "save" | "transfer" | "post" | "return", then?: () => void) => {
    if (action !== "post" && action !== "return" && !ready(action !== "save")) return;
    if (action === "return" && !reason.trim()) { setProblems([tt("need_reason", "Write why the bill is returned.")]); return; }
    setBusy(true); setProblems([]); setMessage("");
    try {
      const next = await apiPost<{ expense_bills: OrderExpenseBill[]; customer_bill?: OrderExpenseBill }>(`/api/erp/clearing-agent/customer-order/${order.id}/bills`, {
        action, key: bill.key, reason: reason.trim() || undefined, ...(action === "save" || action === "transfer" ? { bill: { date: bill.date, remarks: bill.remarks, lines, branchId, debit, credit: bill.credit ?? null } } : {})
      });
      await onBills(next.expense_bills, next.customer_bill);
      setBill(billByKey({ ...order, expense_bills: next.expense_bills, customer_bill: next.customer_bill ?? order.customer_bill }, bill.key)); setAsk(""); setReason("");
      setMessage({ save: tt("bill_saved", "Bill saved."), transfer: tt("bill_transferred", "Bill transferred. It is in the Roznamcha in red until an admin posts it."), post: tt("bill_posted", "Bill posted. DR and CR are in the ledger."), return: tt("bill_returned", "Bill returned to the branch.") }[action]);
      if (action === "return") setView(false);
      then?.();
    } catch (e: any) { setProblems([e?.message || tt("err_bill", "The bill was not saved. Try again.")]); } finally { setBusy(false); }
  };

  const card = "flex min-w-0 flex-col rounded-2xl border border-t-[3px] border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900";
  const head = (n: number, name: string, icon: ReactNode, tone = "text-slate-700 dark:text-slate-200") => <h2 className={`m-0 mb-2 flex items-center gap-1.5 border-b border-slate-100 pb-2 text-xs font-bold dark:border-slate-800 ${tone}`}>{icon}{n}. {name}</h2>;
  const facts = (rows: Array<[string, ReactNode]>) => <dl className="m-0 space-y-1.5 text-xs">{rows.filter(([, v]) => v !== "" && v != null).map(([k, v]) => <div key={k} className="flex items-start justify-between gap-3"><dt className="shrink-0 text-slate-500 dark:text-slate-400">{k}</dt><dd className="m-0 min-w-0 break-words text-end font-semibold text-slate-900 dark:text-white">{v}</dd></div>)}</dl>;
  const accountFacts = (a: BillAccount | null | undefined) => { const full = accounts.find((x) => x.id === a?.id); return a && facts([[tt("account_no", "Account No."), a.code], [tt("account_name", "Account Name"), a.name], [tt("currency", "Currency"), full?.currency || ""], [tt("current_balance", "Balance"), full?.current_balance == null ? "" : amount(Number(full.current_balance))]]); };
  const box = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white";
  const cap = "mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-300";
  const topButton = "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold disabled:opacity-60";
  const th = "whitespace-nowrap px-2.5 py-2 font-bold", num = "whitespace-nowrap px-2.5 py-2 text-end tabular-nums";
  const party: [string, string] = [bill.partyKind === "branch" ? tt("branch", "Branch") : bill.partyKind === "truck" ? tt("transport_company", "Transport Company") : bill.partyKind === "warehouse" ? tt("bill_warehouse", "Warehouse") : bill.partyKind === "customer" ? tt("customer", "Customer") : bill.partyKind === "other" ? tt("bill_for", "Bill For") : tt("other_office_account", "Other Office Account"), [bill.partyName, bill.accountNo].filter(Boolean).join(", ")];

  const print = () => void openOrderBillPrint({ lang: lang as never, order, bill: { ...bill, debit, amount: String(total) } });
  const stepWords: Record<string, [string, string]> = { amount: [tt("amount_written", "Amount written"), tt("write_amount", "Write the amount")], accounts: [tt("accounts_chosen", "DR and CR accounts chosen"), tt("choose_accounts", "Choose the DR and CR accounts")], sent: [tt("sent_admin", "Transferred to the Roznamcha"), tt("send_admin", "Transfer it to the Roznamcha")], posted: [tt("in_ledger", "Posted in the ledger"), tt("post_ledger", "Admin posts it in the ledger")] };
  const done = billSteps({ ...bill, debit, amount: String(total) }), at0 = done.findIndex((s) => !s.done);
  const steps: PaperStep[] = done.map((s, i) => ({ key: s.key, title: stepWords[s.key][s.done ? 0 : 1], state: s.done ? "done" : i === at0 ? "now" : "later", who: s.done ? s.by : undefined, at: s.done && s.at ? when(s.at) : undefined }));

  return createPortal(
    <div role="dialog" data-over-paper data-full-page aria-modal="true" aria-label={billKindName(lang, bill.type, bill.hired)} data-testid="bill-form" dir={["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr"} className="fixed inset-0 z-[80] overflow-y-auto bg-slate-100 p-3 !pb-24 text-slate-900 sm:p-4 dark:bg-slate-950 dark:text-white">
      <div className={`mx-auto space-y-3 ${view ? "max-w-[1110px]" : "max-w-[1700px]"}`}>
        <header className="flex flex-wrap items-center gap-2 rounded-2xl bg-blue-900 px-4 py-3 text-white">
          <FileText className="h-5 w-5" />
          <div className="me-auto min-w-0"><h1 className="m-0 text-base font-bold">{bill.type !== "invoice" && <span dir="ltr" className="me-2 font-mono">{billNumber(order, bill)}</span>}{billKindName(lang, bill.type, bill.hired)}</h1><p className="m-0 text-xs text-blue-200">{billWork(lang, bill)} · <span dir="ltr">{order.order_no}</span></p></div>
          <BillStatusChip lang={lang} bill={bill} />
          {view && <StepsButton lang={lang} on={showSteps} onPress={() => setShowSteps(!showSteps)} />}
          <Popover open={menu} onOpenChange={setMenu}><PopoverTrigger asChild><button type="button" data-testid="bill-menu" aria-label={tt("more", "More")} className="order-last grid h-9 w-9 place-items-center rounded-lg border border-blue-400 text-white hover:bg-blue-800"><MoreVertical className="h-4 w-4" /></button></PopoverTrigger><PopoverContent align="end" className="z-[85] w-56 p-1.5 text-xs text-slate-900 dark:text-white">
            {([...(edit && view ? [["edit", tt("edit_bill", "Edit bill"), <Pencil key="i" className="h-4 w-4 text-slate-500" />, () => { setView(false); setProblems([]); }]] : []), ["print", tt("print_word", "Print"), <Printer key="i" className="h-4 w-4 text-slate-500" />, print], ["pdf", tt("pdf_word", "PDF"), <FileDown key="i" className="h-4 w-4 text-slate-500" />, print]] as Array<[string, string, ReactNode, () => void]>).map(([k, label, icon, press]) => <button key={k} type="button" data-testid={`bill-${k}`} onClick={() => { setMenu(false); press(); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">{icon}{label}</button>)}</PopoverContent></Popover>
          <button type="button" onClick={onClose} className={`${topButton} bg-white text-blue-900`}><ArrowLeft className="h-4 w-4 rtl:rotate-180" />{tt("back", "Back")}</button>
        </header>
        {view && onOpenBill && bill.type !== "invoice" && <BillTabs lang={lang} order={order} current={bill.key} onOpen={onOpenBill} />}

        {bill.status === "returned" && <p className="m-0 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">{tt("returned_why", "Returned by the admin")}: {bill.returnReason}</p>}
        {bill.status === "with_admin" && <p className="m-0 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">{tt("sent_by_at", "Transferred by {name}, {at}").replace("{name}", bill.sentBy || "—").replace("{at}", when(bill.sentAt))}. {admin ? tt("admin_check", "Check the bill, then post it or return it.") : tt("wait_admin", "Waiting for the branch, country or Super Admin. DR and CR are not in the ledger yet.")}</p>}
        {message && <p role="status" className="m-0 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"><CheckCircle2 className="h-4 w-4" />{message}</p>}
        {problems.length > 0 && <ul role="alert" className="m-0 list-none space-y-1 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}

        {view && <div className={showSteps ? "grid items-start justify-center gap-4 lg:grid-cols-[270px_minmax(0,820px)]" : ""}>
          {showSteps && <SideCard title={tt("where_now", "Where It Is Now")}><StepList steps={steps} /></SideCard>}
          <PaperSheet lang={lang} testId="bill-view" mark={JSON.stringify([bill, debit, total])} html={() => orderBillHtml(lang as never, order, { ...bill, debit, amount: String(total) })} />
        </div>}
        {!view && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <section className={`${card} border-t-indigo-500`}>{head(1, tt("card_branch", "Branch & Bill For"), <Building2 className="h-3.5 w-3.5" />)}
            {facts([[tt("user", "User"), session?.userName || "—"], [tt("date", "Date"), edit ? <input key="d" type="date" aria-label={tt("date", "Date")} value={bill.date || ""} onChange={(e) => setBill({ ...bill, date: e.target.value })} className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-800" /> : bill.date], party, [tt("booked_in", "Booked in Branch"), edit && !lines.length ? "" : bill.branchName ?? ""], [tt("branch_user_label", "Branch User"), bill.userName], [tt("work", "Work"), billWork(lang, bill)], [tt("base_currency", "Base Currency"), base]])}
            {edit && !lines.length && <div className="mt-2" data-testid="bill-branch"><SearchSelect label={`${tt("booked_in", "Booked in Branch")} *`} value={branchId} placeholder={tt("select_branch", "Select branch...")} options={branches.map((b) => ({ value: b.id, label: b.name }))} onValueChange={(id) => setBill({ ...bill, branchId: id, branchName: branches.find((b) => b.id === id)?.name ?? "", baseCurrency: "", debit: null, credit: null })} /></div>}
          </section>
          <section className={`${card} border-t-sky-500`}>{head(2, tt("card_bill_info", "Bill Info"), <FileText className="h-3.5 w-3.5" />)}
            {bill.serials && <BillSerials lang={lang} serials={bill.serials} />}
            <div className="mt-2">{facts([[tt("order_no", "Order No."), <span key="o" dir="ltr">{order.order_no}</span>], [tt("voucher_no", "Voucher No."), bill.voucherNo]])}</div>
          </section>
          <section data-testid="bill-debit" className={`${card} border-t-blue-600`}>{head(3, tt("card_debit", "Debit Account (DR)"), <ArrowRight className="h-3.5 w-3.5" />, "text-blue-700 dark:text-blue-300")}
            {edit && <div className="mb-2"><SearchSelect label={`${tt("charged_to", "Charge to account")} *`} value={debit?.id || ""} placeholder={tt("select_erp_account", "Account no. or name...")} options={choices(bill.credit)} onValueChange={(id) => choose("debit", id)} /></div>}
            {debit ? accountFacts(debit) : <p className="m-0 text-xs font-semibold text-rose-700 dark:text-rose-300">{tt("not_chosen", "Not chosen")}</p>}
            <h3 className="m-0 mb-1.5 mt-3 border-t border-slate-100 pt-2 text-xs font-bold dark:border-slate-800">{tt("bill_customer_title", "Customer of this bill")}</h3>
            {facts([[tt("customer", "Customer"), order.customer_name || "—"], [tt("phone", "Phone"), order.customer_phone ? <span key="p" dir="ltr">{order.customer_phone}</span> : ""], [tt("route", "Route"), route]])}
          </section>
          <section data-testid="bill-credit" className={`${card} border-t-emerald-600`}>{head(4, tt("card_credit", "Credit Account (CR)"), <Landmark className="h-3.5 w-3.5" />, "text-emerald-700 dark:text-emerald-300")}
            {edit && <div className="mb-2"><SearchSelect label={`${bill.type === "invoice" ? tt("income_account", "Income account") : tt("paid_from", "Money goes from")} *`} value={bill.credit?.id || ""} placeholder={tt("select_erp_account", "Account no. or name...")} options={choices(bill.debit)} onValueChange={(id) => choose("credit", id)} /></div>}
            {bill.credit ? accountFacts(bill.credit) : <p className="m-0 text-xs text-slate-500 dark:text-slate-400">{tt("credit_hint", "This account is credited when the admin posts the bill.")}</p>}
          </section>
          <section className={`${card} border-t-amber-500`}>{head(5, tt("card_goods", "Goods & Summary"), <Boxes className="h-3.5 w-3.5" />)}
            <ul className="m-0 mb-2 list-none space-y-1 p-0 text-xs">{goods.length ? goods.map((g, i) => <li key={i} className="flex justify-between gap-3"><span className="min-w-0 break-words font-semibold">{g.goodsName}</span><span className="shrink-0 text-slate-600 dark:text-slate-300">{Number(g.quantity).toLocaleString("en-US")} {g.unit}</span></li>) : <li className="text-slate-500">{tt("no_goods_yet", "No goods added yet")}</li>}</ul>
            <div className="border-t border-slate-100 pt-2 dark:border-slate-800">{facts([[tt("total_gross_weight_col", "Total Gross Weight"), gross ? `${gross.toLocaleString("en-US")} kg` : ""], [tt("truck", "Truck"), partsWithTruck(order).map((p) => p.carrier.truckNumber).join(", ")], [tt("rows", "Rows"), String(lines.length)], [tt("bill_total", "Bill Total"), `${amount(total)} ${base}`]])}</div>
          </section>
        </div>}

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {edit && !view && (
            <form onSubmit={(e) => { e.preventDefault(); putLine(); }} data-testid="bill-entry" className="grid grid-cols-2 items-end gap-2.5 border-b border-slate-200 p-3.5 sm:grid-cols-4 xl:grid-cols-[minmax(200px,3fr)_repeat(3,minmax(80px,1fr))_90px_175px_120px_minmax(100px,1fr)_auto] dark:border-slate-800">
              <label className="col-span-2 xl:col-span-1"><span className={cap}>{tt("details", "Details")} *</span><input data-testid="line-details" value={line.details} onChange={(e) => setLine({ ...line, details: e.target.value })} className={box} /></label>
              <label><span className={cap}>{tt("qty", "Qty")}</span><input data-testid="line-qty" type="number" min="0" step="any" dir="ltr" value={line.qty} onChange={(e) => setLine({ ...line, qty: e.target.value })} className={box} /></label>
              <label><span className={cap}>{tt("unit_price", "Unit Price")}</span><input data-testid="line-price" type="number" min="0" step="any" dir="ltr" value={line.unitPrice} onChange={(e) => setLine({ ...line, unitPrice: e.target.value })} className={box} /></label>
              <label><span className={cap}>{tt("amount", "Amount")}</span><input data-testid="line-amount" type="number" min="0" step="any" dir="ltr" readOnly={Number(line.qty) > 0 && Number(line.unitPrice) > 0} value={Number(line.qty) > 0 && Number(line.unitPrice) > 0 ? String(worked?.originalAmount ?? "") : line.amount} onChange={(e) => setLine({ ...line, amount: e.target.value })} className={`${box} read-only:bg-slate-100 dark:read-only:bg-slate-900`} /></label>
              <label><span className={cap}>{tt("currency", "Currency")}</span><select value={line.currency} onChange={(e) => setLine({ ...line, currency: e.target.value, exchangeRate: "" })} className={box}>{[...new Set([base, line.currency, ...currencies])].filter(Boolean).map((c) => <option key={c}>{c}</option>)}</select></label>
              <div><span className={cap}>{tt("rate_to", "Rate to {c}").replace("{c}", base || "—")}</span><div className="flex gap-1"><select aria-label={tt("operation_sign", "Multiply or divide")} disabled={line.currency === base} value={line.operation} onChange={(e) => setLine({ ...line, operation: e.target.value as "*" | "/" })} className={`${box} !w-[68px] shrink-0 disabled:opacity-50`}><option value="*">×</option><option value="/">÷</option></select><input aria-label={tt("exchange_rate", "Exchange rate")} type="number" min="0" step="any" dir="ltr" disabled={line.currency === base} value={line.currency === base ? "1" : line.exchangeRate} onChange={(e) => setLine({ ...line, exchangeRate: e.target.value })} className={`${box} disabled:opacity-50`} /></div></div>
              <label><span className={cap}>{tt("tax_pct", "Tax %")}</span><select data-testid="line-tax" value={line.taxCode || ""} onChange={(e) => { const tax = at?.taxOptions.find((x) => x.code === e.target.value); setLine({ ...line, taxCode: tax?.code ?? "", taxPct: tax ? String(tax.rate) : "" }); }} className={box}><option value="">{tt("no_tax", "No tax")}</option>{(at?.taxOptions ?? []).map((x) => <option key={x.code} value={x.code}>{x.name} ({x.rate}%)</option>)}</select></label>
              <div><span className={cap}>{tt("total", "Total")}{base ? ` (${base})` : ""}</span><output className="flex h-9 items-center justify-end rounded-lg bg-slate-100 px-2.5 text-xs font-bold tabular-nums dark:bg-slate-800">{worked ? amount(worked.grandAmount) : "0.00"}</output></div>
              <div className="flex gap-1.5"><button type="submit" className={`${topButton} bg-blue-700 text-white hover:bg-blue-800`}><Plus className="h-4 w-4" />{line.id ? tt("update_row", "Update Row") : tt("add_row", "Add Row")}</button>{line.id && <button type="button" onClick={() => setLine(blankLine(base))} className={`${topButton} border border-slate-300 dark:border-slate-700`}>{tt("cancel", "Cancel")}</button>}</div>
            </form>
          )}
          {!view && <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs" data-testid="bill-lines">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300"><tr>
                <th className={`${th} text-start`}>{tt("no", "No.")}</th><th className={`${th} text-start`}>{tt("details", "Details")}</th>{[tt("qty", "Qty"), tt("unit_price", "Unit Price"), tt("amount", "Amount"), tt("rate", "Rate"), tt("converted", "Converted"), tt("tax_pct", "Tax %"), tt("tax_amount", "Tax Amount"), `${tt("total", "Total")}${base ? ` (${base})` : ""}`].map((h) => <th key={h} className={`${th} text-end`}>{h}</th>)}{edit && <th className={th}><span className="sr-only">{tt("actions_col", "Actions")}</span></th>}
              </tr></thead>
              <tbody>
                {!lines.length && <tr><td colSpan={edit ? 11 : 10} className="px-3 py-10 text-center text-slate-500">{edit ? tt("no_rows", "No rows yet. Write the details and amount above, then press Add Row.") : tt("no_rows_short", "No rows.")}</td></tr>}
                {lines.map((l, i) => (
                  <tr key={l.id} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="px-2.5 py-2">{i + 1}</td><td className="min-w-[180px] px-2.5 py-2 font-semibold">{l.details}</td>
                    <td className={num}>{Number(l.qty) ? Number(l.qty).toLocaleString("en-US") : "—"}</td><td className={num}>{Number(l.unitPrice) ? amount(Number(l.unitPrice)) : "—"}</td><td className={num}>{amount(Number(l.amount))} {l.currency}</td><td className={num}>{l.currency === base ? "1" : `${l.operation === "/" ? "÷" : "×"} ${l.exchangeRate}`}</td><td className={num}>{amount(l.converted)}</td><td className={num}>{Number(l.taxPct) || "—"}</td><td className={num}>{l.tax ? amount(l.tax) : "—"}</td><td className={`${num} font-bold`}>{amount(l.total)}</td>
                    {edit && <td className="whitespace-nowrap px-2.5 py-1.5 text-end"><button type="button" aria-label={`${tt("edit", "Edit")} ${l.details}`} onClick={() => setLine({ ...l })} className="rounded p-1.5 text-blue-700 hover:bg-blue-50 dark:text-blue-300"><Pencil className="h-3.5 w-3.5" /></button><button type="button" aria-label={`${tt("remove", "Remove")} ${l.details}`} onClick={() => { setBill({ ...bill, lines: lines.filter((x) => x.id !== l.id) }); if (line.id === l.id) setLine(blankLine(base)); }} className="rounded p-1.5 text-rose-700 hover:bg-rose-50 dark:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button></td>}
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="bg-slate-50 text-sm font-bold dark:bg-slate-800"><td colSpan={9} className="px-2.5 py-2.5 text-end">{tt("grand_total", "Grand Total")}</td><td className={`${num} py-2.5`} data-testid="bill-total">{amount(total)} {base}</td>{edit && <td />}</tr></tfoot>
            </table>
          </div>}

          {(ask === "post" || bill.status === "with_admin" || bill.status === "posted") && debit && bill.credit && (
            <table data-testid="bill-voucher" className={`w-full border-collapse border-t border-slate-200 text-xs dark:border-slate-800 ${bill.status === "posted" ? "" : "text-rose-700 dark:text-rose-300"}`}>
              <thead className={bill.status === "posted" ? "text-slate-500" : ""}><tr><th className={`${th} !whitespace-normal text-start`}>{bill.status === "posted" ? tt("posted_by_at", "Posted by {name}, {at}").replace("{name}", bill.postedBy || "—").replace("{at}", when(bill.postedAt)) : tt("not_posted_yet", "Not posted yet: this DR and CR go to the ledger when an admin posts the bill")}</th><th className={`${th} text-end`}>DR ({base})</th><th className={`${th} text-end`}>CR ({base})</th></tr></thead>
              <tbody><tr><td className="px-2.5 py-2 font-semibold">{debit.code} {debit.name}</td><td className={`${num} font-bold`}>{amount(total)}</td><td /></tr><tr><td className="px-2.5 py-2 font-semibold">{bill.credit.code} {bill.credit.name}</td><td /><td className={`${num} font-bold`}>{amount(total)}</td></tr></tbody>
            </table>
          )}
          {ask === "return" && <label className="block border-t border-slate-200 p-3.5 dark:border-slate-800"><span className={cap}>{tt("return_reason_label", "Why is it returned?")} *</span><input data-testid="return-reason" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} className={box} /></label>}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 p-3.5 dark:border-slate-800">
            {edit && !view && <label className="me-auto flex min-w-[240px] flex-1 items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">{tt("remarks", "Remarks")}<input value={bill.remarks || ""} onChange={(e) => setBill({ ...bill, remarks: e.target.value })} className={`${box} max-w-md`} /></label>}
            {!edit && bill.remarks && <p className="m-0 me-auto text-xs"><b>{tt("remarks", "Remarks")}: </b>{bill.remarks}</p>}
            {edit && !view && <><button type="button" disabled={busy} onClick={() => void act("save")} className={`${topButton} border border-slate-300 dark:border-slate-700`}><Save className="h-4 w-4" />{tt("save", "Save")}</button><button type="button" data-testid="view-bill" disabled={busy} onClick={() => { if (ready(true)) void act("save", () => { setMessage(""); setView(true); }); }} className={`${topButton} bg-blue-700 text-white hover:bg-blue-800`}><Eye className="h-4 w-4" />{tt("save_view", "Save and view the bill")}</button></>}
            {edit && view && <><p className="m-0 me-auto text-xs font-semibold text-slate-600 dark:text-slate-300">{tt("view_check", "Check the bill. If it is right, transfer it to the Roznamcha.")}</p><button type="button" data-testid="back-to-entry" onClick={() => { setView(false); setProblems([]); }} className={`${topButton} border border-slate-300 dark:border-slate-700`}><Pencil className="h-4 w-4" />{tt("change_bill", "Change")}</button><button type="button" data-testid="transfer-bill" disabled={busy} onClick={() => void act("transfer")} className={`${topButton} bg-blue-700 text-white hover:bg-blue-800`}><Send className="h-4 w-4 rtl:-scale-x-100" />{tt("transfer_roznamcha", "Transfer to Roznamcha")}</button></>}
            {bill.status === "with_admin" && admin && (ask ? <>
              <button type="button" onClick={() => { setAsk(""); setProblems([]); }} className={`${topButton} border border-slate-300 dark:border-slate-700`}>{tt("cancel", "Cancel")}</button>
              {ask === "post" ? <button type="button" disabled={busy} onClick={() => void act("post")} className={`${topButton} bg-emerald-700 text-white hover:bg-emerald-800`}><CheckCircle2 className="h-4 w-4" />{tt("yes_post", "Yes, post to ledger")}</button> : <button type="button" disabled={busy} onClick={() => void act("return")} className={`${topButton} bg-rose-700 text-white hover:bg-rose-800`}><Undo2 className="h-4 w-4" />{tt("return_bill", "Return Bill")}</button>}
            </> : <>
              <button type="button" onClick={() => setAsk("return")} className={`${topButton} border border-rose-300 text-rose-800 dark:text-rose-300`}><Undo2 className="h-4 w-4" />{tt("return_bill", "Return Bill")}</button>
              <button type="button" onClick={() => setAsk("post")} className={`${topButton} bg-emerald-700 text-white hover:bg-emerald-800`}><CheckCircle2 className="h-4 w-4" />{tt("post_bill", "Post Bill")}</button>
            </>)}
          </div>
        </section>
      </div>
    </div>, document.body);
}
