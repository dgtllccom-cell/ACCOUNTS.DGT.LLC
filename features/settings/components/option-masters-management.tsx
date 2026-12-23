"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Loader2 } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { getLanguageDirection } from "@/lib/i18n/languages";
import type { OptionKind, OptionMaster } from "@/lib/master-data/option-masters-client";

type TabKey = "all" | OptionKind;

const TABS: { kind: TabKey; key: string; fallback: string }[] = [
  { kind: "all", key: "common.all", fallback: "All" },
  { kind: "price_type", key: "om.tab_price", fallback: "Price Type (Rate Basis)" },
  { kind: "divide_type", key: "om.tab_divide", fallback: "Divide Type" },
  { kind: "payment_condition", key: "om.tab_payment_condition", fallback: "Payment Condition" },
  { kind: "payment_method", key: "om.tab_payment_method", fallback: "Payment Method" },
  { kind: "send_receive_term", key: "om.tab_send_receive_term", fallback: "Send / Receive Term" },
  { kind: "ship_type", key: "om.tab_ship_type", fallback: "Ship Type" },
  { kind: "truck_name", key: "om.tab_truck_name", fallback: "Truck Name" },
  { kind: "print_currency", key: "om.tab_print_currency", fallback: "Print Currency" },
  { kind: "quantity_name", key: "om.tab_quantity", fallback: "Quantity Names" },
  { kind: "quality_detail", key: "om.tab_quality", fallback: "Quality / Extra Details" },
  { kind: "sales_payment_type", key: "om.tab_pay_type", fallback: "Payment Types" },
  { kind: "sales_payment_method", key: "om.tab_pay_method", fallback: "Payment Methods" },
  { kind: "sales_payment_condition", key: "om.tab_pay_condition", fallback: "Payment Conditions" },
  { kind: "container_type", key: "om.tab_container_type", fallback: "Container Types" },
  { kind: "container_size", key: "om.tab_container_size", fallback: "Container Sizes" },
  { kind: "sales_unit", key: "om.tab_sales_unit", fallback: "Units with Weight" },
];

