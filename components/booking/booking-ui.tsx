"use client";

/**
 * Booking design (owner-approved, 18 Dec 2026) — ONE look for Purchase Booking and Sales Booking:
 * white cards with a thin blue accent, one colour, light shadow; ⋮ menus on table rows; the company of an account
 * chosen with a small pencil; Back / Save / Next at the foot of each entry form. Display only: no formula lives here.
 */

import React, { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Loader2, MoreVertical, Pencil, Save, Search } from "lucide-react";
import { SimpleModal } from "@/components/ui/simple-modal";
import { ViewportActionMenu } from "@/components/ui/viewport-action-menu";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------- look */

export const bkCardClass =
  "min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.05),0_6px_16px_-10px_rgba(16,24,40,0.18)] dark:border-slate-800 dark:bg-slate-900";
export const bkHeaderClass =
  "relative flex items-center gap-2 border-b border-slate-100 bg-white px-4 py-2.5 text-[#0b1f44] before:absolute before:inset-y-2.5 before:start-0 before:w-[3px] before:rounded-e before:bg-blue-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100";
export const bkPrimaryBtn =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white shadow-sm hover:bg-blue-800 disabled:opacity-50";
export const bkSecondaryBtn =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

export function BkCard({ title, icon: Icon, actions, children, testId, className, flush = false, bodyClassName }: {
  title: React.ReactNode; icon?: React.ComponentType<{ className?: string }>; actions?: React.ReactNode;
  children: React.ReactNode; testId?: string; className?: string; /** a table that reaches the card's edges */ flush?: boolean; bodyClassName?: string;
}) {
  return (
    <section data-testid={testId} className={cn(bkCardClass, "flex flex-col print:break-inside-avoid print:shadow-none", className)}>
      <header className={bkHeaderClass}>
        {Icon && <Icon className="h-4 w-4 shrink-0 text-blue-700 dark:text-blue-300" aria-hidden="true" />}
        <h3 className="min-w-0 flex-1 truncate text-sm font-bold">{title}</h3>
        {actions}
      </header>
      <div className={cn(flush ? "" : "flex flex-1 flex-col gap-2 px-4 py-3", bodyClassName)}>{children}</div>
    </section>
  );
}

