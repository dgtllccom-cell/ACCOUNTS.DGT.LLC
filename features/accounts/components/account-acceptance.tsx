"use client";

/** Accounts that wait to be accepted (owner, 1 Jan 2027): red and first in the list; opened, checked, then accepted or refused here. */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Edit3, Eye, XCircle } from "lucide-react";
import { dateText } from "@/lib/bill-check/sections";
import { translateValue } from "@/lib/i18n/table-values";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";

export const isWaiting = (status: string | null | undefined) => String(status ?? "").toLowerCase() === "pending_approval";

/** `onNextStage`: the approval was saved, and the account still waits for the next approver (Shipping Line). */
export async function decideWaitingAccount(accountId: string, action: "accept" | "reject", failed: string, onNextStage?: () => void): Promise<string | null> {
  try {
    const res = await fetch(`/api/erp/accounting/accounts/${accountId}/acceptance`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok && action === "accept" && json.data?.status === "pending_approval") onNextStage?.();
    return res.ok && json?.ok ? null : [failed, json?.error?.message].filter(Boolean).join(" ");
  } catch (e) {
    return e instanceof Error ? `${failed} ${e.message}` : failed;
  }
}

type Info = { waiting: boolean; inChain: boolean; canDecide: boolean; preparedBy: string | null; code: string; name: string; preparedAt?: string | null; country?: string | null; branch?: string | null; domain?: string | null; category?: string | null; contacts?: Array<{ type: string; value: string }>; address?: string | null };
type Waiting = { accountId: string; accountCode: string; accountName: string; status?: string | null; countryName?: string | null; branchName?: string | null; cityBranchName?: string | null; mobile?: string | null; contacts?: Array<{ type: string; value: string }> | null; accountCategory?: string | null; creatorName?: string | null; createdAt?: string | null; /** a filled form, not an account yet */ draft?: boolean };

