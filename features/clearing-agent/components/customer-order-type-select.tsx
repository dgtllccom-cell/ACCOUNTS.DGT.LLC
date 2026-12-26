"use client";

import { useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { TickRow } from "@/components/forms/ship-type-form";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { t } from "@/lib/i18n/ui";
import { addOptionMaster, useOptionMasters } from "@/lib/master-data/option-masters-client";
import { OPERATION_FLOWS, operationFlow, scenarioLabel } from "@/lib/clearing/customer-order-flows";

const OPERATIONS: Array<[string, string, string]> = [
  ["import", "opt_import", "Import"], ["export", "opt_export", "Export"], ["transit", "opt_transit", "Transit"],
  ["in_transit", "opt_in_transit", "In-Transit"], ["re_export", "opt_re_export", "Re-Export"], ["domestic", "opt_domestic", "Domestic"]
];

/** First question of the order: one drop-down with every kind of work, under Import, Export, Transit and so on. The form below follows the ticked one. */
export function CustomerOrderTypeSelect({ lang, operation, value, onChange, className }: {
  lang: string; operation: string; value: string; onChange: (operation: string, scenario: string) => void; className: string;
}) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  // one list per operation in Settings → Option Masters
  const own = {
    import: useOptionMasters(OPERATION_FLOWS.import.optionKind), export: useOptionMasters(OPERATION_FLOWS.export.optionKind),
    transit: useOptionMasters(OPERATION_FLOWS.transit.optionKind), in_transit: useOptionMasters(OPERATION_FLOWS.in_transit.optionKind),
    re_export: useOptionMasters(OPERATION_FLOWS.re_export.optionKind), domestic: useOptionMasters(OPERATION_FLOWS.domestic.optionKind)
  } as Record<string, ReturnType<typeof useOptionMasters>>;
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [under, setUnder] = useState("import");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const show = (next: boolean) => { setOpen(next); setAdding(false); setDraft(""); setError(""); setUnder(operation || "import"); };
  const pick = (op: string, name: string) => { onChange(op, name); show(false); };
  const namesOf = (op: string) => [...new Set([...operationFlow(op).scenarios.map((s) => s.value), ...own[op].options.map((o) => o.code), ...(op === operation && value ? [value] : [])])];
  const save = async () => {
    const name = draft.trim();
    if (!name || saving) return;
    const known = namesOf(under).find((n) => n.toLowerCase() === name.toLowerCase());
    if (known) { pick(under, known); return; }
    setSaving(true); setError("");
    try {
      const saved = await addOptionMaster(operationFlow(under).optionKind, name);
      own[under].reload();
      pick(under, saved?.code ?? name);
    } catch (problem) {
      setError((problem instanceof Error && problem.message) || tt("scenario_not_saved", "The name was not saved. Try again."));
    } finally {
      setSaving(false);
    }
  };
  const field = "h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900";
  return (
    <Popover open={open} onOpenChange={show}>
      <PopoverTrigger asChild>
        <button type="button" data-testid="order-type" aria-haspopup="listbox" className={`${className} flex items-center justify-between gap-2 text-start`}>
          <span className={`min-w-0 flex-1 truncate ${value ? "" : "font-medium text-slate-500"}`}>{value ? scenarioLabel(lang, value) : tt("choose_order_type", "Choose order type")}</span><ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] min-w-72 p-1.5">
        {adding ? (
          <div className="space-y-2 p-2">
            <select aria-label={tt("operation_type_star", "Operation Type")} value={under} onChange={(e) => setUnder(e.target.value)} className={field}>
              {OPERATIONS.map(([op, key, name]) => <option key={op} value={op}>{tt(key, name)}</option>)}
            </select>
            <input autoFocus value={draft} data-testid="order-type-name" onChange={(e) => setDraft(e.target.value)} placeholder={t(lang as never, "om.new_name", "Write the new name")}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void save(); } }} className={field} />
            {error && <p role="alert" className="text-xs font-semibold text-red-700 dark:text-red-300">{error}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={() => setAdding(false)} className="h-10 flex-1 rounded-lg border border-slate-300 text-xs font-bold dark:border-slate-700">{t(lang as never, "om.cancel", "Cancel")}</button>
              <button type="button" disabled={saving || !draft.trim()} onClick={() => void save()} className="h-10 flex-1 rounded-lg bg-blue-700 text-xs font-bold text-white disabled:opacity-50">{t(lang as never, "om.save_new", "Save")}</button>
            </div>
          </div>
        ) : (
          <>
            <div role="listbox" aria-label={tt("order_type", "Order Type")} className="max-h-80 overflow-y-auto">
              {OPERATIONS.map(([op, key, name]) => (
                <div key={op} role="group" aria-label={tt(key, name)}>
                  <p className="m-0 px-2.5 pb-0.5 pt-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">{tt(key, name)}</p>
                  {namesOf(op).map((n) => <TickRow key={n} on={op === operation && n === value} onClick={() => pick(op, n)}>{scenarioLabel(lang, n)}</TickRow>)}
                </div>
              ))}
            </div>
            <button type="button" data-testid="order-type-add" onClick={() => setAdding(true)} className="mt-1 flex min-h-10 w-full items-center gap-2 border-t border-slate-200 px-2.5 pt-1 text-[13px] font-bold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-300 dark:hover:bg-slate-800">
              <Plus className="h-4 w-4" aria-hidden="true" />{tt("new_order_type", "New order type")}
            </button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