/** label / value rows of a card */
export function BkRows({ rows, className }: { rows: Array<[React.ReactNode, React.ReactNode, string?]>; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-[minmax(0,44%)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px] leading-snug", className)}>
      {rows.map(([label, value, testId], i) => (
        <React.Fragment key={i}>
          <dt className="min-w-0 text-slate-500 dark:text-slate-400">{label}</dt>
          <dd data-testid={testId} className="min-w-0 break-words font-semibold text-slate-900 dark:text-slate-100">
            {value === null || value === undefined || value === "" ? <span className="text-slate-400">—</span> : <bdi dir="auto">{value}</bdi>}
          </dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

/** One part of the way (loading / transit / receiving) inside the Shipping Details card. */
export function BkLeg({ n, title, mode, rows, testId }: { n: number; title: string; mode?: string; rows: Array<[string, React.ReactNode]>; testId?: string }) {
  return (
    <div data-testid={testId} className="rounded-lg border border-slate-200 border-s-[3px] border-s-blue-700 bg-slate-50/70 px-3 py-2 dark:border-slate-700 dark:border-s-blue-400 dark:bg-slate-800/40">
      <p className="mb-1 flex items-center gap-1.5 text-xs font-bold text-[#0b1f44] dark:text-slate-100">
        <span className="grid h-4 w-4 place-items-center rounded-full border border-current text-[10px]">{n}</span>
        {title}{mode ? <span className="font-semibold text-blue-700 dark:text-blue-300">· {mode}</span> : null}
      </p>
      <BkRows rows={rows} className="text-xs" />
    </div>
  );
}

/** The ⋮ of a table row: View / Edit / Delete in a menu that is never cut off by the table's scroll box. */
export function BkRowMenu({ lang, items, testId, label }: {
  lang?: string | null; label?: string; testId?: string;
  items: Array<{ key: string; label: string; icon?: React.ComponentType<{ className?: string }>; onClick?: () => void; danger?: boolean; testId?: string } | false | null | undefined>;
}) {
  const s = useErpScreen("bk", lang);
  const list = items.filter(Boolean) as Array<Exclude<(typeof items)[number], false | null | undefined>>;
  if (!list.length) return null;
  return (
    <ViewportActionMenu
      ariaLabel={label || s.t("row_actions", "Actions")}
      buttonClassName="inline-grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      trigger={<MoreVertical data-testid={testId} className="h-4 w-4" aria-hidden="true" />}
      menuClassName="w-44"
    >
      {(close) => list.map(({ key, label: word, icon: Icon, onClick, danger, testId: id }) => (
        <button key={key} type="button" role="menuitem" data-testid={id} onClick={() => { close(); onClick?.(); }}
          className={cn("flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-[13px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800",
            danger ? "text-red-700 dark:text-red-300" : "text-slate-800 dark:text-slate-100")}>
          {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}{word}
        </button>
      ))}
    </ViewportActionMenu>
  );
}

/** Back / Save / Next at the foot of a step. */
export function BkStepFooter({ lang, onBack, onSave, onNext, saving = false, nextLabel, saveLabel, extra, className, saveTestId = "bk-save", nextTestId = "bk-next" }: {
  lang?: string | null; onBack?: () => void; onSave?: () => void; onNext?: () => void; saving?: boolean;
  nextLabel?: React.ReactNode; saveLabel?: React.ReactNode; extra?: React.ReactNode; className?: string; saveTestId?: string; nextTestId?: string;
}) {
  const s = useErpScreen("bk", lang);
  return (
    <div data-testid="bk-step-footer" className={cn(bkCardClass, "flex flex-wrap items-center justify-end gap-2 p-2 print:hidden", className)}>
      {onBack && <button type="button" data-testid="bk-back" onClick={onBack} className={cn(bkSecondaryBtn, "min-w-28 flex-1 sm:flex-none")}><ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />{s.t("back", "Back")}</button>}
      {onSave && <button type="button" data-testid={saveTestId} disabled={saving} onClick={onSave} className={cn(bkPrimaryBtn, "min-w-28 flex-1 sm:flex-none")}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}{saveLabel || s.t("save", "Save")}</button>}
      {extra}
      {onNext && <button type="button" data-testid={nextTestId} disabled={saving} onClick={onNext} className={cn(bkPrimaryBtn, "min-w-28 flex-1 sm:flex-none")}>{nextLabel || s.t("next", "Next")}<ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" /></button>}
    </div>
  );
}

/** A numbered part of an entry form (Goods, Brand & Quality …): white, one colour, its fields below. */
export function BkFormPart({ n, title, icon: Icon, actions, children, testId, grid = false }: {
  n?: number; title: React.ReactNode; icon?: React.ComponentType<{ className?: string }>; actions?: React.ReactNode;
  children: React.ReactNode; testId?: string; /** lay the children out two by two */ grid?: boolean;
}) {
  return (
    <section data-testid={testId} className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <h4 className="relative flex items-center gap-2 border-b border-slate-100 px-3 py-2 text-[13px] font-bold text-[#0b1f44] before:absolute before:inset-y-2 before:start-0 before:w-[3px] before:rounded-e before:bg-blue-700 dark:border-slate-800 dark:text-slate-100">
        {n ? <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-blue-700 text-[11px] text-blue-700 dark:border-blue-300 dark:text-blue-300">{n}</span>
          : Icon ? <Icon className="h-4 w-4 shrink-0 text-blue-700 dark:text-blue-300" aria-hidden="true" /> : null}
        <span className="min-w-0 flex-1">{title}</span>
        {actions}
      </h4>
      <div className={grid ? "flex flex-col gap-2.5 p-3 sm:grid sm:grid-cols-2 sm:items-start" : "space-y-2.5 p-3"}>{children}</div>
    </section>
  );
}

/* ---------------------------------------------------------------- company of an account */

export type AccountCompany = { id: string; name: string; address: string; phone: string };
type CompanyList = { status: "idle" | "loading" | "ok" | "error"; companies: AccountCompany[]; defaultId: string | null };

const listCache = new Map<string, Promise<CompanyList>>();
function loadCompanies(code: string, lang: string): Promise<CompanyList> {
  const key = `${code}|${lang}`;
  if (!listCache.has(key)) {
    listCache.set(key, fetch(`/api/erp/accounts/companies?code=${encodeURIComponent(code)}&lang=${encodeURIComponent(lang)}`, { credentials: "same-origin" })
      .then(async (r) => {
        const j = await r.json().catch(() => null);
        if (!r.ok || !j?.ok) throw new Error("companies");
        return { status: "ok" as const, companies: (j.data?.companies ?? []) as AccountCompany[], defaultId: j.data?.defaultCompanyId ?? null };
      })
      // a failed read is not remembered: the next look tries again
      .catch(() => { listCache.delete(key); return { status: "error" as const, companies: [], defaultId: null }; }));
  }
  return listCache.get(key)!;
}
export function forgetAccountCompanies() { listCache.clear(); }

/** The companies linked to one account (by account number / code). */
export function useAccountCompanies(code: string | null | undefined, lang: string): CompanyList {
  const [state, setState] = useState<CompanyList>({ status: code ? "loading" : "idle", companies: [], defaultId: null });
  useEffect(() => {
    if (!code) { setState({ status: "idle", companies: [], defaultId: null }); return; }
    let live = true;
    setState((prev) => ({ ...prev, status: "loading" }));
    void loadCompanies(code, lang).then((res) => { if (live) setState(res); });
    return () => { live = false; };
  }, [code, lang]);
  return state;
}

/**
 * The company to show for an account: the one saved on the bill when it is one of the account's own companies,
 * otherwise the account's own (first) company. A company of another account is never shown.
 */
export function chosenCompany(list: CompanyList, savedId?: string | null): AccountCompany | null {
  if (savedId) { const hit = list.companies.find((c) => c.id === savedId); if (hit) return hit; }
  return list.companies.find((c) => c.id === list.defaultId) ?? list.companies[0] ?? null;
}

/** Small pencil next to "Company": opens the list of THIS account's companies; the pick is kept on the bill. */
export function CompanyPickButton({ lang, accountCode, accountName, sideLabel, value, onPick, disabled, testId }: {
  lang: string; accountCode: string; accountName?: string; sideLabel: string; value?: string | null;
  onPick: (company: AccountCompany) => void; disabled?: boolean; testId?: string;
}) {
  const s = useErpScreen("bk", lang);
  const [open, setOpen] = useState(false);
  if (!accountCode || disabled) return null;
  return (
    <>
      <button type="button" data-testid={testId} onClick={() => setOpen(true)} aria-label={s.t("change_company", "Change company")} title={s.t("change_company", "Change company")}
        className="ms-1 inline-grid h-6 w-6 shrink-0 place-items-center rounded-md border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 print:hidden dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300">
        <Pencil className="h-3 w-3" aria-hidden="true" />
      </button>
      {open && <CompanyPickWindow lang={lang} accountCode={accountCode} accountName={accountName} sideLabel={sideLabel} value={value}
        onClose={() => setOpen(false)} onPick={(c) => { onPick(c); setOpen(false); }} />}
    </>
  );
}

function CompanyPickWindow({ lang, accountCode, accountName, sideLabel, value, onPick, onClose }: {
  lang: string; accountCode: string; accountName?: string; sideLabel: string; value?: string | null;
  onPick: (company: AccountCompany) => void; onClose: () => void;
}) {
  const s = useErpScreen("bk", lang);
  const list = useAccountCompanies(accountCode, lang);
  const current = chosenCompany(list, value);
  const [picked, setPicked] = useState<string | null>(null);
  const [needle, setNeedle] = useState("");
  const selected = picked ?? current?.id ?? null;
  const shown = useMemo(() => {
    const q = needle.trim().toLowerCase();
    return q ? list.companies.filter((c) => `${c.name} ${c.address} ${c.phone}`.toLowerCase().includes(q)) : list.companies;
  }, [list.companies, needle]);
  return (
    <SimpleModal title={`${s.t("select_company", "Select Company")} — ${sideLabel}`} onClose={onClose} className="max-w-lg">
      <div dir={s.dir} data-testid="bk-company-window" className="space-y-3">
        <p className="text-xs text-slate-600 dark:text-slate-300">
          {s.t("account", "Account")}: <b className="text-slate-900 dark:text-slate-100"><bdi>{[accountCode, accountName].filter(Boolean).join(" · ")}</bdi></b>
          {" — "}{s.t("only_this_account", "only this account's companies are shown.")}
        </p>
        <label className="flex h-10 items-center gap-2 rounded-xl border border-slate-300 px-3 dark:border-slate-700">
          <Search className="h-4 w-4 text-slate-400" aria-hidden="true" />
          <input value={needle} onChange={(e) => setNeedle(e.target.value)} placeholder={s.t("search_company", "Search company…")} aria-label={s.t("search_company", "Search company…")}
            className="min-w-0 flex-1 bg-transparent text-base outline-none sm:text-sm" />
        </label>
        {list.status === "loading" && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{s.t("loading", "Loading…")}</p>}
        {list.status === "error" && <p role="alert" className="text-sm font-semibold text-red-700">{s.t("load_failed", "The list could not be loaded. Try again.")}</p>}
        {list.status === "ok" && !list.companies.length && <p className="text-sm font-semibold text-amber-700 dark:text-amber-300">{s.t("no_companies", "This account has no linked company. Link one on Account Setup first.")}</p>}
        <div role="radiogroup" aria-label={s.t("select_company", "Select Company")} className="max-h-[50vh] space-y-2 overflow-y-auto">
          {shown.map((c) => {
            const on = c.id === selected;
            return (
              <button key={c.id} type="button" role="radio" aria-checked={on} data-testid="bk-company-option" onClick={() => setPicked(c.id)}
                className={cn("flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-start", on ? "border-blue-600 bg-blue-50 dark:bg-blue-950/40" : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800")}>
                <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full border-2", on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300")}>{on && <Check className="h-3 w-3" aria-hidden="true" />}</span>
                <span className="min-w-0">
                  <b className="block text-sm text-slate-900 dark:text-slate-100"><bdi>{c.name}</bdi></b>
                  {(c.address || c.phone) && <span className="block text-xs text-slate-500"><bdi>{[c.address, c.phone].filter(Boolean).join(" · ")}</bdi></span>}
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <button type="button" onClick={onClose} className={bkSecondaryBtn}>{s.t("cancel", "Cancel")}</button>
          <button type="button" data-testid="bk-company-save" disabled={!selected} onClick={() => { const c = list.companies.find((x) => x.id === selected); if (c) onPick(c); }} className={bkPrimaryBtn}>
            <Save className="h-4 w-4" aria-hidden="true" />{s.t("save", "Save")}
          </button>
        </div>
      </div>
    </SimpleModal>
  );
}
