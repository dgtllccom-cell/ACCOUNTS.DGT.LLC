"use client";

/**
 * P/S General Transfer Journal → Transfer form → "Transfer to General Expenses Journal" (owner 14-Dec-2026).
 *
 * The owner picks an expense bill type from ONE dropdown (Clearing Agent, Truck, Customs, Shipping Line, Other):
 *  - Clearing Agent asks the agent's Country → Main branch → City branch → User (the ERP's own branch / user lists);
 *  - every other type is completed in the standard Expenses Bill form, whose account dropdown is the ERP's account list.
 * "Complete & Save this bill" opens the existing linked Expenses Bill form (same calculator, tax, accounts and posting rules —
 * nothing is duplicated). Each saved bill appears here with a green tick and its own serial (AGT- / TRK- / CUS- / SHL- / OTH-);
 * then the next type can be added. The first bill routes the load to Bill Expenses through the lane service
 * (route_bill_expenses: payment rule, scope, audit event and duplicate guard all stay on the server).
 */

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Plus } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api/client";
import { EXPENSE_KINDS, type ExpenseKind } from "@/lib/expenses/linked-expense-kinds";
import { ExpensesBillEntryForm } from "@/features/roznamcha/components/expenses-bill-entry-form";
import type { SupportedLanguage } from "@/lib/i18n/languages";

type Row = Record<string, any>;
type LinkedBill = { id: string; serialNo: string; kind: ExpenseKind | null; total: number; currency: string; transferred: boolean };

const inputCls =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

