"use client";

/**
 * Owner brief p.10 — "Where this company is used": 3 counters, form filter chips and a read-only list
 * (date · used in · for whom · done by user · branch). No amounts, no posting, nothing editable.
 */
import React, { useEffect, useMemo, useState } from "react";
import { Link2, X } from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import type { CompanyUse, UsageForm } from "@/lib/services/company-dashboard-service";
import { cn } from "@/lib/utils";

const FORM_EN: Record<UsageForm, string> = { purchase: "Purchase", local_purchase: "Local Purchase", accounts: "Accounts", bank: "Bank", journal: "Roznamcha / Journal", warehouse: "Warehouse" };
const PARTY_EN: Record<string, string> = { supplier: "Supplier", account: "Account", bank_account: "Bank Account", transfer: "Transfer", warehouse: "Warehouse", customer: "Customer" };

export function CompanyWhereUsedPopup({ companyId, companyName, lang, onClose }: { companyId: string; companyName: string; lang?: string; onClose: () => void }) {
  const s = useErpScreen("csd", lang);
  const [uses, setUses] = useState<CompanyUse[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState<UsageForm | null>(null);

  useEffect(() => {
    let live = true;
    apiGet<{ uses: CompanyUse[] }>(`/api/erp/companies/${companyId}/usage`).then((d) => live && setUses(d.uses ?? [])).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [companyId]);

  const counts = useMemo(() => {
    const m = new Map<UsageForm, number>();
    for (const u of uses ?? []) m.set(u.form, (m.get(u.form) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [uses]);
  const branches = useMemo(() => new Set((uses ?? []).map((u) => u.branch).filter(Boolean)).size, [uses]);
  const rows = (uses ?? []).filter((u) => !form || u.form === form);
  const formLabel = (f: UsageForm) => s.t(`form_${f}`, FORM_EN[f]);
  const stat = (n: number, label: string) => (
    <div className="rounded-xl border border-slate-200 p-3 text-center dark:border-slate-700">
      <div className="text-2xl font-black text-slate-900 dark:text-white">{n}</div>
      <div className="text-[11px] text-slate-500">{label}</div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[9999] flex items-start justify-center overflow-y-auto bg-slate-950/60 p-2 sm:p-6" role="dialog" aria-modal="true" data-testid="company-where-used">
      <div dir={s.dir} className="w-full max-w-4xl rounded-2xl bg-white p-4 shadow-2xl dark:bg-slate-900">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white"><Link2 className="h-4 w-4" /></span>
            <div><div className="font-black text-slate-900 dark:text-white">{companyName}</div><div className="text-xs text-slate-500">{s.t("wu_subtitle", "Where this company is used")}</div></div>
          </div>
          <button type="button" onClick={onClose} aria-label={s.t("wu_close", "Close")} className="rounded-lg border border-slate-300 p-1.5 hover:bg-slate-50 dark:border-slate-700"><X className="h-4 w-4" /></button>
        </div>
        {failed ? (
          <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{s.t("wu_failed", "Usage could not be loaded.")}</p>
        ) : uses === null ? (
          <p className="p-6 text-center text-sm text-slate-400">{s.t("wu_loading", "Loading…")}</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">{stat(uses.length, s.t("wu_times", "Times used"))}{stat(counts.length, s.t("wu_forms", "Forms"))}{stat(branches, s.t("wu_branches", "Branches"))}</div>
            <div className="my-3 flex flex-wrap gap-1.5">
              {counts.map(([f, n]) => (
                <button key={f} type="button" data-testid={`wu-chip-${f}`} onClick={() => setForm(form === f ? null : f)} className={cn("rounded-full border px-2.5 py-1 text-xs", form === f ? "border-blue-600 bg-blue-600 text-white" : "border-blue-100 bg-blue-50 text-slate-700 dark:border-blue-900 dark:bg-blue-950 dark:text-slate-200")}>
                  {formLabel(f)} <b className={form === f ? "" : "text-blue-700 dark:text-blue-300"}>{n}</b>
                </button>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800">
                  <tr>{[s.t("wu_date", "Date"), s.t("wu_form", "Used in (form)"), s.t("wu_for_whom", "For whom"), s.t("wu_user", "Done by user"), s.t("wu_branch", "Branch")].map((h) => <th key={h} className="px-3 py-2 text-start">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-400">{s.t("wu_none", "This company is not used in any form yet.")}</td></tr>
                  ) : rows.map((u, i) => (
                    <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="px-3 py-2 whitespace-nowrap">{u.date ?? "—"}</td>
                      <td className="px-3 py-2 font-bold">{formLabel(u.form)}</td>
                      <td className="px-3 py-2"><span className="rounded bg-blue-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-blue-700 dark:bg-blue-950 dark:text-blue-300">{s.t(`party_${u.partyType}`, PARTY_EN[u.partyType] ?? u.partyType)}</span><div>{u.partyName ?? "—"}</div></td>
                      <td className="px-3 py-2"><div className="font-semibold text-blue-700 dark:text-blue-300">{u.userName ?? "—"}</div><div className="text-[10px] text-slate-500">{u.userRole ? u.userRole.replace(/_/g, " ") : ""}</div></td>
                      <td className="px-3 py-2">{u.branch ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