export function OptionMastersManagementView({ lang }: { lang: SupportedLanguage }) {
  const dir = getLanguageDirection(lang);
  const [kind, setKind] = useState<TabKey>("all");
  const [addKind, setAddKind] = useState<OptionKind>("price_type");
  const [rows, setRows] = useState<OptionMaster[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [kg, setKg] = useState("");
  const [saving, setSaving] = useState(false);

  const effectiveAddKind: OptionKind = kind === "all" ? addKind : kind;
  const labelForKind = (k: OptionKind) => {
    const found = TABS.find((x) => x.kind === k);
    return found ? t(lang, found.key as any, found.fallback) : k;
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const url = kind === "all"
        ? "/api/erp/master-data/option-masters?all=1"
        : `/api/erp/master-data/option-masters?kind=${kind}&all=1`;
      const res = await fetch(url, { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error?.message || j?.error || "Failed to load");
      setRows(j?.data?.options ?? j?.options ?? []);
    } catch (e: any) {
      setError(String(e?.message || e));
    } finally {
      setLoading(false);
    }
  }, [kind]);
  useEffect(() => { void load(); }, [load]);

  async function add() {
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/erp/master-data/option-masters", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: effectiveAddKind, name: name.trim(), kgPerUnit: effectiveAddKind === "divide_type" ? Number(kg) || null : null }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error?.message || j?.error || "Failed to save");
      setName(""); setKg("");
      await load();
    } catch (e: any) {
      setError(String(e?.message || e));
    } finally {
      setSaving(false);
    }
  }

  async function patch(id: string, body: Record<string, unknown>) {
    setError(null);
    const res = await fetch(`/api/erp/master-data/option-masters/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) { const j = await res.json().catch(() => ({})); setError(j?.error?.message || j?.error || "Failed to save"); }
    await load();
  }

  async function remove(id: string) {
    if (!confirm(`${t(lang, "om.delete", "Delete")}?`)) return;
    setError(null);
    const res = await fetch(`/api/erp/master-data/option-masters/${id}`, { method: "DELETE" });
    if (!res.ok) { const j = await res.json().catch(() => ({})); setError(j?.error?.message || j?.error || "Failed to delete"); }
    await load();
  }

  return (
    <div dir={dir} className="space-y-4" data-testid="option-masters">
      <div>
        <h1 className="text-xl font-black text-slate-900 dark:text-white">{t(lang, "om.title", "Option Masters")}</h1>
        <p className="mt-1 text-xs text-slate-500">{t(lang, "om.hint", "Write a name once here, or on any booking form. It is saved for the whole ERP and offered on every screen.")}</p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {TABS.map((tab) => (
          <button key={tab.kind} type="button" onClick={() => setKind(tab.kind)} data-testid={`om-tab-${tab.kind}`}
            className={`rounded-xl px-4 py-2 text-sm font-bold ${kind === tab.kind ? "bg-blue-700 text-white" : "border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"}`}>
            {t(lang, tab.key as any, tab.fallback)}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        {kind === "all" && (
          <label className="block min-w-[200px]">
            <span className="text-[11px] font-black uppercase tracking-wide text-slate-400">{t(lang, "common.category" as any, "Category")}</span>
            <select
              value={addKind}
              onChange={(e) => setAddKind(e.target.value as OptionKind)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-950"
            >
              {TABS.filter((x) => x.kind !== "all").map((tab) => (
                <option key={tab.kind} value={tab.kind}>{t(lang, tab.key as any, tab.fallback)}</option>
              ))}
            </select>
          </label>
        )}
        <label className="block min-w-[180px] flex-1">
          <span className="text-[11px] font-black uppercase tracking-wide text-slate-400">{t(lang, "om.name", "Name")}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} data-testid="om-new-name" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-950" />
        </label>
        {effectiveAddKind === "divide_type" && (
          <label className="block w-36">
            <span className="text-[11px] font-black uppercase tracking-wide text-slate-400">{t(lang, "om.kg_per_unit", "Kg per unit")}</span>
            <input type="number" step="any" value={kg} onChange={(e) => setKg(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-950" />
          </label>
        )}
        <button type="button" onClick={add} disabled={saving || !name.trim()} data-testid="om-add"
          className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} {t(lang, "om.add", "Add")}
        </button>
      </div>

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700">{error}</div> : null}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-start text-sm">
          <thead className="bg-slate-50 text-[11px] font-black uppercase tracking-wide text-slate-500 dark:bg-slate-950/60">
            <tr>
              {kind === "all" && <th className="px-4 py-3 text-start">{t(lang, "common.category" as any, "Category")}</th>}
              <th className="px-4 py-3 text-start">{t(lang, "om.code", "Saved value")}</th>
              <th className="px-4 py-3 text-start">{t(lang, "om.name", "Name")}</th>
              {kind === "divide_type" && <th className="px-4 py-3 text-start">{t(lang, "om.kg_per_unit", "Kg per unit")}</th>}
              <th className="px-4 py-3 text-start">{t(lang, "om.active", "Active")}</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-400"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-400">{t(lang, "om.empty", "Nothing here yet.")}</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 dark:border-slate-800">
                {kind === "all" && (
                  <td className="px-4 py-2.5">
                    <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {labelForKind(r.kind)}
                    </span>
                  </td>
                )}
                <td className="px-4 py-2.5 font-mono text-xs font-bold">{r.code}</td>
                <td className="px-4 py-2.5">
                  <input defaultValue={r.name} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== r.name) void patch(r.id!, { name: v }); }}
                    className="w-full min-w-[140px] rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm hover:border-slate-200 focus:border-blue-500 focus:outline-none" />
                </td>
                {kind === "divide_type" && (
                  <td className="px-4 py-2.5">
                    <input type="number" step="any" defaultValue={r.kgPerUnit ?? ""} onBlur={(e) => { const v = Number(e.target.value); if ((v || null) !== r.kgPerUnit) void patch(r.id!, { kgPerUnit: v || null }); }}
                      className="w-24 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm hover:border-slate-200 focus:border-blue-500 focus:outline-none" />
                  </td>
                )}
                <td className="px-4 py-2.5">
                  <input type="checkbox" checked={r.isActive !== false} onChange={(e) => void patch(r.id!, { isActive: e.target.checked })} className="h-4 w-4 rounded" />
                </td>
                <td className="px-4 py-2.5 text-end">
                  {!r.isSystem && (
                    <button type="button" onClick={() => remove(r.id!)} className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600" title={t(lang, "om.delete", "Delete")}><Trash2 className="h-4 w-4" /></button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
