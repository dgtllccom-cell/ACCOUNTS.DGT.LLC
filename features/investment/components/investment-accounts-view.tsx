"use client";

import { DemoTopBar } from "@/components/design/demo-kit";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { ErpDateRangeField } from "@/components/ui/erp-date-range-field";
import { newUuid } from "@/lib/client/new-uuid";

type PostingBranch = { id: string; code: string; name: string; domain: string; debit: boolean; credit: boolean };
type Account = {
  id: string; code: string; name: string; currency: string; status: string; operational_domain: string; country_name: string | null; branch_name: string | null;
  branch_code: string | null; investment_level?: string | null; current_balance: number | null; can_read: boolean; can_view_history: boolean; can_manage: boolean; posting_branches: PostingBranch[];
};
type Entry = {
  id: string; entry_date: string; voucher_no: string; description: string | null; debit: number; credit: number; currency: string; domain: string;
  country_name: string | null; branch_name: string | null; branch_code: string | null; user_name: string | null;
  usd_rate?: number | null; usd_debit?: number; usd_credit?: number;
};
type Visibility = "own_branch" | "selected_branches" | "all_authorized";
type Branch = { id: string; code: string; name: string; country_id: string; country_name: string; domain: string };
type Right = "canRead" | "canPostDebit" | "canPostCredit" | "canViewHistory";
type Rights = Record<Right, boolean>;
type GrantRow = { country_id: string; city_branch_id: string | null; can_read: boolean; can_post_debit: boolean; can_post_credit: boolean; can_view_history: boolean };
type Screen = ReturnType<typeof useErpScreen>;

const NO_RIGHTS: Rights = { canRead: false, canPostDebit: false, canPostCredit: false, canViewHistory: false };
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const field = "h-11 w-full rounded-md border border-input bg-background px-3 text-sm";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new Error("request failed");
  return (body.data ?? body) as T;
}

function domainLabel(s: Screen, domain: string) {
  return domain === "shipping" ? s.t("shipping", "Shipping Line") : domain === "both" ? s.t("both", "Business + Shipping Line") : s.t("business", "Business");
}

