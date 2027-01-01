"use client";

/**
 * Purchase Loading — account-linked parties for ONE loading entry (Issue #672).
 *  - AccountCompanyPartyPicker: search an existing account by name or code, then pick one of ITS linked companies
 *    (Notify Party, Importer, Exporter). There is no free-typed "Shipper" any more — the Exporter takes its place.
 *  - BookingCompanySelect: a company linked to the booking's Purchase (DR) or Sales (CR) account, for this loading
 *    only; the accounting account is never changed here.
 * Read-only lists come from /api/erp/purchases/loading-parties; the loading save re-checks every pair on the server.
 */

import React, { useEffect, useRef, useState } from "react";
import { Building2, Loader2, Search, X } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { CompanyPicker } from "@/features/companies/components/company-picker";
import type { PartyLink, PartyRole } from "@/lib/purchases/loading-party-links";

type CompanyLite = { id: string; name: string; country: string; city: string };
type AccountHit = { id: string; no: string; name: string; companies: CompanyLite[] };
export type BookingSide = { account: { id: string; no: string; name: string }; companies: CompanyLite[]; defaultCompanyId: string | null } | null;

const input = "h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 dark:border-slate-800 dark:bg-slate-950";
const lbl = "text-[11px] font-black uppercase tracking-widest text-slate-600 dark:text-slate-300";
const companyText = (c: CompanyLite) => [c.name, [c.city, c.country].filter(Boolean).join(", ")].filter(Boolean).join(" — ");

export const PARTY_LABELS: Record<PartyRole, [string, string]> = {
  notifyParty: ["plrf.notify_party", "Notify Party"],
  importer: ["plrf.importer_party", "Importer"],
  exporter: ["plrf.exporter_party", "Exporter"],
};

