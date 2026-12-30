"use client";

/**
 * P/S General Transfer Journal → Transfer form / Add Expense Bill → expense bill types (owner 23-Dec-2026).
 *
 * ONE drop-down of expense bill types (Clearing Agent, Truck, Customs, Shipping Line, … and names added with "+ New",
 * saved in Settings → Option Masters). Each type is saved straight to Purchase / Sales Expenses WITHOUT an amount:
 *  - Clearing Agent asks "Our office agent" (the ERP's own Country → Main branch → City branch → User) or "Others" (Account No.);
 *  - every other type is saved directly.
 * The saved type is listed under the bill in Purchase / Sales Expenses (Expense Bills (TX)); opening it there is where the
 * amount is entered, in the ordinary Expenses Bill form (calculator, tax, accounts and posting rules unchanged).
 * The first save routes the load to Bill Expenses through the lane service (payment rule, scope, audit, duplicate guard on
 * the server: add_pending_expense_bill → route_bill_expenses).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api/client";
import { EXPENSE_KINDS, isExpenseKind, type ExpenseKind } from "@/lib/expenses/linked-expense-kinds";
import { AccountSearchPicker } from "@/components/erp/account-search-picker";
import { TransferMasterSelect, isCustomValue, customName } from "@/features/purchases/components/transfer-master-select";
import type { TransferHistoryLine } from "@/features/purchases/components/lane-payment-preview";

type Row = Record<string, any>;
type LinkedBill = { id: string; serialNo: string; kind: ExpenseKind | null; total: number; currency: string; transferred: boolean; billDate?: string | null };
type PendingBill = { id: string; seq: number; kind: ExpenseKind; typeLabel: string; partyMode: string; partyLabel: string | null; createdAt: string | null };

const inputCls =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";

const day = (v?: string | null) => (v ? new Date(v).toLocaleDateString("en-GB") : "");

export function LaneExpenseBillsPanel({
  T,
  s,
  load,
  onRouted,
  onLinesChange,
}: {
  T: (k: string, fb: string) => string;
  s: any;
  load: Row;
  /** called once the load is routed to Bill Expenses (first bill type saved) */
  onRouted?: (billExpenseId: string) => void;
  /** the saved bill types, for the Transfer History card of the form */
  onLinesChange?: (lines: TransferHistoryLine[]) => void;
}) {
  const kindLabel = useCallback((k: string) => s.tGlobal(`ebl.kind_${k}`, k.replace(/_/g, " ")), [s]);
  const [choice, setChoice] = useState("");
  const [agentMode, setAgentMode] = useState<"own_office" | "others">("own_office");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [linkedBills, setLinkedBills] = useState<LinkedBill[]>([]);
  const [pendingBills, setPendingBills] = useState<PendingBill[]>([]);

  // Clearing Agent → Our office agent: country / branch / user from the ERP's own lists; Others: an Account No.
  const [countries, setCountries] = useState<Row[]>([]);
  const [mains, setMains] = useState<Row[]>([]);
  const [cities, setCities] = useState<Row[]>([]);
  const [users, setUsers] = useState<Row[]>([]);
  const [countryId, setCountryId] = useState("");
  const [mainId, setMainId] = useState("");
  const [cityId, setCityId] = useState("");
  const [userId, setUserId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [accountLabel, setAccountLabel] = useState("");

  const kind: ExpenseKind | "" = !choice ? "" : isCustomValue(choice) ? "other" : isExpenseKind(choice) ? choice : "";
  const typeLabel = !choice ? "" : isCustomValue(choice) ? customName(choice) : kindLabel(choice);
  const isAgent = kind === "clearing_agent";
  const ownOffice = isAgent && agentMode === "own_office";

  useEffect(() => {
    if (!ownOffice || countries.length) return;
    apiGet<{ countries: Row[] }>("/api/branch-management/countries").then((r) => setCountries(r.countries ?? [])).catch(() => undefined);
  }, [ownOffice, countries.length]);
  useEffect(() => {
    setMains([]); setMainId(""); setCities([]); setCityId("");
    if (countryId) apiGet<{ countryBranches: Row[] }>(`/api/branch-management/country-branches?countryId=${countryId}`).then((r) => setMains(r.countryBranches ?? [])).catch(() => undefined);
  }, [countryId]);
  useEffect(() => {
    setCities([]); setCityId("");
    if (mainId) apiGet<{ cityBranches: Row[] }>(`/api/branch-management/city-branches?countryBranchId=${mainId}`).then((r) => setCities(r.cityBranches ?? [])).catch(() => undefined);
  }, [mainId]);
  useEffect(() => {
    if (!ownOffice) return;
    setUserId("");
    const q = new URLSearchParams();
    if (countryId) q.set("countryId", countryId);
    if (mainId) q.set("branchId", mainId);
    if (cityId) q.set("cityBranchId", cityId);
    apiGet<{ users: Row[] }>(`/api/erp/users/eligible-assignees${q.size ? `?${q}` : ""}`).then((r) => setUsers(r.users ?? [])).catch(() => setUsers([]));
  }, [ownOffice, countryId, mainId, cityId]);

  const loadBillExpense = useCallback(async (billExpenseId: string) => {
    const d = await apiGet<{ linkedBills?: LinkedBill[]; pendingBills?: PendingBill[] }>(`/api/erp/bill-expenses/${encodeURIComponent(billExpenseId)}`);
    setLinkedBills(d.linkedBills ?? []);
    setPendingBills(d.pendingBills ?? []);
  }, []);

  // A load already routed to Bill Expenses shows its saved bills straight away.
  useEffect(() => {
    if (load?.expense_transfer_destination !== "bill_expenses") return;
    apiPost<{ billExpenseId: string }>("/api/erp/purchases/lane", { action: "route_bill_expenses", laneId: load.id })
      .then((r) => (r.billExpenseId ? loadBillExpense(r.billExpenseId) : null))
      .catch(() => undefined);
  }, [load?.id, load?.expense_transfer_destination, loadBillExpense]);

  // One numbered list: the completed bills (with serial and amount) and the types still waiting for their amount.
  const lines: TransferHistoryLine[] = useMemo(() => {
    const done = linkedBills.map((b) => ({ id: b.id, label: kindLabel(b.kind || "other"), serial: b.serialNo, date: day(b.billDate), pending: false, amount: `${b.currency ?? ""} ${Number(b.total || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.trim(), kind: b.kind || "other" }));
    const wait = pendingBills.map((p) => ({ id: p.id, label: p.typeLabel || kindLabel(p.kind), serial: "", date: day(p.createdAt), pending: true, amount: "", kind: p.kind }));
    return [...done, ...wait].map((l, i) => ({ ...l, n: i + 1 }));
  }, [linkedBills, pendingBills, kindLabel]);
  useEffect(() => { onLinesChange?.(lines); }, [lines, onLinesChange]);

  const countOf = (k: string) => lines.filter((l) => l.label === kindLabel(k)).length;

  const agentUser = users.find((u) => String(u.id) === userId);
  const partyLabel = !isAgent ? null : ownOffice
    ? [T("exb_own_office", "Our office agent"), agentUser?.full_name || agentUser?.name || agentUser?.email || "",
        cities.find((c) => String(c.id) === cityId)?.name || mains.find((c) => String(c.id) === mainId)?.name || "",
        countries.find((c) => String(c.id) === countryId)?.name || ""].filter(Boolean).join(" · ")
    : [T("exb_others", "Others"), accountLabel].filter(Boolean).join(" · ");

  async function save() {
    if (!kind || !typeLabel) return;
    const already = lines.some((l) => l.label === typeLabel);
    if (already && !window.confirm(s.tGlobal("ebl.kind_again", "This bill type is already added. Add another one?"))) return;
    if (ownOffice && (!countryId || !mainId || !cityId || !userId)) { setErr(T("exb_pick_agent", "Choose the agent's country, branch and user first.")); return; }
    if (isAgent && !ownOffice && !accountId) { setErr(T("exb_pick_account", "Choose the agent's Account No.")); return; }
    setBusy(true); setErr(null); setJustSaved(false);
    try {
      const r = await apiPost<{ billExpenseId: string }>("/api/erp/purchases/lane", {
        action: "add_pending_expense_bill", laneId: load.id,
        bill: {
          kind, typeLabel, partyMode: isAgent ? agentMode : "direct", partyLabel,
          ...(ownOffice ? { countryId, countryBranchId: mainId || null, cityBranchId: cityId || null, agentUserId: userId || null } : {}),
          ...(isAgent && !ownOffice ? { accountId } : {}),
        },
      });
      if (!r.billExpenseId) throw new Error(T("exb_no_register", "This bill is not eligible for Bill Expenses yet."));
      onRouted?.(r.billExpenseId);
      await loadBillExpense(r.billExpenseId).catch(() => undefined);
      setChoice(""); setJustSaved(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const modeBtn = (mode: "own_office" | "others", title: string, sub: string) => (
    <button type="button" onClick={() => { setAgentMode(mode); setErr(null); }} aria-pressed={agentMode === mode}
      data-testid={`lane-expense-agent-${mode}`}
      className={`min-h-12 rounded-lg px-3 py-1.5 text-start text-[12px] font-bold ${agentMode === mode ? "border-2 border-indigo-600 bg-white text-indigo-900 dark:bg-slate-900 dark:text-indigo-200" : "border border-slate-300 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"}`}>
      {title}<span className="block text-[11px] font-medium opacity-80">{sub}</span>
    </button>
  );

  return (
    <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 dark:border-indigo-900 dark:bg-indigo-950/30" data-testid="lane-expense-bills">
      <div className="flex items-center justify-between">
        <p className="text-[12px] font-black text-indigo-900 dark:text-indigo-200">{T("exb_title", "Expense bills")}</p>
        <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
          <bdi>{lines.length}</bdi> {T("exb_saved", "saved")}
        </span>
      </div>

      {lines.map((l) => (
        <div key={l.id} className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-white px-2.5 py-2 dark:border-emerald-900 dark:bg-slate-900" data-testid="lane-expense-bill-row">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white"><Check className="h-3.5 w-3.5" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-bold"><bdi className="me-1">{l.n} ·</bdi>{l.label} {T("exb_bill_word", "Expenses Bill")}</div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400">{l.date}{l.amount ? <span dir="ltr"> · {l.amount}</span> : null}</div>
          </div>
          {l.pending
            ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">{T("exb_amount_pending", "Amount pending")}</span>
            : <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-400" dir="ltr">{l.serial}</span>}
        </div>
      ))}

      <div>
        <label htmlFor="exb-kind" className="mb-1 block text-[11px] font-bold text-slate-700 dark:text-slate-300">{T("exb_kind", "Expense bill type")} *</label>
        <TransferMasterSelect
          id="exb-kind"
          kind="expense_bill_type"
          T={T}
          value={choice}
          onChange={(v) => { setChoice(v); setJustSaved(false); setErr(null); }}
          className={inputCls}
          testId="lane-expense-kind"
          placeholder={T("exb_select_kind", "— Select bill type —")}
          addedGroupLabel={T("tms_added_types", "Added bill types")}
          groups={[{ options: EXPENSE_KINDS.map((k) => ({ value: k, label: countOf(k) ? `✓ ${kindLabel(k)} (${countOf(k)})` : kindLabel(k) })) }]}
        />
      </div>

      {isAgent && (
        <div className="grid grid-cols-2 gap-2">
          {modeBtn("own_office", T("exb_own_office", "Our office agent"), T("exb_own_office_sub", "ERP office · Country → Branch → User"))}
          {modeBtn("others", T("exb_others", "Others"), T("exb_others_sub", "Account No."))}
        </div>
      )}

      {ownOffice && (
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

      {isAgent && !ownOffice && (
        <div data-testid="lane-expense-agent-account">
          <AccountSearchPicker
            label={`${T("exb_account_no", "Account No.")} *`}
            value={accountId}
            onValueChange={(id, acc) => { setAccountId(id); setAccountLabel([acc?.account_number || acc?.account_code || acc?.code, acc?.name || acc?.account_name].filter(Boolean).join(" · ")); }}
          />
        </div>
      )}

      {kind && (
        <p className="text-[11px] text-slate-600 dark:text-slate-400">{T("exb_no_amount_hint", "No amount here — the amount is entered when the bill is opened in Expenses.")}</p>
      )}

      {err && <p role="alert" className="text-[12px] font-semibold text-rose-700 dark:text-rose-400">{err}</p>}

      {kind && (
        <button type="button" onClick={() => void save()} disabled={busy}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-[13px] font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
          data-testid="lane-expense-open-form">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
          {T("exb_save_to_expenses", "Save to Expenses")} <bdi dir="ltr">→ {lines.length + 1}</bdi>
        </button>
      )}
      {justSaved && !kind && (
        <p className="text-[11px] font-semibold text-indigo-800 dark:text-indigo-300">{T("exb_next_hint2", "Saved. Pick the next bill type, or Confirm transfer.")}</p>
      )}
    </div>
  );
}
