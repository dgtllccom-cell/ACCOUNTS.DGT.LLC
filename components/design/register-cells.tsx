"use client";

/**
 * Cells shared by the booking registers (Purchase / Sales Booking, Transport Payment) — owner demo 26-Dec-2026:
 * one number with its date below (hover = the four serials), role-wise branch / user, account lines, stacked value + sub value.
 * Display only; every value comes from the page's own row.
 */
import React, { type ReactNode } from "react";
import { cn } from "@/lib/utils";

export const rgTh = "border border-slate-300 bg-[#eff6ff] px-2 py-1.5 text-start align-bottom text-[11px] font-extrabold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
export const rgTd = "border border-slate-300 px-2 py-1.5 text-start align-top text-[12px] leading-tight text-slate-900 dark:border-slate-700 dark:text-slate-100";
export const rgNum = "text-end tabular-nums";
export const rgGroupTh = "border border-slate-300 px-2 py-1.5 text-center text-[10.5px] font-black uppercase tracking-[0.5px] dark:border-slate-700";

export function RgHead({ label, sub, numeric, className }: { label: ReactNode; sub?: ReactNode; numeric?: boolean; className?: string }) {
  return (
    <th className={cn(rgTh, numeric && "text-end", "whitespace-nowrap", className)}>
      {label}{sub ? <small className="block text-[10px] font-bold text-slate-500">{sub}</small> : null}
    </th>
  );
}

export const RgSub = ({ children, className }: { children: ReactNode; className?: string }) => (
  <small className={cn("block text-[10.5px] font-semibold text-slate-500", className)}>{children}</small>
);

/** One number (bold) with its date below; hover / focus shows every serial, one per line. */
export function RgSerial({ no, date, serials, tone = "blue", extra }: { no: string; date?: ReactNode; serials: string[]; tone?: "blue" | "slate"; extra?: ReactNode }) {
  const lines = serials.filter(Boolean);
  return (
    <>
      <b tabIndex={0} title={lines.join("\n")} dir="ltr"
        className={cn("group relative cursor-help border-b border-dotted font-mono", tone === "blue" ? "border-[#1d4ed8] text-[#1d4ed8] dark:text-blue-400" : "border-slate-400")}>
        {no || "—"}
        {lines.length ? <span role="tooltip" className="pointer-events-none absolute start-0 top-[calc(100%+6px)] z-30 hidden whitespace-pre rounded-md bg-slate-900 px-2.5 py-1.5 font-sans text-xs font-semibold leading-relaxed text-white group-hover:block group-focus:block">{lines.join("\n")}</span> : null}
      </b>
      {extra}
      {date ? <RgSub><span dir="ltr">{date}</span></RgSub> : null}
    </>
  );
}

/** Branch column by role: Super Admin = short code (hover = country › branch), Country Admin = branch name, Branch = user code · name. */
export function RgBranchOrUser({ level, code, name, path, userCode, userName }: {
  level: "super" | "country" | "branch"; code?: string; name?: string; path?: string; userCode?: string; userName?: string;
}) {
  if (level === "branch") return <><b dir="ltr">{userCode || userName || "—"}</b>{userCode && userName ? <RgSub>{userName}</RgSub> : null}</>;
  if (level === "country") return <b>{name || code || "—"}</b>;
  return <b tabIndex={0} title={path || name} className="cursor-help border-b border-dotted border-slate-400 font-mono" dir="ltr">{code || name || "—"}</b>;
}

/** Account lines: a coloured letter, the account number, the name (small). */
export function RgAccounts({ lines }: { lines: Array<{ tag: string; tone: "amber" | "green"; code?: string; name?: string }> }) {
  return (
    <>
      {lines.map((l, i) => (
        <div key={i} className={cn("whitespace-nowrap", i && "mt-0.5")}>
          <b className={cn("text-[11px]", l.tone === "amber" ? "text-[#b45309]" : "text-[#047857]")}>{l.tag}</b>{" "}
          <b className="font-mono" dir="ltr">{l.code || "—"}</b>{" "}
          <span className="text-[10.5px] text-slate-500">{l.name || ""}</span>
        </div>
      ))}
    </>
  );
}

/** Amount with its currency, a second line below (final currency, rate…). */
export function RgMoney({ value, cur, sub, tone }: { value: string; cur?: string; sub?: ReactNode; tone?: "green" | "red" | "blue" }) {
  const c = tone === "green" ? "text-[#047857]" : tone === "red" ? "text-[#b91c1c]" : tone === "blue" ? "text-[#1d4ed8]" : "";
  return (
    <>
      <span dir="ltr" className="whitespace-nowrap"><b className={c}>{value}</b>{cur ? <span className="ms-1 text-[10.5px] font-bold text-slate-500">{cur}</span> : null}</span>
      {sub ? <RgSub><span dir="ltr">{sub}</span></RgSub> : null}
    </>
  );
}

/** A place packet: country (bold), port, date. */
export function RgPlace({ country, port, date, tag }: { country?: string; port?: string; date?: string; tag?: string }) {
  const none = (v?: string) => !v || v === "-" || v === "—";
  if (none(country) && none(port) && none(date)) return <span className="text-slate-400">{tag ? <span className="me-1 rounded bg-violet-50 px-1 text-[10px] font-black text-violet-700">{tag}</span> : null}—</span>;
  return (
    <>
      <span className="whitespace-nowrap">{tag ? <span className="me-1 rounded bg-violet-50 px-1 text-[10px] font-black text-violet-700">{tag}</span> : null}<b>{none(country) ? "—" : country}</b></span>
      <RgSub>{none(port) ? "—" : port}</RgSub>
      <RgSub><span dir="ltr">{none(date) ? "—" : date}</span></RgSub>
    </>
  );
}