export function AccountCompanyPartyPicker({ role, lang, value, onChange, disabled, bookingAccounts = [], allowText, required }: {
  role: PartyRole; lang: string; /** the bill's own purchase and sales accounts, offered before any search */ bookingAccounts?: BookingSide[]; value: PartyLink | null; onChange: (next: PartyLink | null) => void; disabled?: boolean;
  /** a party without an account in the ERP may be written by its name */ allowText?: boolean; required?: boolean;
}) {
  const tt = (k: string, fb: string) => t(lang as never, k as never, fb);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<AccountHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [account, setAccount] = useState<AccountHit | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  const [labelKey, labelFb] = PARTY_LABELS[role];

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setHits([]); return; }
    const timer = window.setTimeout(async () => {
      ctrl.current?.abort();
      const c = new AbortController();
      ctrl.current = c;
      setBusy(true);
      try {
        const res = await fetch(`/api/erp/purchases/loading-parties?accountQuery=${encodeURIComponent(q)}&lang=${encodeURIComponent(lang)}`, { signal: c.signal });
        const json = await res.json().catch(() => ({}));
        if (!c.signal.aborted) setHits(Array.isArray(json?.data?.accounts) ? json.data.accounts : []);
      } catch { /* aborted or offline: keep the last list */ } finally {
        if (!c.signal.aborted) setBusy(false);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, lang]);

  const [linking, setLinking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [linkError, setLinkError] = useState("");
  /** The chosen company is saved on the account, so next time it is listed there, and becomes this party at once. */
  const linkCompany = async (companyId: string) => {
    if (!account || !companyId || linking) return;
    setLinking(true); setLinkError("");
    try {
      const res = await fetch("/api/erp/purchases/loading-parties", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId: account.id, companyId }) });
      const json = await res.json().catch(() => null);
      const c = (json?.data?.companies as CompanyLite[] | undefined)?.find((x) => x.id === companyId);
      if (!res.ok || !c) { setLinkError(json?.error?.message || tt("ldc.link_failed", "The company could not be saved on this account. Please try again.")); return; }
      setAdding(false);
      onChange({ accountId: account.id, accountNo: account.no, accountName: account.name, companyId: c.id, companyName: c.name });
    } catch { setLinkError(tt("ldc.link_failed", "The company could not be saved on this account. Please try again.")); } finally { setLinking(false); }
  };

  const pickAccount = (a: AccountHit) => {
    setAccount(a); setHits([]); setQuery(""); setAdding(false); setLinkError("");
    // an account with exactly one company is chosen straight away; more than one asks which
    if (a.companies.length === 1) onChange({ accountId: a.id, accountNo: a.no, accountName: a.name, companyId: a.companies[0].id, companyName: a.companies[0].name });
  };

  return (
    <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-950" data-testid={`party-${role}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={lbl}>{tt(labelKey, labelFb)}{required ? " *" : ""}</span>
        {value && !disabled ? (
          <button type="button" onClick={() => { onChange(null); setAccount(null); }} className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:underline" data-testid={`party-${role}-clear`}>
            <X className="h-3 w-3" aria-hidden="true" /> {tt("plrf.party_clear", "Remove")}
          </button>
        ) : null}
      </div>

      {value ? (
        <div className="rounded-md bg-emerald-50 px-2.5 py-1.5 text-xs dark:bg-emerald-950/30" data-testid={`party-${role}-value`}>
          <div className="flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-200"><Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{value.companyName}</span></div>
          {value.accountNo || value.accountName ? <div className="mt-0.5 break-words text-[11px] text-slate-600 dark:text-slate-400"><bdi dir="ltr" className="font-mono">{value.accountNo}</bdi> · {value.accountName}</div> : null}
        </div>
      ) : account ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between rounded-md bg-slate-50 px-2.5 py-1.5 text-[11px] dark:bg-slate-900">
            <span className="truncate"><bdi dir="ltr" className="font-mono font-bold">{account.no}</bdi> · {account.name}</span>
            <button type="button" onClick={() => setAccount(null)} className="text-slate-500 hover:text-slate-800" aria-label={tt("plrf.party_change_account", "Change account")}><X className="h-3.5 w-3.5" /></button>
          </div>
          {account.companies.length ? (
            <select className={input} defaultValue="" data-testid={`party-${role}-company`} disabled={disabled}
              onChange={(e) => {
                const c = account.companies.find((x) => x.id === e.target.value);
                if (c) onChange({ accountId: account.id, accountNo: account.no, accountName: account.name, companyId: c.id, companyName: c.name });
              }}>
              <option value="">{tt("plrf.party_pick_company", "— Select the company of this account —")}</option>
              {account.companies.map((c) => <option key={c.id} value={c.id}>{companyText(c)}</option>)}
            </select>
          ) : allowText ? (
            <button type="button" data-testid={`party-${role}-account-name`} onClick={() => onChange({ accountId: account.id, accountNo: account.no, accountName: account.name, companyId: "", companyName: account.name })}
              className="w-full rounded-md border border-dashed border-slate-300 px-2.5 py-1.5 text-start text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900">{tt("tent.party_account_name", "This account has no company yet. Use the account name:")} <b>{account.name}</b></button>
          ) : (
            <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/30 dark:text-amber-300" data-testid={`party-${role}-no-company`}>
              {tt("ldc.no_company", "This account has no company yet. Choose its company here once; it is saved on the account.")}
            </p>
          )}
          {!disabled && (adding || (!account.companies.length && !allowText) ? (
            <div data-testid={`party-${role}-link`}>
              <CompanyPicker label={tt("ldc.company_of_account", "Company of this account")} value="" disabled={linking} allowEdit={false} createButtonPlacement="inside" onValueChange={(id) => void linkCompany(id)} />
            </div>
          ) : (
            <button type="button" data-testid={`party-${role}-add-company`} onClick={() => setAdding(true)} className="text-[11px] font-bold text-emerald-700 hover:underline dark:text-emerald-300">+ {tt("ldc.add_company", "Add a company to this account")}</button>
          ))}
          {linkError ? <p role="alert" className="text-[11px] font-bold text-rose-700">{linkError}</p> : null}
        </div>
      ) : (
        <div className="relative">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} disabled={disabled} data-testid={`party-${role}-search`}
            placeholder={tt("plrf.party_search", "Search account name or code…")} className={`${input} ps-8`} />
          {!query && bookingAccounts.some(Boolean) ? (
            <div className="mt-1.5 flex flex-wrap gap-1.5" data-testid={`party-${role}-booking-accounts`}>
              {bookingAccounts.filter((b): b is NonNullable<BookingSide> => Boolean(b)).filter((b, i, all) => all.findIndex((x) => x.account.id === b.account.id) === i).map((b) => (
                <button key={b.account.id} type="button" disabled={disabled} onClick={() => pickAccount({ ...b.account, companies: b.companies })} className="inline-flex min-h-[30px] max-w-full items-center gap-1.5 rounded-md border border-blue-300 bg-blue-50 px-2 text-[11px] font-bold text-blue-900 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-200">
                  <span className="truncate" dir="auto">{b.account.name}</span><span className="shrink-0 font-semibold">{b.companies.length} {tt("plrf.party_companies", "companies")}</span>
                </button>
              ))}
            </div>
          ) : null}
          {allowText && query.trim().length >= 2 && !busy && !hits.length ? (
            <button type="button" data-testid={`party-${role}-as-written`} onClick={() => { onChange({ accountId: "", accountNo: "", accountName: "", companyId: "", companyName: query.trim() }); setQuery(""); }}
              className="mt-1.5 w-full rounded-md border border-dashed border-slate-300 px-2.5 py-1.5 text-start text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900">{tt("tent.party_as_written", "No account found. Use this name as written:")} <b>{query.trim()}</b></button>
          ) : null}
          {busy ? <Loader2 className="absolute end-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-slate-400" aria-hidden="true" /> : null}
          {hits.length ? (
            <ul className="absolute inset-x-0 top-full z-30 mt-1 max-h-56 overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900" role="listbox">
              {hits.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => pickAccount(a)} className="flex w-full flex-col items-start px-3 py-1.5 text-start text-xs hover:bg-slate-100 dark:hover:bg-slate-800" data-testid={`party-${role}-hit`}>
                    <span className="font-bold">{a.name}</span>
                    <span className="text-[11px] text-slate-500"><bdi dir="ltr" className="font-mono">{a.no}</bdi> · {a.companies.length} {tt("plrf.party_companies", "companies")}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Notify Party, Importer and Exporter for one loading. */
export function LoadingPartyLinksFields({ lang, value, onChange, bookingAccounts }: {
  bookingAccounts?: BookingSide[];
  lang: string;
  value: Partial<Record<PartyRole, PartyLink | null>>;
  onChange: (role: PartyRole, next: PartyLink | null) => void;
}) {
  return (
    <div className="grid gap-2" data-testid="loading-party-links">
      {(["notifyParty", "importer", "exporter"] as PartyRole[]).map((role) => (
        <AccountCompanyPartyPicker key={role} role={role} lang={lang} bookingAccounts={bookingAccounts} value={value[role] ?? null} onChange={(next) => onChange(role, next)} />
      ))}
    </div>
  );
}

/** A company linked to the booking's DR or CR account, for this loading only. */
export function BookingCompanySelect({ lang, side, value, onChange, testId, disabled }: {
  lang: string; side: BookingSide; value: string; onChange: (companyId: string, companyName: string) => void; testId: string; disabled?: boolean;
}) {
  const tt = (k: string, fb: string) => t(lang as never, k as never, fb);
  if (!side) return null;
  return (
    <label className="block space-y-1 pt-1">
      <span className="text-[11px] text-slate-400">{tt("plr.linked_company", "Company (this loading)")}</span>
      {side.companies.length ? (
        <select className={input} value={value} disabled={disabled} data-testid={testId}
          onChange={(e) => { const c = side.companies.find((x) => x.id === e.target.value); onChange(c?.id ?? "", c?.name ?? ""); }}>
          <option value="">{tt("plrf.party_pick_company", "— Select the company of this account —")}</option>
          {side.companies.map((c) => <option key={c.id} value={c.id}>{companyText(c)}</option>)}
        </select>
      ) : (
        <span className="block text-[11px] font-semibold text-amber-700 dark:text-amber-300" data-testid={`${testId}-none`}>
          {tt("plrf.party_no_company", "This account has no linked company. Link one on Account Setup first.")}
        </span>
      )}
    </label>
  );
}