export function InvestmentAccountsView({ lang }: { lang?: SupportedLanguage }) {
  const s = useErpScreen("invacc", lang);
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<"journal" | "post" | "access">("journal");

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const data = await call<{ accounts: Account[] }>("/api/erp/investment-accounts");
      setAccounts(data.accounts);
      setSelectedId((id) => (data.accounts.some((a) => a.id === id) ? id : data.accounts[0]?.id ?? null));
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const selected = accounts?.find((a) => a.id === selectedId) ?? null;
  const tabs = selected
    ? ([["journal", s.t("tab_journal", "Journal"), true], ["post", s.t("tab_post", "Post Debit / Credit"), selected.posting_branches.length > 0], ["access", s.t("tab_access", "Permissions"), selected.can_manage]] as const).filter((t) => t[2])
    : [];
  const activeTab = tabs.some((t) => t[0] === tab) ? tab : "journal";
  const status = (value: string) => (value === "active" ? s.t("status_active", "Active") : value === "pending_approval" ? s.t("status_pending", "Waiting for approval") : s.t("status_inactive", "Not active"));

  return (
    <section dir={s.dir} className="mx-auto max-w-7xl space-y-5 p-2 sm:p-4 text-start">
      <DemoTopBar
        title={s.t("title", "Investment Accounts")}
        below={<span className="text-[11px] font-semibold text-indigo-100">{s.t("subtitle", "Business and Shipping Line: one ledger per account")}</span>}
      />

      {failed && (
        <div role="alert" className="flex items-center gap-3 rounded-md border border-destructive/40 p-3 text-sm">
          <span>{s.t("load_error", "The data could not be loaded.")}</span>
          <Button variant="outline" size="sm" onClick={() => void load()}>{s.t("retry", "Try again")}</Button>
        </div>
      )}
      {!accounts && !failed && <p className="text-sm text-muted-foreground">{s.t("loading", "Loading…")}</p>}
      {accounts?.length === 0 && <p className="text-sm text-muted-foreground">{s.t("empty", "No Investment account is available to you.")}</p>}

      {accounts && accounts.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-2">
          {accounts.map((a) => (
            <li key={a.id}>
              <button type="button" aria-pressed={a.id === selectedId} onClick={() => setSelectedId(a.id)}
                className={`w-full rounded-lg border p-4 text-start ${a.id === selectedId ? "border-primary ring-1 ring-primary" : "border-border"}`}>
                <span className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{a.name}</span>
                  <bdi className="font-mono text-xs text-muted-foreground">{a.code}</bdi>
                </span>
                <span className="mt-1 block text-sm text-muted-foreground">{[domainLabel(s, a.operational_domain), a.country_name, a.branch_name, status(a.status)].filter(Boolean).join(" · ")}</span>
                <span className="mt-2 block text-sm">
                  {s.t("col_balance", "Balance")}:{" "}
                  {a.current_balance === null ? s.t("balance_hidden", "Not shown") : <bdi className="tabular-nums">{money(a.current_balance)} {a.currency}</bdi>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <div className="rounded-lg border">
          <div role="tablist" className="flex flex-wrap gap-1 border-b p-2">
            {tabs.map(([key, label]) => (
              <Button key={key} role="tab" aria-selected={activeTab === key} size="sm" variant={activeTab === key ? "default" : "ghost"} onClick={() => setTab(key)}>{label}</Button>
            ))}
          </div>
          <div className="p-4">
            {activeTab === "journal" && <Journal key={selected.id} s={s} account={selected} />}
            {activeTab === "post" && <PostEntry key={selected.id} s={s} account={selected} onPosted={load} />}
            {activeTab === "access" && <Access key={selected.id} s={s} account={selected} onSaved={load} />}
          </div>
        </div>
      )}
    </section>
  );
}

function Journal({ s, account }: { s: Screen; account: Account }) {
  const rolled = account.investment_level === "country" || account.investment_level === "global";
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState<{ mode: "today" | "history"; entries: Entry[] } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setFailed(false);
    const q = new URLSearchParams();
    if (from) q.set("from", from);
    if (to) q.set("to", to);
    call<{ mode: "today" | "history"; entries: Entry[] }>(`/api/erp/investment-accounts/${account.id}/journal?${q}`)
      .then((d) => { if (live) setData(d); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [account, from, to]);

  const head = [["col_date", "Date"], ["col_voucher", "Voucher No."], ["col_description", "Description"], ["col_source", "Posted From"], ["col_user", "User"]] as const;
  return (
    <div className="space-y-3">
      {account.can_view_history ? (
        <div className="flex flex-wrap gap-3">
          <div className="text-sm">{s.t("from", "From")} → {s.t("to", "To")}<ErpDateRangeField from={from} to={to} size="md" onChange={(f, t) => { setFrom(f); setTo(t); }} /></div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{s.t("today_only", "Today's authorized entries only. Earlier entries are kept and open to administrators.")}</p>
      )}
      {failed && <p role="alert" className="text-sm text-destructive">{s.t("load_error", "The data could not be loaded.")}</p>}
      {!data && !failed && <p className="text-sm text-muted-foreground">{s.t("loading", "Loading…")}</p>}
      {data && data.entries.length === 0 && <p className="text-sm text-muted-foreground">{s.t("journal_empty", "No entries to show.")}</p>}
      {data && data.entries.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className="border-b">
              {head.map(([k, label]) => <th key={k} className="p-2 text-start font-medium">{s.t(k, label)}</th>)}
              <th className="p-2 text-end font-medium">{s.t("col_debit", "Debit")}</th>
              <th className="p-2 text-end font-medium">{s.t("col_credit", "Credit")}</th>
              {rolled && <th className="p-2 text-end font-medium">{s.t("col_rate", "Dollar rate")}</th>}
              {rolled && <th className="p-2 text-end font-medium">{s.t("col_usd", "USD amount")}</th>}
            </tr></thead>
            <tbody>
              {data.entries.map((e, i) => (
                <tr key={`${e.id}-${i}`} className="border-b align-top">
                  <td className="whitespace-nowrap p-2"><bdi>{e.entry_date}</bdi></td>
                  <td className="p-2"><bdi className="font-mono text-xs">{e.voucher_no}</bdi></td>
                  <td className="p-2">{e.description}</td>
                  <td className="p-2">{[e.country_name, e.branch_name, domainLabel(s, e.domain)].filter(Boolean).join(" · ")}</td>
                  <td className="p-2">{e.user_name}</td>
                  <td className="whitespace-nowrap p-2 text-end tabular-nums">{e.debit ? <bdi>{money(e.debit)} {e.currency}</bdi> : ""}</td>
                  <td className="whitespace-nowrap p-2 text-end tabular-nums">{e.credit ? <bdi>{money(e.credit)} {e.currency}</bdi> : ""}</td>
                  {rolled && <td className="whitespace-nowrap p-2 text-end tabular-nums"><bdi>{e.usd_rate ? e.usd_rate.toFixed(6) : ""}</bdi></td>}
                  {rolled && <td className="whitespace-nowrap p-2 text-end tabular-nums"><bdi>{money((e.usd_credit || 0) - (e.usd_debit || 0))} USD</bdi></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function PostEntry({ s, account, onPosted }: { s: Screen; account: Account; onPosted: () => Promise<void> }) {
  const [branchId, setBranchId] = useState(account.posting_branches[0]?.id ?? "");
  const branch = account.posting_branches.find((b) => b.id === branchId);
  const [direction, setDirection] = useState<"debit" | "credit">(account.posting_branches[0]?.debit ? "debit" : "credit");
  const [amount, setAmount] = useState("");
  const [entryDate, setEntryDate] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [description, setDescription] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; voucherNo?: string } | null>(null);
  const requestKey = useRef<string | null>(null);

  const allowed = branch ? (["debit", "credit"] as const).filter((d) => branch[d]) : [];
  const current = allowed.includes(direction) ? direction : allowed[0];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !current) return;
    setBusy(true);
    setResult(null);
    requestKey.current ??= newUuid(); // the same key on a retry: one entry, never two
    try {
      const out = await call<{ voucherNo: string }>(`/api/erp/investment-accounts/${account.id}/post`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": requestKey.current },
        body: JSON.stringify({ cityBranchId: branchId, direction: current, amount, entryDate, description, referenceNo: referenceNo || null })
      });
      requestKey.current = null;
      setResult({ ok: true, voucherNo: out.voucherNo });
      setAmount(""); setDescription(""); setReferenceNo("");
      await onPosted();
    } catch {
      setResult({ ok: false });
    } finally {
      setBusy(false);
    }
  }
  const edit = (set: (v: string) => void) => (e: { target: { value: string } }) => { requestKey.current = null; set(e.target.value); };

  return (
    <form onSubmit={submit} className="grid max-w-3xl gap-4 sm:grid-cols-2">
      <label className="text-sm">{s.t("post_branch", "Posting Branch")}
        <select className={field} value={branchId} onChange={edit(setBranchId)}>
          {account.posting_branches.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
        </select>
      </label>
      <label className="text-sm">{s.t("col_direction", "Entry Type")}
        <select className={field} value={current} onChange={edit((v) => setDirection(v as "debit" | "credit"))}>
          {allowed.map((d) => <option key={d} value={d}>{d === "debit" ? s.t("col_debit", "Debit") : s.t("col_credit", "Credit")}</option>)}
        </select>
      </label>
      <label className="text-sm">{s.t("amount", "Amount")} ({account.currency})
        <Input required type="number" inputMode="decimal" min="0.01" step="0.01" dir="ltr" value={amount} onChange={edit(setAmount)} />
      </label>
      <label className="text-sm">{s.t("col_date", "Date")}
        <Input required type="date" value={entryDate} onChange={edit(setEntryDate)} />
      </label>
      <label className="text-sm">{s.t("col_description", "Description")}
        <Input required maxLength={2000} value={description} onChange={edit(setDescription)} />
      </label>
      <label className="text-sm">{s.t("reference", "Reference No.")}
        <Input maxLength={120} value={referenceNo} onChange={edit(setReferenceNo)} />
      </label>
      <div className="space-y-2 sm:col-span-2">
        <Button type="submit" disabled={busy || !current}>{busy ? s.t("posting", "Posting…") : s.t("post_button", "Post Entry")}</Button>
        {result && (
          <p role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "" : "text-destructive"}`}>
            {result.ok ? <>{s.t("posted", "Entry posted. Voucher No.")} <bdi className="font-mono">{result.voucherNo}</bdi></> : s.t("post_error", "The entry was not posted. Check your authorization, the date and the amount.")}
          </p>
        )}
      </div>
    </form>
  );
}

function Access({ s, account, onSaved }: { s: Screen; account: Account; onSaved: () => Promise<void> }) {
  const [visibility, setVisibility] = useState<Visibility>("own_branch");
  const [branches, setBranches] = useState<Branch[] | null>(null);
  const [rights, setRights] = useState<Record<string, Rights>>({});
  const [countryWide, setCountryWide] = useState<GrantRow[]>([]);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "save_error" | "load_error">("idle");

  useEffect(() => {
    let live = true;
    call<{ visibility: Visibility; grants: GrantRow[]; branches: Branch[] }>(`/api/erp/investment-accounts/${account.id}/access`)
      .then((d) => {
        if (!live) return;
        setVisibility(d.visibility);
        setBranches(d.branches);
        setCountryWide(d.grants.filter((g) => !g.city_branch_id));
        setRights(Object.fromEntries(d.grants.filter((g) => g.city_branch_id).map((g) => [g.city_branch_id as string, { canRead: g.can_read, canPostDebit: g.can_post_debit, canPostCredit: g.can_post_credit, canViewHistory: g.can_view_history }])));
      })
      .catch(() => { if (live) setState("load_error"); });
    return () => { live = false; };
  }, [account.id]);

  async function save() {
    if (!branches) return;
    setState("saving");
    const grants = [
      ...countryWide.map((g) => ({ countryId: g.country_id, cityBranchId: null, canRead: g.can_read, canPostDebit: g.can_post_debit, canPostCredit: g.can_post_credit, canViewHistory: g.can_view_history })),
      ...branches.filter((b) => rights[b.id]).map((b) => ({ countryId: b.country_id, cityBranchId: b.id, ...rights[b.id] }))
    ];
    try {
      await call(`/api/erp/investment-accounts/${account.id}/access`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visibility, grants }) });
      setState("saved");
      await onSaved();
    } catch {
      setState("save_error");
    }
  }

  const columns: Array<[Right, string]> = [
    ["canRead", s.t("perm_read", "View Ledger")], ["canPostDebit", s.t("perm_debit", "Post Debit")],
    ["canPostCredit", s.t("perm_credit", "Post Credit")], ["canViewHistory", s.t("perm_history", "History (admins)")]
  ];
  if (state === "load_error") return <p role="alert" className="text-sm text-destructive">{s.t("load_error", "The data could not be loaded.")}</p>;
  if (!branches) return <p className="text-sm text-muted-foreground">{s.t("loading", "Loading…")}</p>;

  return (
    <div className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{s.t("visibility", "Who can see this ledger")}</legend>
        {([["own_branch", s.t("vis_own", "Own branch only")], ["selected_branches", s.t("vis_selected", "Selected branches")], ["all_authorized", s.t("vis_all", "All authorized branches")]] as const).map(([value, label]) => (
          <label key={value} className="flex min-h-9 items-center gap-2 text-sm">
            <input type="radio" name="investment-visibility" checked={visibility === value} onChange={() => setVisibility(value)} />{label}
          </label>
        ))}
        {visibility === "all_authorized" && <p className="text-sm text-muted-foreground">{s.t("vis_all_note", "Every branch with any permission below can also read the ledger.")}</p>}
      </fieldset>
      <p className="text-sm text-muted-foreground">{s.t("access_note", "Posting permission does not show the ledger. Removing a tick ends the permission at once; past entries stay.")}</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-sm">
          <thead><tr className="border-b">
            <th className="p-2 text-start font-medium">{s.t("col_country", "Country")}</th>
            <th className="p-2 text-start font-medium">{s.t("col_branch", "Branch")}</th>
            <th className="p-2 text-start font-medium">{s.t("col_domain", "Domain")}</th>
            {columns.map(([key, label]) => <th key={key} className="p-2 text-center font-medium">{label}</th>)}
          </tr></thead>
          <tbody>
            {branches.map((b) => (
              <tr key={b.id} className="border-b">
                <td className="p-2">{b.country_name}</td>
                <td className="p-2">{b.name} <bdi className="font-mono text-xs text-muted-foreground">{b.code}</bdi></td>
                <td className="p-2">{domainLabel(s, b.domain)}</td>
                {columns.map(([key, label]) => (
                  <td key={key} className="p-2 text-center">
                    <input type="checkbox" className="h-5 w-5" aria-label={`${b.code} ${label}`} checked={rights[b.id]?.[key] ?? false}
                      onChange={(e) => { setState("idle"); setRights((r) => ({ ...r, [b.id]: { ...(r[b.id] ?? NO_RIGHTS), [key]: e.target.checked } })); }} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void save()} disabled={state === "saving"}>{state === "saving" ? s.t("saving", "Saving…") : s.t("save", "Save Permissions")}</Button>
        {state === "saved" && <span role="status" className="text-sm">{s.t("saved", "Permissions saved.")}</span>}
        {state === "save_error" && <span role="alert" className="text-sm text-destructive">{s.t("save_error", "The permissions were not saved.")}</span>}
      </div>
    </div>
  );
}
