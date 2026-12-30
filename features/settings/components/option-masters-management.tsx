"use client";
import { DemoTopBar } from "@/components/design/demo-kit";
import { SlidersHorizontal } from "lucide-react";

import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Loader2 } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { getLanguageDirection } from "@/lib/i18n/languages";
import type { OptionKind, OptionMaster } from "@/lib/master-data/option-masters-client";

const TABS: { kind: OptionKind; key: "om.tab_quantity" | "om.tab_divide" | "om.tab_price" | "om.tab_quality" | "om.tab_booking_company_type" | "om.tab_booking_company" | "om.tab_vessel_name" | "om.tab_transport_company" | "om.tab_airline" | "om.tab_rail_operator" | "om.tab_truck_type"
  | "om.tab_pay_type" | "om.tab_pay_method" | "om.tab_pay_condition" | "om.tab_container_type" | "om.tab_container_size" | "om.tab_sales_unit"
  | "om.tab_transfer_destination" | "om.tab_expense_bill_type" | "om.tab_next_action"
  | "om.tab_booking_pay_condition" | "om.tab_booking_pay_method" | "om.tab_send_receive_term" | "om.tab_container_name" | "om.tab_truck_name" | `om.tab_order_type_${string}`; fallback: string }[] = [
  { kind: "quantity_name", key: "om.tab_quantity", fallback: "Quantity Names" },
  { kind: "divide_type", key: "om.tab_divide", fallback: "Divide Types" },
  { kind: "price_type", key: "om.tab_price", fallback: "Price Types" },
  { kind: "quality_detail", key: "om.tab_quality", fallback: "Quality / Extra Details" },
  // Shared by Purchase Booking and Sales Booking
  { kind: "payment_condition", key: "om.tab_booking_pay_condition", fallback: "Payment Conditions (Purchase & Sales)" },
  { kind: "payment_method", key: "om.tab_booking_pay_method", fallback: "Payment Methods (Purchase & Sales)" },
  { kind: "send_receive_term", key: "om.tab_send_receive_term", fallback: "Send / Receive Terms" },
  { kind: "container_name", key: "om.tab_container_name", fallback: "Container Names" },
  { kind: "truck_name", key: "om.tab_truck_name", fallback: "Truck Names" },
  { kind: "sales_payment_type", key: "om.tab_pay_type", fallback: "Payment Types" },
  { kind: "container_type", key: "om.tab_container_type", fallback: "Container Types" },
  { kind: "container_size", key: "om.tab_container_size", fallback: "Container Sizes" },
  { kind: "sales_unit", key: "om.tab_sales_unit", fallback: "Units with Weight" },
  // P/S Journal → Transfer form (owner 23-Dec-2026): "+ New" in each dropdown saves here
  { kind: "booking_company_type", key: "om.tab_booking_company_type", fallback: "Booking Company Types" },
  { kind: "booking_company", key: "om.tab_booking_company", fallback: "Booking Companies" },
  { kind: "vessel_name", key: "om.tab_vessel_name", fallback: "Vessels" },
  { kind: "transport_company", key: "om.tab_transport_company", fallback: "Transport Companies" },
  { kind: "airline", key: "om.tab_airline", fallback: "Airlines" },
  { kind: "rail_operator", key: "om.tab_rail_operator", fallback: "Rail Operators" },
  { kind: "truck_type", key: "om.tab_truck_type", fallback: "Truck Types" },
  { kind: "order_type_import", key: "om.tab_order_type_import", fallback: "Import Types" },
  { kind: "order_type_export", key: "om.tab_order_type_export", fallback: "Export Types" },
  { kind: "order_type_transit", key: "om.tab_order_type_transit", fallback: "Transit Types" },
  { kind: "order_type_in_transit", key: "om.tab_order_type_in_transit", fallback: "In-Transit Types" },
  { kind: "order_type_re_export", key: "om.tab_order_type_re_export", fallback: "Re-Export Types" },
  { kind: "order_type_domestic", key: "om.tab_order_type_domestic", fallback: "Domestic Types" },
  { kind: "transfer_destination", key: "om.tab_transfer_destination", fallback: "Transfer Destinations" },
  { kind: "expense_bill_type", key: "om.tab_expense_bill_type", fallback: "Expense Bill Types" },
  { kind: "next_action", key: "om.tab_next_action", fallback: "Next Actions" },
];
// Tabs added on 25-Dec-2026 (booking-form masters) are shown in pink so the owner can spot what is new.
const NEW_TABS: OptionKind[] = ["truck_name", "payment_condition", "payment_method", "send_receive_term", "container_name", "container_size", "price_type", "quality_detail"];
const TRANSFER_TABS: OptionKind[] = ["transfer_destination", "expense_bill_type", "next_action"];

export function OptionMastersManagementView({ lang }: { lang: SupportedLanguage }) {
  const dir = getLanguageDirection(lang);
  const [kind, setKind] = useState<OptionKind>("quantity_name");
  const [rows, setRows] = useState<OptionMaster[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [kg, setKg] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/erp/master-data/option-masters?kind=${kind}&all=1`, { cache: "no-store" });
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
        body: JSON.stringify({ kind, name: name.trim(), kgPerUnit: kind === "divide_type" ? Number(kg) || null : null }),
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
      <DemoTopBar
        icon={<SlidersHorizontal />}
        title={t(lang, "om.title", "Option Masters")}
        below={
          <>
            <p className="m-0 w-full text-xs font-medium text-indigo-100">{t(lang, "om.hint", "Write a name once here, or on any booking form. It is saved for the whole ERP and offered on every screen.")}</p>
            {TRANSFER_TABS.includes(kind) && (
              <p className="m-0 w-full text-xs font-semibold text-amber-200" data-testid="om-transfer-hint">
                {t(lang, "om.transfer_hint", "Used in the P/S Journal transfer form (and Expenses). The form's own choices stay; the names added here are listed under them.")}
              </p>
            )}
          </>
        }
      />
      <div className="flex flex-wrap gap-1.5">
        {TABS.map((tab) => (
          <button key={tab.kind} type="button" onClick={() => setKind(tab.kind)} data-testid={`om-tab-${tab.kind}`}
            className={`rounded-xl px-4 py-2 text-sm font-bold ${kind === tab.kind ? (NEW_TABS.includes(tab.kind) ? "bg-pink-600 text-white" : "bg-blue-700 text-white") : NEW_TABS.includes(tab.kind) ? "border border-pink-300 bg-pink-50 text-pink-700 dark:border-pink-700 dark:bg-pink-950 dark:text-pink-200" : "border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"}`}>
            {t(lang, tab.key, tab.fallback)}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <label className="block min-w-[180px] flex-1">
          <span className="text-[11px] font-black uppercase tracking-wide text-slate-400">{t(lang, "om.name", "Name")}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} data-testid="om-new-name" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-950" />
        </label>
        {kind === "divide_type" && (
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