export function LaneExpenseBillsPanel({
  T,
  s,
  load,
  onRouted,
}: {
  T: (k: string, fb: string) => string;
  s: any;
  load: Row;
  /** called once the load is routed to Bill Expenses (first bill saved) */
  onRouted?: (billExpenseId: string) => void;
}) {
  const kindLabel = (k: string) => s.tGlobal(`ebl.kind_${k}`, k.replace(/_/g, " "));
  const [kind, setKind] = useState<ExpenseKind | "">("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [data, setData] = useState<{ billExpense: Row; debitAccount: Row | null; linkedBills: LinkedBill[] } | null>(null);
  const [formKind, setFormKind] = useState<ExpenseKind | null>(null);

  // Clearing Agent: the agent's country / branch / user, from the ERP's own lists.
  const [countries, setCountries] = useState<Row[]>([]);
  const [mains, setMains] = useState<Row[]>([]);
  const [cities, setCities] = useState<Row[]>([]);
  const [users, setUsers] = useState<Row[]>([]);
  const [countryId, setCountryId] = useState("");
  const [mainId, setMainId] = useState("");
  const [cityId, setCityId] = useState("");
  const [userId, setUserId] = useState("");

  const isAgent = kind === "clearing_agent";

  useEffect(() => {
    if (!isAgent || countries.length) return;
    apiGet<{ countries: Row[] }>("/api/branch-management/countries").then((r) => setCountries(r.countries ?? [])).catch(() => undefined);
  }, [isAgent, countries.length]);
  useEffect(() => {
    setMains([]); setMainId(""); setCities([]); setCityId("");
    if (countryId) apiGet<{ countryBranches: Row[] }>(`/api/branch-management/country-branches?countryId=${countryId}`).then((r) => setMains(r.countryBranches ?? [])).catch(() => undefined);
  }, [countryId]);
  useEffect(() => {
    setCities([]); setCityId("");
    if (mainId) apiGet<{ cityBranches: Row[] }>(`/api/branch-management/city-branches?countryBranchId=${mainId}`).then((r) => setCities(r.cityBranches ?? [])).catch(() => undefined);
  }, [mainId]);
  useEffect(() => {
    if (!isAgent) return;
    setUserId("");
    const q = new URLSearchParams();
    if (countryId) q.set("countryId", countryId);
    if (mainId) q.set("branchId", mainId);
    if (cityId) q.set("cityBranchId", cityId);
    apiGet<{ users: Row[] }>(`/api/erp/users/eligible-assignees${q.size ? `?${q}` : ""}`).then((r) => setUsers(r.users ?? [])).catch(() => setUsers([]));
  }, [isAgent, countryId, mainId, cityId]);

  const loadBillExpense = useCallback(async (billExpenseId: string) => {
    const d = await apiGet<{ billExpense: Row; debitAccount: Row | null; linkedBills: LinkedBill[] }>(`/api/erp/bill-expenses/${encodeURIComponent(billExpenseId)}`);
    setData({ billExpense: d.billExpense, debitAccount: d.debitAccount ?? null, linkedBills: d.linkedBills ?? [] });
    return d;
  }, []);

  // A load already routed to Bill Expenses shows its saved bills straight away.
  useEffect(() => {
    if (load?.expense_transfer_destination !== "bill_expenses") return;
    apiPost<{ billExpenseId: string }>("/api/erp/purchases/lane", { action: "route_bill_expenses", laneId: load.id })
      .then((r) => (r.billExpenseId ? loadBillExpense(r.billExpenseId) : null))
      .catch(() => undefined);
  }, [load?.id, load?.expense_transfer_destination, loadBillExpense]);

  const agentUser = users.find((u) => String(u.id) === userId);
  const agentRef = isAgent
    ? [
        T("exb_agent_ref", "Clearing Agent"),
        agentUser?.full_name || agentUser?.name || agentUser?.email || "",
        cities.find((c) => String(c.id) === cityId)?.name || mains.find((c) => String(c.id) === mainId)?.name || "",
        countries.find((c) => String(c.id) === countryId)?.name || "",
      ].filter(Boolean).join(" · ")
    : "";

  async function openForm() {
    if (!kind) return;
    if ((data?.linkedBills ?? []).some((b) => b.kind === kind) && !window.confirm(s.tGlobal("ebl.kind_again", "This bill type is already added. Add another one?"))) return;
    if (isAgent && (!countryId || !mainId || !cityId || !userId)) { setErr(T("exb_pick_agent", "Choose the agent's country, branch and user first.")); return; }
    setBusy(true); setErr(null); setJustSaved(false);
    try {
      // idempotent on the server: the same Bill Expenses register row every time for this load
      const r = await apiPost<{ billExpenseId: string }>("/api/erp/purchases/lane", { action: "route_bill_expenses", laneId: load.id });
      if (!r.billExpenseId) throw new Error(T("exb_no_register", "This bill is not eligible for Bill Expenses yet."));
      const d = await loadBillExpense(r.billExpenseId);
      if (!d.debitAccount) throw new Error(T("exb_no_debit", "The original bill has no account to debit. Open the bill and set its account first."));
      onRouted?.(r.billExpenseId);
      setFormKind(kind);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function afterSaved() {
    const id = data?.billExpense?.id;
    setFormKind(null);
    if (id) await loadBillExpense(id).catch(() => undefined);
    setKind(""); setJustSaved(true);
  }

  const bills = data?.linkedBills ?? [];
  const countOf = (k: string) => bills.filter((b) => b.kind === k).length;
  const be = data?.billExpense;

  return (
    <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 dark:border-indigo-900 dark:bg-indigo-950/30" data-testid="lane-expense-bills">
      <div className="flex items-center justify-between">
        <p className="text-[12px] font-black text-indigo-900 dark:text-indigo-200">{T("exb_title", "Expense bills")}</p>
        <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
          <bdi>{bills.length}</bdi> {T("exb_saved", "saved")}
        </span>
      </div>

      {bills.map((b, i) => (
        <div key={b.id} className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-white px-2.5 py-2 dark:border-emerald-900 dark:bg-slate-900" data-testid="lane-expense-bill-row">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white"><Check className="h-3.5 w-3.5" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-bold"><span className="me-1 rounded bg-violet-600 px-1.5 py-px text-[10px] font-extrabold text-white" dir="ltr">TX-{i + 1}</span>{kindLabel(b.kind || "other")}</div>
            <div className="truncate text-[11px] text-slate-600 dark:text-slate-400" dir="ltr">{b.currency} {Number(b.total || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          </div>
          <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-400" dir="ltr">{b.serialNo}</span>
        </div>
      ))}

      <div>
        <label htmlFor="exb-kind" className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">{T("exb_kind", "Expense bill type")} *</label>
        <select id="exb-kind" value={kind} onChange={(e) => { setKind(e.target.value as ExpenseKind | ""); setJustSaved(false); setErr(null); }} className={inputCls} data-testid="lane-expense-kind">
          <option value="">{T("exb_select_kind", "— Select bill type —")}</option>
          {EXPENSE_KINDS.map((k) => (
            <option key={k} value={k}>{countOf(k) ? `✓ ${kindLabel(k)} (${countOf(k)})` : kindLabel(k)}</option>
          ))}
        </select>
      </div>

      {isAgent && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label htmlFor="exb-country" className="mb-1 block text-[11px] font-bold">{T("country", "Country")} *</label>
            <select id="exb-country" value={countryId} onChange={(e) => setCountryId(e.target.value)} className={inputCls}>
              <option value="">—</option>
              {countries.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="exb-main" className="mb-1 block text-[11px] font-bold">{T("main_branch", "Main branch")} *</label>
            <select id="exb-main" value={mainId} onChange={(e) => setMainId(e.target.value)} className={inputCls} disabled={!countryId}>
              <option value="">—</option>
              {mains.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="exb-city" className="mb-1 block text-[11px] font-bold">{T("city_branch", "City branch")} *</label>
            <select id="exb-city" value={cityId} onChange={(e) => setCityId(e.target.value)} className={inputCls} disabled={!mainId}>
              <option value="">—</option>
              {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="exb-user" className="mb-1 block text-[11px] font-bold">{T("exb_agent_user", "User (Clearing Agent)")} *</label>
            <select id="exb-user" value={userId} onChange={(e) => setUserId(e.target.value)} className={inputCls} disabled={!mainId}>
              <option value="">—</option>
              {users.map((u) => <option key={u.id} value={u.id}>{u.full_name || u.name || u.email}</option>)}
            </select>
          </div>
        </div>
      )}

      {kind && !isAgent && (
        <p className="text-[11px] text-slate-600 dark:text-slate-400">{T("exb_account_hint", "The Account No. is chosen in the bill form, from the ERP account list.")}</p>
      )}

      {err && <p role="alert" className="text-[12px] font-semibold text-rose-700 dark:text-rose-400">{err}</p>}

      {kind && (
        <button type="button" onClick={() => void openForm()} disabled={busy}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-[13px] font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
          data-testid="lane-expense-open-form">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
          {T("exb_open_form", "Complete & Save this bill")} <span dir="ltr">→ TX-{bills.length + 1}</span>
        </button>
      )}
      {justSaved && !kind && (
        <p className="text-[11px] font-semibold text-indigo-800 dark:text-indigo-300">{T("exb_next_hint", "Saved. Pick the next bill type to add another, or close the form.")}</p>
      )}

      {formKind && be && data?.debitAccount && (
        <div className="fixed inset-0 z-[300] overflow-y-auto bg-white dark:bg-slate-950" data-testid="lane-expense-form-overlay">
          <ExpensesBillEntryForm
            lang={s.lang as SupportedLanguage}
            initialReferenceNo={formKind === "clearing_agent" ? agentRef : ""}
            linkedBill={{
              billExpenseId: be.id, billNo: be.billNo ?? "", kind: formKind, sourceModule: be.sourceModule,
              // Clearing Agent: the bill stands in the agent's branch Expenses; every other type in the load's own branch.
              ...(formKind === "clearing_agent" && cityId
                ? { countryId, countryBranchId: mainId || null, cityBranchId: cityId }
                : { countryId: be.countryId ?? null, countryBranchId: be.countryBranchId ?? null, cityBranchId: be.cityBranchId ?? null }),
              debitLedgerId: data.debitAccount.ledgerId, debitLedgerName: data.debitAccount.name,
              debitLedgerCode: data.debitAccount.code ?? null, debitLedgerCurrency: data.debitAccount.currency ?? null,
              editBill: null,
              sourceKind: be.sourceModule === "purchase_booking" || be.sourceModule === "local_purchase" ? "purchase" : be.sourceModule === "sales_booking" || be.sourceModule === "local_sales" ? "sales" : "other",
              sourceRows: [
                { key: "ebl.src_bill_no", value: String(be.billNo ?? "") },
                { key: "ebl.src_manual", value: String(be.manualBillNo ?? "") },
                { key: "ebl.src_date", value: be.transactionDate ? new Date(be.transactionDate).toLocaleDateString("en-GB") : "" },
                { key: "ebl.src_party", value: String(be.partyName || be.partyAccountNo || "") },
                { key: "ebl.src_goods", value: String(load.goods_name || "") },
                { key: "ebl.src_amount", value: `${be.currency ?? ""} ${Number(be.originalBillAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}` },
                { key: "ebl.src_branch", value: String(be.branchLabel ?? "") },
                { key: "ebl.src_country", value: String(be.countryName ?? "") },
              ],
            }}
            onLinkedClose={() => { setFormKind(null); if (be?.id) void loadBillExpense(be.id).catch(() => undefined); }}
            onLinkedSaved={() => void afterSaved()}
          />
        </div>
      )}
    </div>
  );
}
