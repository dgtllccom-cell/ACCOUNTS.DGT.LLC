"use client";

/**
 * Shared pieces of the three READ-ONLY stock lot reports (owner demo 26-Dec-2026: Stock Lot Ledger, Booked · On the way · Received,
 * Lot × Warehouse): one thin top bar (Back → title → role chip → search / dropdowns → Print → ⋮ → ✕), the 3 page cards, the table
 * panel title strip, and the role-wise branch / user cell. Display only — no writes.
 * Print goes through the shared preview (printScreen → slim A4, full grid lines, selected language / RTL), never window.print().
 */
import { FixedRows } from "@/components/design/fixed-rows";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Printer, MoreVertical, X, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { rgTd, RgBranchOrUser, RgSub } from "@/components/design/register-cells";
import type { ErpScreen } from "@/lib/i18n/use-erp-screen";
import type { StockJournalRow } from "@/lib/services/stock-journal-service";
import { fetchAllJournalRows, type Place } from "@/lib/stock-journal/lot-reports";
import { printScreen } from "@/lib/reports/print-dom-fragment";

export type RoleLevel = "super" | "country" | "branch";

export function roleLevelOf(role: string | null | undefined): RoleLevel {
  return role === "super_admin" ? "super" : role === "country_admin" ? "country" : "branch";
}

export const fmtQty = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
export const fmtKg = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });

/** Text / select on the top bar. */
export const barInput = "h-[34px] rounded-lg border-0 bg-white px-2.5 text-[12.5px] font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-white/60";
const barBtn = "inline-flex h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/25 bg-white/[0.12] px-3 text-[12.5px] font-bold text-white hover:bg-white/20 cursor-pointer";

export function LotTopBar({ s, title, icon, roleChip, children, onRefresh }: {
  s: ErpScreen; title: string; icon: React.ReactNode; roleChip: string; children?: React.ReactNode; onRefresh?: () => void;
}) {
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  return (
    <section data-erp-page-actions className="relative z-30 flex flex-wrap items-center gap-2.5 rounded-xl bg-[linear-gradient(90deg,#312e81,#1d4ed8)] px-2.5 py-2 text-white print:hidden">
      <button type="button" onClick={() => window.history.back()} className={cn(barBtn, "border-white bg-white text-[#1e3a8a] hover:bg-white/90")}>
        <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />{s.t("back", "Back")}
      </button>
      <h1 className="m-0 flex items-center gap-2 text-base font-extrabold [&_svg]:h-4 [&_svg]:w-4">{icon}{title}</h1>
      <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-800">● {roleChip}</span>
      <span className="flex-1" />
      {children}
      <button type="button" data-testid="lot-print" onClick={() => printScreen(title)} className={barBtn}><Printer className="h-3.5 w-3.5" aria-hidden="true" />{s.t("print", "Print")}</button>
      <div className="relative">
        <button type="button" aria-haspopup="menu" aria-expanded={menu} aria-label={s.t("more", "More")} onClick={() => setMenu((v) => !v)} className={cn(barBtn, "w-[34px] justify-center px-0")}>
          <MoreVertical className="h-4 w-4" aria-hidden="true" />
        </button>
        {menu ? (
          <div role="menu" className="absolute end-0 top-10 z-40 min-w-[210px] rounded-lg border border-slate-200 bg-white p-1 text-start text-slate-900 shadow-xl">
            {onRefresh ? (
              <button type="button" role="menuitem" onClick={() => { setMenu(false); onRefresh(); }} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-start text-[12.5px] font-bold hover:bg-indigo-50">
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />{s.t("refresh", "Refresh")}
              </button>
            ) : null}
            <Link role="menuitem" href="/dashboard/stock/lot-ledger" className="block rounded-md px-2.5 py-2 text-[12.5px] font-bold hover:bg-indigo-50">{s.t("nav_lot_ledger", "Stock Lot Ledger")}</Link>
            <Link role="menuitem" href="/dashboard/stock/pipeline" className="block rounded-md px-2.5 py-2 text-[12.5px] font-bold hover:bg-indigo-50">{s.t("nav_pipeline", "Booked · On the way · Received")}</Link>
            <Link role="menuitem" href="/dashboard/stock/lot-warehouse" className="block rounded-md px-2.5 py-2 text-[12.5px] font-bold hover:bg-indigo-50">{s.t("nav_lot_wh", "Lot × Warehouse balance")}</Link>
            <Link role="menuitem" href="/dashboard/purchase/stock/journal" className="block rounded-md px-2.5 py-2 text-[12.5px] font-bold text-emerald-700 hover:bg-indigo-50">{s.t("open_journal", "Open Stock Journal")}</Link>
          </div>
        ) : null}
      </div>
      <button type="button" aria-label={s.t("close", "Close")} onClick={() => router.push("/dashboard")} className={cn(barBtn, "w-[34px] justify-center border-white bg-white px-0 text-[#b91c1c] hover:bg-white/90")}>
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </section>
  );
}