/** A filled form becomes an account only here, when a person accepts it. */
async function acceptDraft(id: string, failed: string): Promise<string | null> {
  try {
    const res = await fetch(`/api/erp/accounting/account-drafts/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "accept" }) });
    const json = await res.json().catch(() => null);
    return res.ok && json?.ok ? null : [failed, json?.error?.message].filter(Boolean).join(" ");
  } catch (e) {
    return e instanceof Error ? `${failed} ${e.message}` : failed;
  }
}

/**
 * "New accounts waiting" (owner, 1 Jan 2027): a table of its own on top of Account Setup. Every new account comes here first; the accepted ones
 * leave it and stand in the register below. Each row: open and check, or tick and accept several together.
 */
export function WaitingAccountsPanel({ rows, loading = false, onView, onChanged }: { rows: Waiting[]; loading?: boolean; onView: (accountId: string, draft?: boolean) => void; onChanged: () => void | Promise<void> }) {
  const s = useErpScreen("accw"), [drafts, setDrafts] = useState<Waiting[]>([]);
  const loadDrafts = useCallback(async () => {
    const json = await fetch(`/api/erp/accounting/account-drafts?lang=${s.lang}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    setDrafts((json?.data?.rows ?? []).map((d: any) => ({ accountId: d.id, accountCode: "", accountName: d.name, draft: true, countryName: d.country_name, branchName: d.branch_name, contacts: d.contacts, accountCategory: d.category, creatorName: d.created_by_name, createdAt: d.createdAt })));
  }, [s.lang]);
  useEffect(() => { void loadDrafts(); }, [loadDrafts]);
  const waiting = [...drafts, ...rows.filter((r) => isWaiting(r.status))].sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
  const [ticked, setTicked] = useState<Record<string, boolean>>({}), [busy, setBusy] = useState(false), [errors, setErrors] = useState<string[]>([]), [passed, setPassed] = useState<string[]>([]);
  const picked = waiting.filter((r) => ticked[r.accountId]), allTicked = waiting.length > 0 && picked.length === waiting.length;
  const place = (r: Waiting) => [r.countryName, r.cityBranchName || r.branchName].filter(Boolean).join(" · ");
  const accept = async (list: Waiting[]) => {
    if (!window.confirm(`${s.t("confirm_all", "Accept these accounts? They become active.")}\n\n${list.map((r) => `• ${r.accountName} (${place(r)})`).join("\n")}`)) return;
    setBusy(true); const wrong: string[] = [], next: string[] = [];
    for (const r of list) { const failed = s.t("failed", "It was not saved."), w = r.draft ? await acceptDraft(r.accountId, failed) : await decideWaitingAccount(r.accountId, "accept", failed, () => next.push(r.accountName)); if (w) wrong.push(`${r.accountName}: ${w}`); }
    setErrors(wrong); setPassed(next); setTicked({}); setBusy(false); await Promise.all([loadDrafts(), onChanged()]);
  };
  const th = "px-3 py-2 text-start text-xs font-bold whitespace-nowrap", td = "px-3 py-2 align-middle";
  return (
    <section dir={s.dir} data-testid="waiting-accounts" className="overflow-hidden rounded-lg border-2 border-red-500 bg-white text-slate-900 print:hidden">
      <div className="flex flex-wrap items-center gap-2 bg-red-50 px-3 py-2">
        <h3 className="m-0 flex-1 text-sm font-bold text-red-900">{s.t("table_title", "New accounts: pending table")} <bdi>({waiting.length})</bdi></h3>
        {waiting.length ? <button type="button" disabled={busy || !picked.length} onClick={() => void accept(picked)} data-testid="accept-all" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#12803f] px-4 text-sm font-bold text-white hover:bg-[#0e6a34] disabled:opacity-50"><CheckCircle2 className="h-4 w-4" aria-hidden />{s.t("accept_all", "Accept all ticked")} <bdi>({picked.length})</bdi></button> : null}
      </div>
      {errors.length ? <div role="alert" className="px-3 pt-2 text-xs font-bold text-red-700">{errors.map((e) => <p key={e} className="m-0">{e}</p>)}</div> : null}
      {passed.length ? <div role="status" className="px-3 pt-2 text-xs font-bold text-emerald-800">{passed.map((n) => <p key={n} className="m-0"><bdi>{n}</bdi>: {s.t("next_stage", "Your approval is saved. The account now waits for the next approver.")}</p>)}</div> : null}
      {!waiting.length ? <p className="m-0 px-3 py-3 text-sm text-slate-600">{loading ? "…" : s.t("none", "No new account is waiting.")}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-[#1b2f7a] text-white"><tr>
              <th className={th}><input type="checkbox" checked={allTicked} onChange={(e) => setTicked(e.target.checked ? Object.fromEntries(waiting.map((r) => [r.accountId, true])) : {})} aria-label={s.t("tick_all", "Tick all")} className="h-4 w-4" /></th>
              <th className={th}>{s.t("name", "Account name")}</th><th className={th}>{s.t("check", "Check")}</th><th className={th}>{s.t("place", "Country and branch")}</th><th className={th}>{s.t("category", "Category")}</th>
              <th className={th}>{s.t("mobile", "Mobile")}</th><th className={th}>{s.t("prepared_by", "Prepared by")}</th><th className={th}>{s.t("date", "Date")}</th>
            </tr></thead>
            <tbody>
              {waiting.map((r) => (
                <tr key={r.accountId} className="border-t border-red-200 bg-[#fdeceb]">
                  <td className={td}><input type="checkbox" checked={Boolean(ticked[r.accountId])} onChange={(e) => setTicked((o) => ({ ...o, [r.accountId]: e.target.checked }))} aria-label={r.accountName} className="h-4 w-4" /></td>
                  <td className={`${td} min-w-[150px]`}><b><bdi>{r.accountName}</bdi></b><br />{r.draft ? <span className="text-xs text-slate-600">{s.t("filled_form", "Filled form, no account number yet")}</span> : <bdi dir="ltr" className="text-xs text-slate-600">{r.accountCode}</bdi>}</td>
                  <td className={td}><button type="button" onClick={() => onView(r.accountId, r.draft)} data-testid="waiting-view" className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#1b2f7a] px-4 text-sm font-bold text-white hover:bg-[#142459]"><Eye className="h-4 w-4" aria-hidden />{s.t("view", "View and check")}</button></td>
                  <td className={td}><bdi>{place(r) || "-"}</bdi></td>
                  <td className={td}>{r.accountCategory ? translateValue(s.lang, r.accountCategory) : "-"}</td>
                  <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{r.mobile || r.contacts?.find((c) => /mobile|whatsapp|phone/i.test(c.type))?.value || "-"}</bdi></td>
                  <td className={td}><bdi>{r.creatorName || "-"}</bdi></td>
                  <td className={`${td} whitespace-nowrap`}>{r.createdAt ? dateText(String(r.createdAt).slice(0, 10), s.lang) : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** The red bar on top of an opened account that still waits. Shows nothing for every other account. */
export function AccountAcceptanceBar({ accountId }: { accountId: string }) {
  const s = useErpScreen("accw");
  const [info, setInfo] = useState<Info | null>(null), [busy, setBusy] = useState(false), [done, setDone] = useState<"accept" | "reject" | "next" | null>(null), [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!accountId) return;
    const json = await fetch(`/api/erp/accounting/accounts/${accountId}/acceptance`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    setInfo(json?.ok ? json.data : null);
  }, [accountId]);
  useEffect(() => { void load(); }, [load]);
  const decide = async (action: "accept" | "reject") => {
    if (action === "reject" && !window.confirm(s.t("confirm_reject", "Refuse this account? It will be archived."))) return;
    setBusy(true); setError("");
    let result: "accept" | "reject" | "next" = action;
    const wrong = await decideWaitingAccount(accountId, action, s.t("failed", "It was not saved."), () => { result = "next"; });
    setBusy(false);
    if (wrong) setError(wrong); else setDone(result);
  };
  if (done) return <div dir={s.dir} role="status" data-testid="account-accepted" className={`mb-3 rounded-lg border px-4 py-3 text-sm font-bold print:hidden ${done !== "reject" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-300 bg-slate-50 text-slate-700"}`}>{done === "next" ? s.t("next_stage", "Your approval is saved. The account now waits for the next approver.") : done === "accept" ? s.t("accepted", "Accepted. The account is active.") : s.t("rejected", "Refused. The account is archived.")} <Link href={"/dashboard/accounts/setup" as any} className="ms-3 underline">{s.t("next", "Back to the waiting accounts")}</Link></div>;
  if (!info?.waiting) return null;
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-sm font-bold disabled:opacity-60";
  return (
    <div dir={s.dir} data-testid="account-acceptance-bar" className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border-2 border-red-500 bg-red-50 px-4 py-3 text-red-900 print:hidden">
      <div className="min-w-0 flex-1">
        <p className="m-0 text-sm font-bold">{s.t("waiting", "Waiting for acceptance")} · <bdi>{info.name}</bdi> <bdi dir="ltr">{info.code}</bdi></p>
        <p className="m-0 mt-0.5 text-xs">{s.t("hint", "Check the details. No entry can be made on this account until it is accepted.")}{info.preparedBy ? <> {s.t("prepared_by", "Prepared by")}: <bdi>{info.preparedBy}</bdi></> : null}</p>
        <dl data-testid="acceptance-facts" className="m-0 mt-2 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-x-4 gap-y-1 text-sm text-slate-900">
          {([["country", "Country", info.country], ["branch", "Branch", info.branch], ["section", "Section", info.domain === "shipping" ? s.t("shipping", "Shipping Line") : info.domain === "business" ? s.t("business", "Business") : info.domain], ["category", "Category", info.category], ...(info.contacts ?? []).filter((c) => c?.value).map((c) => ["", c.type, c.value]), ["address", "Address", info.address]] as Array<[string, string, string | null | undefined]>).map(([key, label, value], i) => (
            <div key={i}><dt className="text-xs text-slate-600">{key ? s.t(key, label) : translateValue(s.lang, label)}</dt><dd className="m-0 font-semibold"><bdi dir={key ? undefined : "ltr"}>{value || "-"}</bdi></dd></div>
          ))}
        </dl>
        {error ? <p role="alert" className="m-0 mt-1 text-xs font-bold">{error}</p> : null}
      </div>
      {info.canDecide ? <>
        <button type="button" disabled={busy} onClick={() => void decide("accept")} data-testid="account-accept" className={`${btn} bg-[#12803f] text-white hover:bg-[#0e6a34]`}><CheckCircle2 className="h-4 w-4" aria-hidden />{s.t("correct", "Correct, accept")}</button>
        <Link href={`/dashboard/accounts/setup?accountId=${accountId}&mode=edit&check=1` as any} className={`${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}><Edit3 className="h-4 w-4" aria-hidden />{s.t("fix", "Wrong, correct it")}</Link>
        <button type="button" disabled={busy} onClick={() => void decide("reject")} data-testid="account-reject" className={`${btn} border border-red-400 bg-white text-red-700 hover:bg-red-100`}><XCircle className="h-4 w-4" aria-hidden />{s.t("reject", "Refuse")}</button>
      </> : <span className="text-xs font-semibold">{info.inChain ? s.t("in_chain", "This account is decided in Shipping Line account approvals.") : s.t("no_right", "Your login cannot accept accounts.")}</span>}
    </div>
  );
}
