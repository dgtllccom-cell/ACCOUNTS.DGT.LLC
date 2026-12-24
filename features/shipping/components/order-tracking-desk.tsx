"use client";

/**
 * Container & Vessel Tracking — customer orders desk (owner flow, Dec 2026):
 * New Customer Order → Customer Order Transfer → Container & Vessel Tracking → bills
 * (Customer Bill · Truck Expenses · Truck Freight / Rent · Custom Bills · Other Expenses · Agent Bill).
 * Shipping & Clearing only: it reads the customer orders and records a transfer on the order (the same
 * expense-transfer record Order Transfer writes). Nothing here touches Purchase / Sales or the P/S Journal.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Send, X } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { KpiCards3 } from "@/components/ui/kpi-cards3";
import { RowMoreMenu, roleBreakdown } from "@/components/layout/top-bar-tools";

type Dest = "customer" | "truck" | "truck_freight" | "customs" | "other" | "clearing_agent";
type Order = {
  id: string;
  order_no: string;
  status?: string;
  customer_name?: string;
  goods_name?: string;
  loading_country_name?: string;
  receiving_country_name?: string;
  route_name?: string;
  transport_mode?: string;
  truck_number?: string;
  expense_transfer?: { user?: string; branchName?: string | null } | null;
  expense_destinations?: string[];
  tracking_at?: string | null;
};

const DESKS: Array<{ key: Dest; color: string }> = [
  { key: "customer", color: "#2563eb" },
  { key: "truck", color: "#0891b2" },
  { key: "truck_freight", color: "#7c3aed" },
  { key: "customs", color: "#d97706" },
  { key: "other", color: "#64748b" },
  { key: "clearing_agent", color: "#059669" },
];

export function OrderTrackingDesk() {
  const s = useErpScreen("otd");
  const lang = s.lang;
  const scope = useErpScope();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  // Send to bill opens a transfer form first (like the Purchase / Local Purchase loading transfer): bill desk, the user it goes to, date, note.
  type AssignUser = { id: string; name: string; cityBranchName?: string; countryBranchName?: string; countryName?: string };
  const [users, setUsers] = useState<AssignUser[]>([]);
  const [form, setForm] = useState<{ order: Order; desk: Dest; userId: string; date: string; memo: string; tried: boolean } | null>(null);
  useEffect(() => {
    fetch("/api/erp/users/eligible-assignees", { credentials: "include" }).then((r) => r.json()).then((j) => { if (Array.isArray(j?.users)) setUsers(j.users); }).catch(() => {});
  }, []);

  const deskLabel = (d: Dest) =>
    d === "customer" ? s.t("d_customer", "Customer Bill")
      : d === "truck" ? s.t("d_truck", "Truck Expenses")
        : d === "truck_freight" ? s.t("d_truck_freight", "Truck Freight / Rent")
          : d === "customs" ? s.t("d_customs", "Custom Bills")
            : d === "other" ? s.t("d_other", "Other Expenses")
              : s.t("d_agent", "Agent Bill");

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await fetch("/api/erp/clearing-agent/customer-order", { credentials: "include" });
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(String(res.status));
      setOrders((json.data as Order[]).filter((o) => (o.expense_destinations ?? []).includes("tracking")));
    } catch {
      setFailed(true);
      setOrders([]);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const openForm = (o: Order, d: Dest) => setForm({ order: o, desk: d, userId: "", date: new Date().toISOString().slice(0, 10), memo: "", tried: false });
  const send = async () => {
    if (!form) return;
    if (!form.userId) { setForm({ ...form, tried: true }); return; }
    const o = form.order, d = form.desk;
    const u = users.find((x) => x.id === form.userId);
    setBusy(o.id + d);
    setNotice(null);
    try {
      const res = await fetch(`/api/erp/clearing-agent/customer-order/${encodeURIComponent(o.id)}/expense-transfer`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          destination: d,
          assignedUserId: u?.id ?? null,
          assignedUser: u?.name ?? "",
          assignedBranch: u?.cityBranchName || u?.countryBranchName || null,
          date: form.date,
          memo: form.memo.trim() || "Sent from Container & Vessel Tracking",
          routingStage: "tracking",
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || String(res.status));
      setNotice({ ok: true, text: s.t("sent", "{no} sent to {desk}.").replace("{no}", o.order_no).replace("{desk}", deskLabel(d)) });
      setForm(null);
      await load();
    } catch {
      setNotice({ ok: false, text: s.t("send_failed", "Could not send. Nothing was changed — please try again.") });
    } finally {
      setBusy(null);
    }
  };

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (orders ?? []).filter((o) => !term || [o.order_no, o.customer_name, o.goods_name, o.route_name, o.truck_number, o.loading_country_name, o.receiving_country_name].some((v) => (v || "").toLowerCase().includes(term)));
  }, [orders, q]);
  const all = orders ?? [];
  const has = (o: Order, d: Dest) => (o.expense_destinations ?? []).includes(d);
  const byMode = (m: string) => all.filter((o) => (o.transport_mode || "").toLowerCase().includes(m)).length;
  const role = roleBreakdown(lang, scope, all, {
    country: (o) => o.loading_country_name,
    branch: (o) => o.expense_transfer?.branchName,
    user: (o) => o.expense_transfer?.user,
  });

  return (
    <section dir={s.dir} data-testid="order-tracking-desk" className="space-y-3">
      <p className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-semibold text-slate-600 dark:text-slate-300">
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 dark:bg-slate-800">{s.t("f_order", "New Customer Order")}</span>
        <span aria-hidden className="text-slate-400">→</span>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 dark:bg-slate-800">{s.t("f_transfer", "Customer Order Transfer")}</span>
        <span aria-hidden className="text-slate-400">→</span>
        <span className="rounded-full bg-violet-100 px-2.5 py-0.5 font-bold text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">{s.t("f_tracking", "Container & Vessel Tracking")}</span>
        <span aria-hidden className="text-slate-400">→</span>
        {DESKS.map((d) => <span key={d.key} className="rounded-full bg-slate-100 px-2.5 py-0.5 dark:bg-slate-800">{deskLabel(d.key)}</span>)}
        <span className="basis-full text-[11px] font-medium text-slate-500">{s.t("f_note", "Shipping & Clearing only. Orders here are not linked to Purchase / Sales and never go to the P/S Journal transfer.")}</span>
      </p>

      <KpiCards3
        cards={[
          { title: s.t("k_total", "Total Shipments"), sub: s.t("k_total_sub", "Received from Customer Order Transfer"), value: all.length, rows: [[s.t("k_road", "By road"), byMode("road")], [s.t("k_sea", "By sea"), byMode("sea")], [s.t("k_no_bill", "No bill yet"), all.filter((o) => !DESKS.some((d) => has(o, d.key))).length]] },
          { title: s.t("k_bills", "Sent to bills"), sub: s.t("k_bills_sub", "Bill desk · orders"), value: all.filter((o) => DESKS.some((d) => has(o, d.key))).length, rows: DESKS.map((d) => [deskLabel(d.key), all.filter((o) => has(o, d.key)).length] as [string, number]) },
          { title: role.title, sub: role.sub, value: all.length, rows: role.rows.length ? role.rows : [["—", 0]] },
        ]}
      />

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
          <b className="text-[12.5px] font-black text-slate-900 dark:text-slate-100">{s.t("t_title", "Orders from Customer Order Transfer")}</b>
          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300" dir="ltr">{rows.length}</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={s.t("search", "Search order, customer, truck…")} aria-label={s.t("search", "Search order, customer, truck…")}
            className="ms-auto h-7 w-56 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11.5px] outline-none focus:border-blue-400 focus:bg-white dark:border-slate-700 dark:bg-slate-800" data-testid="otd-search" />
        </div>
        {notice ? <p role="status" className={`px-3 py-1.5 text-[11.5px] font-semibold ${notice.ok ? "text-emerald-700" : "text-rose-600"}`}>{notice.text}</p> : null}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-sm">
            <thead className="bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:bg-slate-900/50">
              <tr>
                <th className="px-3 py-2 text-start">#</th>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("c_order", "Order")}<small className="block text-[10px] font-semibold normal-case text-slate-400">{s.t("c_customer", "Customer")}</small></th>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("c_goods", "Goods")}</th>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("c_route", "Route")}</th>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("c_mode", "Mode")}<small className="block text-[10px] font-semibold normal-case text-slate-400">{s.t("c_truck", "Truck")}</small></th>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("c_received", "Received")}</th>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("c_bills", "Bills")}<small className="block text-[10px] font-semibold normal-case text-slate-400">{s.t("c_bills_sub", "Sent to bill desks")}</small></th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {orders === null ? (
                <tr><td colSpan={8} className="p-6 text-center text-xs text-slate-500"><Loader2 className="me-1 inline h-4 w-4 animate-spin" />{s.t("loading", "Loading…")}</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={8} className="p-6 text-center text-xs text-slate-500">{failed ? s.t("load_failed", "Could not load the orders.") : s.t("empty", "No orders received from Customer Order Transfer yet.")}</td></tr>
              ) : rows.map((o, i) => (
                <tr key={o.id} data-testid="otd-row">
                  <td className="px-3 py-2 font-mono text-xs text-slate-500" dir="ltr">{i + 1}</td>
                  <td className="px-3 py-2"><b className="font-mono text-[12.5px]" dir="ltr">{o.order_no}</b><small className="block text-[11px] text-slate-500">{o.customer_name || "—"}</small></td>
                  <td className="px-3 py-2 text-xs">{o.goods_name || "—"}</td>
                  <td className="px-3 py-2 text-xs">{o.route_name || [o.loading_country_name, o.receiving_country_name].filter(Boolean).join(" → ") || "—"}</td>
                  <td className="px-3 py-2 text-xs"><b>{o.transport_mode || "—"}</b><small className="block font-mono text-[11px] text-slate-500" dir="ltr">{o.truck_number || ""}</small></td>
                  <td className="px-3 py-2 font-mono text-xs" dir="ltr">{o.tracking_at || "—"}</td>
                  <td className="px-3 py-2">
                    <span className="flex max-w-[340px] flex-wrap gap-1">
                      {DESKS.map((d) => {
                        const on = has(o, d.key);
                        return (
                          <span key={d.key} className="whitespace-nowrap rounded-full px-1.5 py-px text-[10.5px] font-bold"
                            style={on ? { color: d.color, background: `color-mix(in srgb, ${d.color} 13%, white)` } : { color: "#94a3b8", background: "#f1f5f9" }}>
                            {on ? "✓ " : ""}{deskLabel(d.key)}
                          </span>
                        );
                      })}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-end">
                    <RowMoreMenu label={s.t("send_to_bill", "Send to bill")}>
                      {DESKS.map((d) => (
                        <button key={d.key} type="button" role="menuitem" disabled={busy !== null} onClick={() => openForm(o, d.key)} title={deskLabel(d.key)}>
                          {busy === o.id + d.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                          {deskLabel(d.key)}{has(o, d.key) ? " ✓" : ""}
                        </button>
                      ))}
                    </RowMoreMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {form ? (
        <div role="dialog" aria-modal="true" aria-label={s.t("form_title", "Transfer to bill")} className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" data-testid="otd-form">
          <div className="w-full max-w-lg overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-slate-900 sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
              <b className="text-sm font-black text-slate-900 dark:text-white">{s.t("form_title", "Transfer to bill")}</b>
              <button type="button" onClick={() => setForm(null)} aria-label={s.t("close", "Close")} className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-3 p-4">
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
                <span className="text-slate-500">{s.t("c_order", "Order")}</span><b className="font-mono text-end" dir="ltr">{form.order.order_no}</b>
                <span className="text-slate-500">{s.t("c_customer", "Customer")}</span><b className="text-end">{form.order.customer_name || "—"}</b>
                <span className="text-slate-500">{s.t("c_goods", "Goods")}</span><b className="text-end">{form.order.goods_name || "—"}</b>
                <span className="text-slate-500">{s.t("c_route", "Route")}</span><b className="text-end">{form.order.route_name || [form.order.loading_country_name, form.order.receiving_country_name].filter(Boolean).join(" → ") || "—"}</b>
              </div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">{s.t("f_bill", "Bill")} <span className="text-red-600">*</span>
                <select value={form.desk} onChange={(e) => setForm({ ...form, desk: e.target.value as Dest })} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950" data-testid="otd-form-desk">
                  {DESKS.map((d) => <option key={d.key} value={d.key}>{deskLabel(d.key)}{has(form.order, d.key) ? " ✓" : ""}</option>)}
                </select>
              </label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">{s.t("f_user", "Transfer to user")} <span className="text-red-600">*</span>
                <select value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value, tried: false })} aria-invalid={form.tried && !form.userId} aria-describedby="otd-user-err"
                  className={`mt-1 h-10 w-full rounded-lg border bg-white px-2 text-sm dark:bg-slate-950 ${form.tried && !form.userId ? "border-red-500 bg-red-50" : "border-slate-300 dark:border-slate-700"}`} data-testid="otd-form-user">
                  <option value="">{s.t("choose_user", "Choose user")}</option>
                  {users.map((u) => <option key={u.id} value={u.id}>{u.name}{u.cityBranchName || u.countryBranchName ? ` — ${u.cityBranchName || u.countryBranchName}` : ""}</option>)}
                </select>
                <span id="otd-user-err" aria-live="polite" className="mt-0.5 block text-[11px] font-semibold text-red-600">{form.tried && !form.userId ? s.t("user_needed", "Choose the user who will make this bill.") : ""}</span>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">{s.t("f_date", "Date")}
                  <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </label>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">{s.t("f_memo", "Note")}
                  <input value={form.memo} onChange={(e) => setForm({ ...form, memo: e.target.value })} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-950" dir="auto" />
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 px-4 py-3 dark:border-slate-800">
              <button type="button" onClick={() => setForm(null)} className="h-9 rounded-lg border border-slate-300 px-4 text-sm font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200">{s.t("cancel", "Cancel")}</button>
              <button type="button" onClick={() => void send()} disabled={busy !== null} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50" data-testid="otd-form-send">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{s.t("transfer", "Transfer")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
