"use client";

import type { ReactNode } from "react";
import { Building2, Globe2, ShieldCheck } from "lucide-react";
import { DEMO_THEME, DemoCard } from "@/components/design/demo-kit";
import { t } from "@/lib/i18n/ui";

/** how many bills are posted, wait for the admin, and still need work */
export type Share = { posted: number; waiting: number; open: number };
export type LevelRow = { id: string; name: string; sums: string[]; share: Share };
export type StepRow = { id: string; name: string; count: number; tone: "open" | "waiting" | "posted" };
const DOT = { open: "bg-rose-500", waiting: "bg-amber-500", posted: "bg-emerald-600" }, INK = { open: "text-rose-700 dark:text-rose-300", waiting: "text-amber-700 dark:text-amber-300", posted: "text-emerald-700 dark:text-emerald-300" };
const all = (s: Share) => s.posted + s.waiting + s.open;

function Ring({ share, label }: { share: Share; label: string }) {
  const n = all(share) || 1, R = 38, C = 2 * Math.PI * R; let at = 0;
  return (
    <svg viewBox="0 0 100 100" className="h-[104px] w-[104px] shrink-0" role="img" aria-label={`${share.posted} / ${all(share)} ${label}`}>
      <circle cx="50" cy="50" r={R} fill="none" strokeWidth="12" className="stroke-slate-100 dark:stroke-slate-800" />
      {([["posted", "#059669"], ["waiting", "#f59e0b"], ["open", "#f43f5e"]] as const).map(([k, color]) => { const len = (share[k] / n) * C, from = at; at += len; return len ? <circle key={k} cx="50" cy="50" r={R} fill="none" stroke={color} strokeWidth="12" strokeDasharray={`${Math.max(len - 2, 1)} ${C}`} strokeDashoffset={-from} transform="rotate(-90 50 50)" className="transition-[stroke-dasharray] duration-500" /> : null; })}
      <text x="50" y="51" textAnchor="middle" className="fill-slate-900 text-[19px] font-extrabold dark:fill-white">{Math.round((share.posted / n) * 100)}%</text>
      <text x="50" y="64" textAnchor="middle" className="fill-slate-600 text-[9.5px] font-semibold dark:fill-slate-300">{label}</text>
    </svg>
  );
}
const Line = ({ share }: { share: Share }) => { const n = all(share) || 1; return <span className="mt-1.5 flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">{(["posted", "waiting", "open"] as const).map((k) => share[k] ? <i key={k} className={DOT[k]} style={{ width: `${(share[k] / n) * 100}%` }} /> : null)}</span>; };
const Sums = ({ sums, none }: { sums: string[]; none: string }) => <p className="m-0 mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-0.5 tabular-nums">{(sums.length ? sums : [none]).map((s, i) => <b key={s} className={`whitespace-nowrap font-extrabold tracking-tight ${i ? "text-base text-slate-600 dark:text-slate-300" : "text-2xl text-slate-900 dark:text-white"}`}>{s}</b>)}</p>;

/** Super Admin with every bill by its step, Country Admin by country, Branch Admin by branch. Pressing a line shows only its bills. */
export function BillLevelCards({ lang, sums, share, steps, step, onStep, countries, country, onCountry, branches, branch, onBranch, branchSums, countText, doneLabel }: {
  lang: string; sums: string[]; share: Share; steps: StepRow[]; step: string; onStep: (id: string) => void;
  countries: LevelRow[]; country: string; onCountry: (id: string) => void; branches: LevelRow[]; branch: string; onBranch: (id: string) => void; branchSums: string[]; countText: (n: number) => string; /** the word of a finished bill; "Posted" when not given */ doneLabel?: string;
}) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const badge = (n: number, text: string): ReactNode => <span className="shrink-0 self-start rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{n} {text}</span>;
  const list = (rows: LevelRow[], on: string, press: (id: string) => void, color: string) => (
    <ul className="-mx-2 m-0 max-h-[218px] list-none overflow-y-auto p-0">{rows.map((r) => (
      <li key={r.id}><button type="button" aria-pressed={on === r.id} onClick={() => press(r.id)} className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-start text-xs transition-colors ${on === r.id ? "bg-blue-50 dark:bg-blue-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"}`}>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[11px] font-extrabold text-white" style={{ background: color }} aria-hidden="true">{r.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}</span>
        <span className="min-w-0 flex-1"><span className="flex items-baseline justify-between gap-3"><b className="min-w-0 break-words">{r.name}</b><b className="shrink-0 text-end tabular-nums">{r.sums.join(" + ") || countText(all(r.share))}</b></span>
          <Line share={r.share} />
          <span className="mt-1 block text-slate-600 dark:text-slate-400">{(doneLabel ? `${doneLabel}: {n}` : tt("n_posted", "{n} posted")).replace("{n}", tt("n_of_m", "{n} of {m}").replace("{n}", String(r.share.posted)).replace("{m}", String(all(r.share))))}</span></span>
      </button></li>))}</ul>
  );
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-3" data-testid="level-cards">
      <DemoCard title={tt("card_super", "Super Admin")} sub={tt("card_super_sub", "All countries and branches")} icon={<ShieldCheck />} color={DEMO_THEME.super.to} right={badge(all(share), tt("bill_many", "bills"))}>
        <Sums sums={sums} none={countText(all(share))} />
        <div className="flex flex-wrap items-center gap-4 xl:flex-nowrap"><Ring share={share} label={doneLabel ?? tt("st_posted", "Posted")} />
          <ul className="m-0 min-w-[190px] flex-1 list-none p-0 text-xs">{steps.map((s) => <li key={s.id}><button type="button" aria-pressed={step === s.id} onClick={() => onStep(s.id)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start font-semibold ${step === s.id ? "bg-blue-50 dark:bg-blue-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"}`}><i className={`h-2 w-2 shrink-0 rounded-full ${DOT[s.tone]}`} /><span className="min-w-0 flex-1">{s.name}</span><b className={s.count ? INK[s.tone] : "text-slate-500"}>{s.count}</b></button></li>)}</ul></div>
      </DemoCard>
      <DemoCard title={tt("card_country", "Country Admin")} sub={country || tt("card_all_countries", "All countries")} icon={<Globe2 />} color={DEMO_THEME.country.to} right={badge(countries.length, countries.length === 1 ? tt("country_one", "country") : tt("jr_countries", "countries"))}>{list(countries, country, onCountry, DEMO_THEME.country.to)}</DemoCard>
      <DemoCard title={tt("jr_branch_admin", "Branch Admin")} sub={branch || tt("card_all_branches", "All branches")} icon={<Building2 />} color={DEMO_THEME.branch.to} right={badge(branches.length, branches.length === 1 ? tt("branch_one", "branch") : tt("jr_branches", "branches"))}>{branchSums.length > 0 && branch ? <Sums sums={branchSums} none="" /> : null}{list(branches, branch, onBranch, DEMO_THEME.branch.to)}</DemoCard>
    </div>
  );
}