export function LotCards({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{children}</div>;
}

export function LotCard({ title, sub, color, children, testId }: { title: string; sub?: string; color: string; children: React.ReactNode; testId?: string }) {
  return (
    <section data-testid={testId} className="flex min-w-0 flex-col gap-2 rounded-xl border border-t-[3px] border-slate-200 bg-white px-3.5 py-2.5" style={{ borderTopColor: color }}>
      <div>
        <h3 className="m-0 text-[13.5px] font-extrabold text-slate-900">{title}</h3>
        {sub ? <p className="m-0 text-[11.5px] text-slate-500">{sub}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Three big figures side by side (Total IN / OUT / Balance …). */
export function LotKpis({ items }: { items: Array<{ label: string; value: string; color: string }> }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map((k) => (
        <div key={k.label} className="border-s-2 ps-2" style={{ borderColor: k.color }}>
          <small className="block text-[10.5px] font-extrabold uppercase text-slate-500">{k.label}</small>
          <b className="text-[19px] tabular-nums" style={{ color: k.color }} dir="ltr">{k.value}</b>
        </div>
      ))}
    </div>
  );
}

export function LotRows({ rows }: { rows: Array<{ label: React.ReactNode; value: React.ReactNode; dot?: string }> }) {
  return (
    <div>
      {rows.map((r, i) => (
        <div key={i} className="flex items-center justify-between gap-3 border-b border-slate-100 py-1 text-[12.5px] last:border-0">
          <span className="flex items-center gap-2">{r.dot ? <i className="h-2 w-2 rounded-full" style={{ background: r.dot }} /> : null}{r.label}</span>
          <b className="text-end tabular-nums">{r.value}</b>
        </div>
      ))}
    </div>
  );
}

/** White panel holding a table, with the gradient title strip of the demo. */
export function LotPanel({ title, count, hint, children, testId, right }: { title: string; count?: string; hint?: string; children: React.ReactNode; testId?: string; right?: React.ReactNode }) {
  return (
    <section data-testid={testId} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-2.5 border-b-[3px] border-indigo-600 bg-[linear-gradient(90deg,#eef2ff,#fff)] px-3.5 py-2.5">
        <h2 className="m-0 bg-[linear-gradient(90deg,#4338ca,#0e7490)] bg-clip-text text-base font-black text-transparent">{title}</h2>
        {count ? <span className="rounded-full bg-indigo-600 px-2.5 py-px text-xs font-extrabold text-white">{count}</span> : null}
        {hint ? <span data-print-hide className="rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[11.5px] font-extrabold text-violet-700">{hint}</span> : null}
        {right ? <span className="ms-auto">{right}</span> : null}
      </div>
      <FixedRows>{children}</FixedRows>
    </section>
  );
}

/** table class: full grid lines, natural width (never squeezed / truncated), scrolls sideways on small screens */
export const lotTable = "w-max min-w-full border-collapse text-[12px]";

/** Role-wise branch / user cell (Super Admin: code, hover country · main branch; Country Admin: branch name; Branch: user). */
export function BranchCell({ level, s, code, name, country, main }: { level: RoleLevel; s: ErpScreen; code: string; name: string; country: string; main: string }) {
  const path = [name, `${s.t("country", "Country")}: ${country || "—"}`, `${s.t("main_branch", "Main branch")}: ${main || "—"}`].join("\n");
  return (
    <td className={cn(rgTd, "whitespace-nowrap")}>
      <RgBranchOrUser level={level} code={code} name={name} path={path} />
      {level === "super" ? <RgSub>{country || "—"}</RgSub> : level === "country" ? <RgSub><span dir="ltr">{code}</span></RgSub> : null}
    </td>
  );
}

/** Status / place chip. */
export function Chip({ tone, children }: { tone: "store" | "transit" | "port" | "warehouse" | "sold"; children: React.ReactNode }) {
  const c = {
    store: "bg-emerald-100 text-emerald-700 border-emerald-200",
    transit: "bg-blue-100 text-blue-700 border-blue-200",
    port: "bg-amber-100 text-amber-700 border-amber-200",
    warehouse: "bg-violet-100 text-violet-700 border-violet-200",
    sold: "bg-red-100 text-red-700 border-red-200",
  }[tone];
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-extrabold", c)}><i className="h-[7px] w-[7px] rounded-full bg-current" />{children}</span>;
}

/** Loading / error / empty row. */
export function StateRow({ cols, loading, failed, empty, s, onRetry }: { cols: number; loading: boolean; failed: boolean; empty: boolean; s: ErpScreen; onRetry: () => void }) {
  if (!loading && !failed && !empty) return null;
  return (
    <tr>
      <td colSpan={cols} className={cn(rgTd, "px-3 py-10 text-center text-slate-500")}>
        {loading ? s.t("loading", "Loading…") : failed ? (
          <>
            <span className="me-2 text-rose-700">{s.t("error", "Stock could not be loaded.")}</span>
            <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2 py-1 font-bold text-slate-700 hover:bg-slate-50">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />{s.t("retry", "Retry")}
            </button>
          </>
        ) : s.t("empty", "No stock found.")}
      </td>
    </tr>
  );
}

/** Every scoped Stock Journal row (read-only; scope is enforced by the API). */
export function useJournalRows(lang: string) {
  const [rows, setRows] = useState<StockJournalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    fetchAllJournalRows(lang)
      .then((r) => { if (!cancelled) setRows(r); })
      .catch(() => { if (!cancelled) { setRows([]); setFailed(true); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [lang, reload]);
  return { rows, loading, failed, retry: () => setReload((n) => n + 1) };
}

/** "Super Admin · All countries" / "Country Admin · <country>" / "Branch · <branch>" */
export function roleChipText(s: ErpScreen, level: RoleLevel, rows: StockJournalRow[]): string {
  if (level === "super") return `${s.t("role_super", "Super Admin")} · ${s.t("all_countries", "All countries")}`;
  if (level === "country") return `${s.t("role_country", "Country Admin")} · ${rows[0]?.countryName || "—"}`;
  return `${s.t("role_branch", "Branch")} · ${rows[0]?.branchName || "—"}`;
}

/** Display name of a place in the viewer's language (port / warehouse names are business data). */
export function placeLabel(s: ErpScreen, p: Place | null | undefined): string {
  if (!p) return "—";
  if (p.kind === "transit") return s.t("on_the_way", "On the way");
  if (p.kind === "store") return s.t("store", "Store");
  if (p.kind === "port") return p.name || s.t("at_port", "At port");
  return p.name;
}
export const placeTone = (p: Place | null | undefined): "store" | "transit" | "port" | "warehouse" => (p ? p.kind : "store");
