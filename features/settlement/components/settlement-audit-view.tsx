"use client";

import { CurrencyText } from "@/components/i18n/currency-name";
import React, { useState, useEffect } from "react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";
import { JournalPrintButton } from "@/components/reports/journal-print-button";
import { ShieldCheck, RefreshCw, Clock, Filter } from "lucide-react";
import { Th } from "@/components/ui/translated-th";

export function SettlementAuditView() {
  const [history, setHistory] = useState<any[]>([]);
  const _lang = useActiveLanguage();
  const th = (x: string) => translateHeader(_lang, x);
  const [loading, setLoading] = useState(true);

  async function loadData() {
    setLoading(true);
    try {
      const res = await fetch("/api/erp/settlement/audit?limit=50");
      if (res.ok) {
        const data = await res.json();
        setHistory(data.data || data || []);
      }
    } catch (e) {
      console.error("Failed to load audit history", e);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  // Audit API caps a page at 200 rows; print fetches that maximum (on-screen list shows 50).
  async function fetchAllAudit(): Promise<Record<string, unknown>[]> {
    const res = await fetch("/api/erp/settlement/audit?limit=200");
    if (!res.ok) return history;
    const data = await res.json();
    return data.data || data || [];
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">{th("Settlement Audit Trail")}</h1>
          <p className="text-xs text-slate-500">Immutable chronological log of all settlement links, adjustments, and review actions</p>
        </div>
        <div className="flex items-center gap-2">
        <JournalPrintButton
          title={th("Settlement Audit Trail")}
          columns={[
            { key: (r) => (r as any).created_at ? new Date((r as any).created_at).toLocaleString() : "", label: th("Timestamp") },
            { key: (r) => (r as any).actor_name || "System User", label: th("Actor") },
            { key: "action", label: th("Action") },
            { key: (r) => (r as any).source_reference_no || (r as any).party_name || "Link Match", label: th("Ref / Entity") },
            { key: (r) => (r as any).amount_involved ? `${(r as any).currency ? (r as any).currency + " " : ""}${Number((r as any).amount_involved).toLocaleString()}` : "", label: th("Amount"), align: "right" },
            { key: (r) => (r as any).previous_status ? `${(r as any).previous_status} → ${(r as any).new_status}` : (r as any).new_status || "", label: th("Status Change") },
            { key: "reason", label: th("Reason / Notes") },
          ]}
          rows={history}
          fetchFullData={fetchAllAudit}
          orientation="landscape"
        />
        <button
          onClick={loadData}
          className="inline-flex items-center gap-2 p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold"
        >
          <RefreshCw className="h-4 w-4" /> {th("Refresh Log")}
        </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 font-semibold uppercase text-[11px]">
              <tr>
                <Th className="py-3 px-4">{th("Timestamp")}</Th>
                <Th className="py-3 px-4">{th("Actor")}</Th>
                <Th className="py-3 px-4">{th("Action")}</Th>
                <Th className="py-3 px-4">{th("Ref / Entity")}</Th>
                <Th className="py-3 px-4 text-right">{th("Amount")}</Th>
                <Th className="py-3 px-4">{th("Status Change")}</Th>
                <Th className="py-3 px-4">{th("Reason / Notes")}</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">{th("Loading audit trail...")}</td>
                </tr>
              ) : history.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">{th("No audit log entries recorded yet.")}</td>
                </tr>
              ) : (
                history.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono text-[11px]">{new Date(row.created_at).toLocaleString()}</td>
                    <td className="py-3 px-4 font-medium">{row.actor_name || "System User"}</td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-bold uppercase text-[11px] whitespace-nowrap">
                        {row.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium">{row.source_reference_no || row.party_name || "Link Match"}</td>
                    <td className="py-3 px-4 text-right font-medium">
                      <CurrencyText text={row.currency ? `${row.currency} ` : ""} />{row.amount_involved ? Number(row.amount_involved).toLocaleString() : "—"}
                    </td>
                    <td className="py-3 px-4 text-[11px]">
                      {row.previous_status ? `${row.previous_status} → ${row.new_status}` : row.new_status || "—"}
                    </td>
                    <td className="py-3 px-4 text-slate-500 max-w-[200px] truncate">{row.reason || "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
