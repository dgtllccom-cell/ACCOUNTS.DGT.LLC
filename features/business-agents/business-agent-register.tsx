"use client";

/**
 * Business Agent register (owner request 27-Dec-2026) — READ ONLY.
 * Every Clearing Agent saved from the P/S Global Journal Transfer form (purchase, local purchase, sales booking, local sales) is listed
 * here from the same data (bill_expense_pending_bills + Bill Expenses + Expenses Bill + the lane / loading row). Nothing is written.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";

type Row = {
  id: string; kind: string; typeLabel: string; agentType: "own_office" | "others" | "direct"; agentKey: string; agentName: string;
  accountNo: string | null; officeLabel: string | null; billNo: string | null; manualBillNo: string | null; sourceModule: string;
  billParty: string | null; containerNo: string | null; truckNo: string | null; blNo: string | null; goodsName: string | null;
  status: "pending" | "completed" | "cancelled"; expenseSerialNo: string | null; posted: boolean; amount: number | null;
  currency: string | null; laneStatus: string | null; currentLocation: string | null; holder: string | null; createdAt: string | null;
};
type Payload = { ready: boolean; hideAmounts: boolean; rows: Row[] };

const SOURCES = ["purchase_booking", "local_purchase", "sales_booking", "local_sales"] as const;
const selectCls = "h-9 rounded-lg border border-slate-300 bg-white px-2 text-[13px] text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const day = (v?: string | null) => (v ? new Date(v).toLocaleDateString("en-GB") : "");
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function BusinessAgentRegister({ lang }: { lang?: string | null }) {
  const s = useErpScreen("bar", lang);
  const [data, setData] = useState<Payload | null>(null);
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [kind, setKind] = useState<"clearing_agent" | "all">("clearing_agent");
  const [source, setSource] = useState("");
  const [agentType, setAgentType] = useState("");
  const [status, setStatus] = useState("");
  const [agent, setAgent] = useState("");
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try {
      const p = new URLSearchParams({ kind });
      if (source) p.set("source", source);
      if (agentType) p.set("agentType", agentType);
      if (status) p.set("status", status);
      setData(await apiGet<Payload>(`/api/erp/business-agents?${p.toString()}`));
    } catch (e: any) { setErr(e?.message || s.t("error", "The agent register could not be loaded.")); }
    finally { setBusy(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, source, agentType, status]);
  useEffect(() => { void load(); }, [load]);

  const agents = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of data?.rows ?? []) if (r.agentName) m.set(r.agentKey, r.agentName);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [data]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.rows ?? []).filter((r) => {
      if (agent && r.agentKey !== agent) return false;
      if (!needle) return true;
      return [r.billNo, r.manualBillNo, r.containerNo, r.truckNo, r.blNo, r.agentName, r.expenseSerialNo].some((v) => v && String(v).toLowerCase().includes(needle));
    });
  }, [data, agent, q]);

  const typeLabel = (t: Row["agentType"]) => t === "own_office" ? s.t("type_office", "Our ERP office agent") : t === "others" ? s.t("type_other", "Other agent (account)") : s.t("type_direct", "Direct");
  const srcLabel = (m: string) => (SOURCES as readonly string[]).includes(m) ? s.tGlobal(`bar.src_${m}`, m) : m;
  const stLabel = (v: Row["status"]) => v === "pending" ? s.t("st_pending", "Waiting for amount") : v === "completed" ? s.t("st_completed", "Completed") : s.t("st_cancelled", "Cancelled");
  const laneLabel = (v: string | null) => (v ? s.tGlobal(`bar.ls_${v}`, v.replace(/_/g, " ")) : "");
  const workLabel = (r: Row) => r.kind === "clearing_agent" ? s.tGlobal("ebl.kind_clearing_agent", r.typeLabel) : r.typeLabel;

  return (
    <section dir={s.dir} className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">{s.t("title", "Business Agent Register")}</h1>
          <p className="mt-1 max-w-3xl text-[13px] text-slate-500">{s.t("subtitle", "Every Clearing Agent transfer from the P/S Global Journal, by agent: our ERP office agent or another agent (account). Read only.")}</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 px-3 text-[13px] dark:border-slate-700">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}{s.t("refresh", "Refresh")}
        </button>
      </header>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <label className="grid gap-1 text-[12px] text-slate-500">{s.t("f_agent", "Agent")}
          <select className={selectCls} value={agent} onChange={(e) => setAgent(e.target.value)}>
            <option value="">{s.t("all", "All")}</option>
            {agents.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-[12px] text-slate-500">{s.t("f_type", "Agent type")}
          <select className={selectCls} value={agentType} onChange={(e) => setAgentType(e.target.value)}>
            <option value="">{s.t("all", "All")}</option>
            <option value="own_office">{typeLabel("own_office")}</option>
            <option value="others">{typeLabel("others")}</option>
            <option value="direct">{typeLabel("direct")}</option>
          </select>
        </label>
        <label className="grid gap-1 text-[12px] text-slate-500">{s.t("f_source", "Bill source")}
          <select className={selectCls} value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">{s.t("all", "All")}</option>
            {SOURCES.map((m) => <option key={m} value={m}>{srcLabel(m)}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-[12px] text-slate-500">{s.t("f_status", "Status")}
          <select className={selectCls} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{s.t("all", "All")}</option>
            <option value="pending">{s.t("st_pending", "Waiting for amount")}</option>
            <option value="completed">{s.t("st_completed", "Completed")}</option>
            <option value="cancelled">{s.t("st_cancelled", "Cancelled")}</option>
          </select>
        </label>
        <label className="grid gap-1 text-[12px] text-slate-500">{s.t("f_work", "Work type")}
          <select className={selectCls} value={kind} onChange={(e) => setKind(e.target.value as "clearing_agent" | "all")}>
            <option value="clearing_agent">{s.t("kind_agents", "Clearing Agent only")}</option>
            <option value="all">{s.t("kind_all", "All work types")}</option>
          </select>
        </label>
        <label className="grid min-w-[14rem] flex-1 gap-1 text-[12px] text-slate-500">{s.t("f_bill", "Bill no. / container / truck / B/L")}
          <input className={selectCls} value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>

      {err && <p className="rounded-lg bg-red-50 p-3 text-[13px] text-red-700">{err}</p>}
      {data && !data.ready && <p className="rounded-lg bg-amber-50 p-3 text-[13px] text-amber-800">{s.t("not_ready", "Agent transfers are not available yet (database update 20261290 pending).")}</p>}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="min-w-full text-[13px]">
          <thead className="bg-slate-50 text-[12px] text-slate-500 dark:bg-slate-800/50">
            <tr>
              {["col_agent", "col_agent_type", "col_bill", "col_source", "col_container", "col_truck", "col_bl", "col_work", "col_amount", "col_status", "col_where", "col_date"].map((k) => (
                <th key={k} className={`px-3 py-2 font-semibold ${s.textStart}`}>{s.t(k, k)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {busy && !data ? (
              <tr><td colSpan={12} className="px-3 py-6 text-center text-slate-500"><Loader2 className="me-2 inline h-4 w-4 animate-spin" />{s.t("loading", "Loading agent register...")}</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={12} className="px-3 py-6 text-center text-slate-500">{s.t("empty", "No agent transfers found.")}</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 align-top dark:border-slate-800">
                <td className="px-3 py-2"><div className="font-medium">{r.agentName || "-"}</div>{r.accountNo && <div className="text-[11px] text-slate-500">{r.accountNo}</div>}{r.agentType === "own_office" && r.officeLabel && <div className="text-[11px] text-slate-500">{r.officeLabel}</div>}</td>
                <td className="px-3 py-2">{typeLabel(r.agentType)}</td>
                <td className="px-3 py-2"><div className="font-medium">{r.billNo || "-"}</div>{r.manualBillNo && <div className="text-[11px] text-slate-500">{r.manualBillNo}</div>}{r.billParty && <div className="text-[11px] text-slate-500">{r.billParty}</div>}</td>
                <td className="px-3 py-2">{srcLabel(r.sourceModule)}</td>
                <td className="px-3 py-2" dir="ltr">{r.containerNo || "-"}</td>
                <td className="px-3 py-2" dir="ltr">{r.truckNo || "-"}</td>
                <td className="px-3 py-2" dir="ltr">{r.blNo || "-"}</td>
                <td className="px-3 py-2">{workLabel(r)}</td>
                <td className="px-3 py-2" dir="ltr">
                  {r.amount == null ? "-" : <><div>{money(r.amount)} {r.currency ?? ""}</div><div className="text-[11px] text-slate-500">{r.expenseSerialNo} · {r.posted ? s.t("posted", "Posted to Roznamcha") : s.t("unposted", "Not posted")}</div></>}
                </td>
                <td className="px-3 py-2">{stLabel(r.status)}</td>
                <td className="px-3 py-2">
                  {r.laneStatus || r.currentLocation || r.holder ? (<>
                    {r.laneStatus && <div className="font-medium">{laneLabel(r.laneStatus)}</div>}
                    {r.currentLocation && <div className="text-[11px] text-slate-500">{r.currentLocation}</div>}
                    {r.holder && <div className="text-[11px] text-slate-500">{s.t("with_holder", "With")} {r.holder}</div>}
                  </>) : <span className="text-slate-400">{s.t("no_goods_info", "No load record linked")}</span>}
                </td>
                <td className="px-3 py-2" dir="ltr">{day(r.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[12px] text-slate-500">{rows.length} {s.t("rows", "rows")}</p>
    </section>
  );
}
