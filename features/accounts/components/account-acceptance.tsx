"use client";

/** Accounts that wait to be accepted (owner, 1 Jan 2027): red and first in the list; opened, checked, then accepted or refused here. */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Edit3, XCircle } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";

export const isWaiting = (status: string | null | undefined) => String(status ?? "").toLowerCase() === "pending_approval";
/** Waiting accounts first; the order of the others is kept. */
export const waitingFirst = <T extends { status?: string | null }>(rows: T[]): T[] => [...rows.filter((r) => isWaiting(r.status)), ...rows.filter((r) => !isWaiting(r.status))];

export async function decideWaitingAccount(accountId: string, action: "accept" | "reject", failed: string): Promise<string | null> {
  try {
    const res = await fetch(`/api/erp/accounting/accounts/${accountId}/acceptance`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    const json = await res.json().catch(() => null);
    return res.ok && json?.ok ? null : [failed, json?.error?.message].filter(Boolean).join(" ");
  } catch (e) {
    return e instanceof Error ? `${failed} ${e.message}` : failed;
  }
}

type Info = { waiting: boolean; inChain: boolean; canDecide: boolean; preparedBy: string | null; code: string; name: string };

/** The red bar on top of an opened account that still waits. Shows nothing for every other account. */
export function AccountAcceptanceBar({ accountId }: { accountId: string }) {
  const s = useErpScreen("accw");
  const [info, setInfo] = useState<Info | null>(null), [busy, setBusy] = useState(false), [done, setDone] = useState<"accept" | "reject" | null>(null), [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!accountId) return;
    const json = await fetch(`/api/erp/accounting/accounts/${accountId}/acceptance`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    setInfo(json?.ok ? json.data : null);
  }, [accountId]);
  useEffect(() => { void load(); }, [load]);
  const decide = async (action: "accept" | "reject") => {
    if (action === "reject" && !window.confirm(s.t("confirm_reject", "Refuse this account? It will be archived."))) return;
    setBusy(true); setError("");
    const wrong = await decideWaitingAccount(accountId, action, s.t("failed", "It was not saved."));
    setBusy(false);
    if (wrong) setError(wrong); else setDone(action);
  };
  if (done) return <div dir={s.dir} role="status" data-testid="account-accepted" className={`mb-3 rounded-lg border px-4 py-3 text-sm font-bold print:hidden ${done === "accept" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-300 bg-slate-50 text-slate-700"}`}>{done === "accept" ? s.t("accepted", "Accepted. The account is active.") : s.t("rejected", "Refused. The account is archived.")}</div>;
  if (!info?.waiting) return null;
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-sm font-bold disabled:opacity-60";
  return (
    <div dir={s.dir} data-testid="account-acceptance-bar" className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border-2 border-red-500 bg-red-50 px-4 py-3 text-red-900 print:hidden">
      <div className="min-w-0 flex-1">
        <p className="m-0 text-sm font-bold">{s.t("waiting", "Waiting for acceptance")} · <bdi>{info.name}</bdi> <bdi dir="ltr">{info.code}</bdi></p>
        <p className="m-0 mt-0.5 text-xs">{s.t("hint", "Check the details. No entry can be made on this account until it is accepted.")}{info.preparedBy ? <> {s.t("prepared_by", "Prepared by")}: <bdi>{info.preparedBy}</bdi></> : null}</p>
        {error ? <p role="alert" className="m-0 mt-1 text-xs font-bold">{error}</p> : null}
      </div>
      {info.canDecide ? <>
        <button type="button" disabled={busy} onClick={() => void decide("accept")} data-testid="account-accept" className={`${btn} bg-[#12803f] text-white hover:bg-[#0e6a34]`}><CheckCircle2 className="h-4 w-4" aria-hidden />{s.t("accept", "Accept")}</button>
        <Link href={`/dashboard/accounts/setup?accountId=${accountId}&mode=edit` as any} className={`${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}><Edit3 className="h-4 w-4" aria-hidden />{s.t("edit", "Edit")}</Link>
        <button type="button" disabled={busy} onClick={() => void decide("reject")} data-testid="account-reject" className={`${btn} border border-red-400 bg-white text-red-700 hover:bg-red-100`}><XCircle className="h-4 w-4" aria-hidden />{s.t("reject", "Refuse")}</button>
      </> : <span className="text-xs font-semibold">{info.inChain ? s.t("in_chain", "This account is decided in Shipping Line account approvals.") : s.t("no_right", "Your login cannot accept accounts.")}</span>}
    </div>
  );
}
