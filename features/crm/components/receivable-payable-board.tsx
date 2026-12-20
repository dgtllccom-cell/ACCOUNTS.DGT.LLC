"use client";

// Receivable & Payable board (owner design, release 1 — 20 Dec 2026).
// Read-only: it reuses the payables/receivables engine (GET /api/erp/crm/payables-receivables), which already applies
// the login's country / branch scope and the agreed due dates (lib/services/payment-due-tracking.ts). Nothing is posted.

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Globe2, RefreshCw, Search, UserRound } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { cn } from "@/lib/utils";
import type { CrmPayablesReceivablesPayload } from "@/lib/crm/crm-payables-receivables-service";

type Scope = "global" | "country" | "branch";
type Win = "od" | "td" | "h24" | "h48" | "later" | "nodate";
type Kind = "R" | "P";

type Row = {
  id: string;
  kind: Kind;
  sourceType: string;
  no: string;
  party: string;
  currency: string;
  total: number;
  paid: number;
  balance: number;
  due: string | null;
  win: Win;
  country: string;
  branch: string;
  orderDate: string;
  category: string;
};

const WIN_COLOR: Record<Win, string> = { od: "#dc2626", td: "#ea580c", h24: "#d97706", h48: "#2563eb", later: "#64748b", nodate: "#94a3b8" };
const HOT: Win[] = ["od", "td", "h24"];

const fmt = (v: number) => (Number.isFinite(v) ? v : 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function windowOf(item: { isOverdue: boolean; isDueToday: boolean; daysRemaining: number | null; agreedDueDate: string | null }): Win {
  if (!item.agreedDueDate) return "nodate";
  if (item.isOverdue) return "od";
  if (item.isDueToday) return "td";
  if (item.daysRemaining === 1) return "h24";
  if (item.daysRemaining === 2) return "h48";
  return "later";
}

function paymentHref(r: Row): string {
  if (r.kind === "R") return "/dashboard/journal/sales-order-payment/remaining?source=booking";
  return `/dashboard/journal/purchase-order-payment/remaining?source=${r.sourceType === "local_purchase" ? "local" : "booking"}`;
}

/** Sums per currency — amounts are never converted here; each line keeps its own currency. */
function byCurrency(rows: Row[], pick: (r: Row) => number): [string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.currency || "—", (m.get(r.currency || "—") ?? 0) + pick(r));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

export function ReceivablePayableBoard({ scope, userName }: { scope: Scope; userName: string }) {
  const s = useErpScreen("rpb");
  const [data, setData] = useState<CrmPayablesReceivablesPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState<"all" | Kind>("all");
  const [win, setWin] = useState<"all" | Win>("all");
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/erp/crm/payables-receivables", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || "load_failed");
      setData(json.data as CrmPayablesReceivablesPayload);
    } catch (e: any) {
      setError(e?.message || "load_failed");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo<Row[]>(() => {
    if (!data) return [];
    const map = (kindOf: Kind) => (it: any): Row => ({
      id: it.id,
      kind: kindOf,
      sourceType: it.sourceType,
      no: it.billOrInvoiceNumber,
      party: it.supplierOrCustomerName,
      currency: it.currency,
      total: Number(it.totalPaymentAmount) || 0,
      paid: Number(it.amountPaid) || 0,
      balance: Number(it.outstandingBalance) || 0,
      due: it.agreedDueDate,
      win: windowOf(it),
      country: it.countryName ?? "",
      branch: it.branchName ?? "",
      orderDate: it.orderDate ?? "",
      category: it.category,
    });
    return [...data.salesItems.map(map("R")), ...data.purchaseItems.map(map("P"))];
  }, [data]);

  const open = useMemo(() => rows.filter((r) => r.balance > 0.005), [rows]);
  const done = useMemo(() => rows.filter((r) => r.balance <= 0.005), [rows]);
  const order: Record<Win, number> = { od: 0, td: 1, h24: 2, h48: 3, later: 4, nodate: 5 };
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return open
      .filter((r) => (kind === "all" || r.kind === kind) && (win === "all" || r.win === win))
      .filter((r) => !needle || `${r.no} ${r.party} ${r.branch} ${r.country}`.toLowerCase().includes(needle))
      .sort((a, b) => order[a.win] - order[b.win] || String(a.due ?? "").localeCompare(String(b.due ?? "")));
  }, [open, kind, win, q]); // eslint-disable-line react-hooks/exhaustive-deps

  const winLabel = (w: Win) =>
    w === "od" ? s.t("overdue", "Overdue")
    : w === "td" ? s.t("today", "Today")
    : w === "h24" ? s.t("in_24h", "24 h")
    : w === "h48" ? s.t("in_48h", "48 h")
    : w === "later" ? s.t("later", "Later")
    : s.t("no_due_date", "No due date");

  const sideCard = (k: Kind) => {
    const items = open.filter((r) => r.kind === k);
    const urgent = items.filter((r) => r.win === "od" || r.win === "td");
    const isR = k === "R";
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_14px_30px_-18px_rgba(15,23,42,.3)]" style={{ borderTop: `3px solid ${isR ? "#059669" : "#dc2626"}` }}>
        <header className="mb-3 flex items-center gap-3">
          <span className={cn("grid h-9 w-9 place-items-center rounded-xl", isR ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600")}>
            {isR ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-slate-900">{isR ? s.t("to_receive", "To receive (Receivable)") : s.t("to_pay", "To pay (Payable)")}</h2>
            <p className="text-xs text-slate-500">{items.length} {s.t("bills", "bills")}</p>
          </div>
        </header>
        <div className="mb-3 space-y-1">
          {byCurrency(items, (r) => r.balance).map(([cur, v]) => (
            <div key={cur} className="flex items-baseline gap-2">
              <span className="text-xs font-bold text-slate-500">{cur}</span>
              <b className={cn("font-mono text-2xl font-extrabold tracking-tight", isR ? "text-emerald-600" : "text-rose-600")}>{fmt(v)}</b>
            </div>
          ))}
          {items.length === 0 && <p className="text-sm font-semibold text-emerald-600">{s.t("nothing_open", "Nothing open")}</p>}
        </div>
        <div className="grid grid-cols-2 gap-px overflow-hidden border-y border-slate-100 bg-slate-100 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
          {(["od", "td", "h24", "h48"] as Win[]).map((w) => {
            const n = items.filter((r) => r.win === w).length;
            const on = kind === k && win === w;
            return (
              <button key={w} type="button" onClick={() => { setKind(on ? "all" : k); setWin(on ? "all" : w); }}
                className={cn("bg-white px-2 py-2 text-start transition hover:bg-slate-50", on && "bg-slate-50")}
                style={on ? { boxShadow: `inset 0 -3px 0 ${WIN_COLOR[w]}` } : undefined}>
                <span className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wide text-slate-500">
                  <i className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: WIN_COLOR[w] }} />{winLabel(w)}
                </span>
                <b className="block text-xl font-extrabold text-slate-900">{n}</b>
              </button>
            );
          })}
        </div>
        {urgent.length > 0 ? (
          <p className="mt-3 flex items-start gap-2 text-xs font-semibold text-rose-800">
            <span className="shrink-0 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white">{winLabel(urgent[0].win)}</span>
            <span className="min-w-0">{isR ? s.t("collect_from", "Collect from") : s.t("pay_to", "Pay to")} <b>{urgent[0].party}</b> · {urgent[0].no} · {urgent[0].currency} {fmt(urgent[0].balance)}</span>
          </p>
        ) : (
          <p className="mt-3 text-xs font-bold text-emerald-600">✓ {isR ? s.t("nothing_collect_today", "Nothing to collect today") : s.t("nothing_pay_today", "Nothing to pay today")}</p>
        )}
      </section>
    );
  };

  const scopeCard = () => {
    if (scope === "branch") {
      const branch = open[0]?.branch || done[0]?.branch || "";
      return (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_14px_30px_-18px_rgba(15,23,42,.3)]" style={{ borderTop: "3px solid #d97706" }}>
          <header className="mb-3 flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-amber-50 text-amber-600"><UserRound className="h-4 w-4" /></span>
            <h2 className="text-sm font-extrabold text-slate-900">{s.t("logged_in_branch", "Logged in from this branch")}</h2>
          </header>
          <dl className="divide-y divide-slate-100 text-sm">
            <div className="flex justify-between py-2"><dt className="text-slate-500">{s.t("user", "User")}</dt><dd className="font-bold">{userName}</dd></div>
            <div className="flex justify-between py-2"><dt className="text-slate-500">{s.t("branch", "Branch")}</dt><dd className="font-bold">{branch || "—"}</dd></div>
          </dl>
        </section>
      );
    }
    const key = scope === "global" ? "country" : "branch";
    const groups = new Map<string, Row[]>();
    for (const r of open) { const g = r[key] || "—"; groups.set(g, [...(groups.get(g) ?? []), r]); }
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_14px_30px_-18px_rgba(15,23,42,.3)]" style={{ borderTop: "3px solid #7c3aed" }}>
        <header className="mb-3 flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-50 text-violet-600"><Globe2 className="h-4 w-4" /></span>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">{scope === "global" ? s.t("countries", "Countries") : s.t("branches", "Branches")}</h2>
            <p className="text-xs text-slate-500">{s.t("due_today_overdue", "Due today and overdue")}</p>
          </div>
        </header>
        <ul className="max-h-56 divide-y divide-slate-100 overflow-auto">
          {[...groups.entries()].sort((a, b) => b[1].length - a[1].length).map(([name, items]) => {
            const hot = items.filter((r) => r.win === "od" || r.win === "td").length;
            return (
              <li key={name}>
                <button type="button" onClick={() => setQ(name === "—" ? "" : name)} className="flex w-full items-center gap-2 py-2 text-start hover:bg-slate-50">
                  <span className="min-w-0 flex-1 text-sm font-bold text-slate-800">{name}</span>
                  {hot > 0 && <span className="rounded-full bg-rose-50 px-2 text-[11px] font-extrabold text-rose-600">{hot}</span>}
                  <span className="rounded-full bg-indigo-50 px-2 text-[11px] font-extrabold text-indigo-600">{items.length}</span>
                </button>
              </li>
            );
          })}
          {groups.size === 0 && <li className="py-2 text-sm text-slate-500">{s.t("empty", "No open bills.")}</li>}
        </ul>
      </section>
    );
  };

  return (
    <div dir={s.dir} className="space-y-4 p-4">
      <style>{`@keyframes rpbHot{0%,100%{background:#fee2e2}50%{background:#fecaca}}.rpb-hot>td{animation:rpbHot 1.6s ease-in-out infinite}`}</style>
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-gradient-to-r from-indigo-950 via-indigo-800 to-blue-600 px-5 py-4 text-white shadow-lg">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-extrabold tracking-tight">{s.t("title", "Receivable & Payable")}</h1>
          <p className="text-xs text-indigo-200">{data?.forecastRange?.label ?? ""}</p>
        </div>
        <label className="flex h-9 min-w-[220px] items-center gap-2 rounded-xl bg-white px-3 text-slate-500">
          <Search className="h-4 w-4" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={s.t("search", "Search bill, party, branch…")} className="w-full bg-transparent text-sm text-slate-900 outline-none" />
        </label>
        <button type="button" onClick={() => void load()} className="flex h-9 items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-3 text-sm font-bold hover:bg-white/20">
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />{s.t("refresh", "Refresh")}
        </button>
      </div>

      {error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-700">{s.t("load_error", "Could not load the bills.")} ({error})</p>}

      <div className="grid gap-4 lg:grid-cols-3">
        {sideCard("R")}
        {sideCard("P")}
        {scopeCard()}
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_14px_30px_-18px_rgba(15,23,42,.3)]">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
          <b className="text-sm font-extrabold uppercase text-slate-900">{s.t("due_payments", "Due payments")}</b>
          <span className="rounded-full bg-indigo-50 px-2 text-xs font-extrabold text-indigo-600">{list.length}</span>
          <div className="ms-auto flex flex-wrap gap-1">
            {(["all", "R", "P"] as const).map((k) => (
              <button key={k} type="button" onClick={() => setKind(k)} className={cn("h-8 rounded-full border px-3 text-xs font-bold", kind === k ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 text-slate-600")}>
                {k === "all" ? s.t("all", "All") : k === "R" ? s.t("receivable", "To receive") : s.t("payable", "To pay")}
              </button>
            ))}
            {(["all", "od", "td", "h24", "h48", "later", "nodate"] as const).map((w) => (
              <button key={w} type="button" onClick={() => setWin(w)} className={cn("h-8 rounded-full border px-3 text-xs font-bold", win === w ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600")}>
                {w === "all" ? s.t("any_time", "Any time") : winLabel(w)}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead className="bg-slate-50 text-[10.5px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className={cn("px-3 py-2", s.textStart)}>{s.t("col_due", "Due")}<br /><small className="font-semibold normal-case">{s.t("col_window", "Window")}</small></th>
                <th className={cn("px-3 py-2", s.textStart)}>{s.t("col_bill", "Bill #")}<br /><small className="font-semibold normal-case">{s.t("col_bill_date", "Bill date")}</small></th>
                <th className={cn("px-3 py-2", s.textStart)}>{s.t("col_type", "Type")}</th>
                {scope !== "branch" && <th className={cn("px-3 py-2", s.textStart)}>{s.t("branch", "Branch")}<br /><small className="font-semibold normal-case">{s.t("country", "Country")}</small></th>}
                <th className={cn("px-3 py-2", s.textStart)}>{s.t("col_party", "Party")}</th>
                <th className={cn("px-3 py-2", s.textEnd)}>{s.t("col_total", "Bill total")}<br /><small className="font-semibold normal-case">{s.t("col_paid", "Paid")}</small></th>
                <th className={cn("px-3 py-2", s.textEnd)}>{s.t("col_balance", "Balance")}</th>
                <th className={cn("px-3 py-2", s.textStart)}>{s.t("col_action", "Action")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((r) => (
                <tr key={`${r.kind}-${r.id}`} className={cn(HOT.includes(r.win) && "rpb-hot")}>
                  <td className="px-3 py-2">
                    <span className="inline-block rounded-full px-2 py-0.5 text-[11px] font-extrabold text-white" style={{ background: WIN_COLOR[r.win] }}>{winLabel(r.win)}</span>
                    <small className="block text-slate-500">{r.due ?? "—"}</small>
                  </td>
                  <td className="px-3 py-2"><b className="font-mono">{r.no}</b><small className="block text-slate-500">{r.orderDate ? String(r.orderDate).slice(0, 10) : "—"}</small></td>
                  <td className="px-3 py-2"><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-extrabold", r.kind === "R" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>{r.kind === "R" ? s.t("receivable", "To receive") : s.t("payable", "To pay")}</span></td>
                  {scope !== "branch" && <td className="px-3 py-2"><b>{r.branch || "—"}</b><small className="block text-slate-500">{r.country || "—"}</small></td>}
                  <td className="px-3 py-2 font-semibold">{r.party || "—"}</td>
                  <td className={cn("px-3 py-2 font-mono", s.textEnd)}>{r.currency} {fmt(r.total)}<small className="block text-emerald-600">{fmt(r.paid)}</small></td>
                  <td className={cn("px-3 py-2 font-mono font-extrabold", s.textEnd, r.kind === "R" ? "text-emerald-700" : "text-rose-700")}>{r.currency} {fmt(r.balance)}</td>
                  <td className="px-3 py-2"><Link href={paymentHref(r)} className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold text-indigo-600 hover:bg-indigo-50">{s.t("open_form", "Open payment form")} ›</Link></td>
                </tr>
              ))}
              {!loading && list.length === 0 && (
                <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-500">{s.t("empty", "No open bills.")}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {scope === "global" && done.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-emerald-200 bg-white">
          <div className="border-b border-emerald-100 bg-emerald-50 px-4 py-2 text-sm font-extrabold text-emerald-800">✓ {s.t("completed_sa", "Completed — Super Admin only")} · {done.length}</div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-sm">
              <tbody className="divide-y divide-slate-100">
                {done.slice(0, 100).map((r) => (
                  <tr key={`d-${r.kind}-${r.id}`}>
                    <td className="px-3 py-2 font-mono">{r.no}</td>
                    <td className="px-3 py-2">{r.kind === "R" ? s.t("receivable", "To receive") : s.t("payable", "To pay")}</td>
                    <td className="px-3 py-2">{r.branch || "—"} · {r.country || "—"}</td>
                    <td className="px-3 py-2 font-semibold">{r.party || "—"}</td>
                    <td className={cn("px-3 py-2 font-mono", s.textEnd)}>{r.currency} {fmt(r.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
