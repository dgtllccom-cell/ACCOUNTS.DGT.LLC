"use client";
import { ErpDatePicker } from "@/components/ui/erp-date-picker";
import { useState } from "react";
import { type ReportFilterRule, type ReportFieldDefinition } from "./types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, X, Filter } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";

type FilterManagerProps = {
  fields: ReportFieldDefinition[];
  filters: ReportFilterRule[];
  onChange: (filters: ReportFilterRule[]) => void;
};

export function FilterManager({ fields, filters, onChange }: FilterManagerProps) {
  const lang = useActiveLanguage();
  const addFilter = () => {
    if (fields.length === 0) return;
    const newFilter: ReportFilterRule = {
      id: Math.random().toString(36).substr(2, 9),
      fieldId: fields[0].id,
      operator: "contains",
      value: "",
    };
    onChange([...filters, newFilter]);
  };

  const removeFilter = (id: string) => {
    onChange(filters.filter((f) => f.id !== id));
  };

  const updateFilter = (id: string, updates: Partial<ReportFilterRule>) => {
    onChange(filters.map((f) => (f.id === id ? { ...f, ...updates } : f)));
  };

  const clearFilters = () => {
    onChange([]);
  };

  return (
    <div className="space-y-4 p-2">
      <div className="flex items-center justify-between border-b pb-2">
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
          <Filter className="h-4 w-4" />
          {t(lang, "report.builder_active_filters", "Active Filters")} ({filters.length})
        </h3>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={clearFilters} disabled={filters.length === 0} className="text-xs h-7 text-red-500 hover:text-red-600 hover:bg-red-50">
            {t(lang, "report.builder_clear_all", "Clear All")}
          </Button>
          <Button variant="outline" size="sm" onClick={addFilter} className="text-xs h-7">
            <Plus className="h-3 w-3 mr-1" /> {t(lang, "report.builder_add_filter", "Add Filter")}
          </Button>
        </div>
      </div>

      {filters.length === 0 ? (
        <div className="text-center py-6 text-sm text-slate-500 italic border rounded bg-slate-50 dark:bg-slate-900 border-dashed">
          {t(lang, "report.builder_no_filters_applied", 'No filters applied. Click "Add Filter" to refine results.')}
        </div>
      ) : (
        <div className="space-y-3">
          {filters.map((filter) => {
            const fieldDef = fields.find((f) => f.id === filter.fieldId);
            return (
              <div key={filter.id} className="flex flex-col sm:flex-row gap-2 items-start sm:items-center bg-slate-50 dark:bg-slate-900 p-2 rounded border">
                <select
                  value={filter.fieldId}
                  onChange={(e) => updateFilter(filter.id, { fieldId: e.target.value, value: "" })}
                  className="w-full sm:w-[160px] h-8 text-xs bg-white dark:bg-slate-950 border rounded px-2"
                >
                  <option value="" disabled>{t(lang, "report.builder_select_field", "Select field")}</option>
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {translateHeader(lang, f.label)}
                    </option>
                  ))}
                </select>

                <select
                  value={filter.operator}
                  onChange={(e) => updateFilter(filter.id, { operator: e.target.value as any })}
                  className="w-full sm:w-[130px] h-8 text-xs bg-white dark:bg-slate-950 border rounded px-2"
                >
                  <option value="" disabled>{t(lang, "report.builder_operator", "Operator")}</option>
                  <option value="contains">{t(lang, "report.builder_op_contains", "Contains")}</option>
                  <option value="equals">{t(lang, "report.builder_op_equals", "Equals (=)")}</option>
                  <option value="not_equals">{t(lang, "report.builder_op_not_equals", "Not Equals (!=)")}</option>
                  {fieldDef?.type === "number" || fieldDef?.type === "date" || fieldDef?.type === "currency" ? (
                    <>
                      <option value="greater_than">{t(lang, "report.builder_op_greater_than", "Greater Than (>)")}</option>
                      <option value="less_than">{t(lang, "report.builder_op_less_than", "Less Than (<)")}</option>
                    </>
                  ) : null}
                </select>

                <div className="flex-1 w-full flex items-center gap-2">
                  {fieldDef?.options ? (
                    <select
                      value={filter.value as string}
                      onChange={(e) => updateFilter(filter.id, { value: e.target.value })}
                      className="h-8 text-xs bg-white dark:bg-slate-950 w-full border rounded px-2"
                    >
                      <option value="" disabled>{t(lang, "report.builder_select_value", "Select value")}</option>
                      {fieldDef.options.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {translateHeader(lang, opt.label)}
                        </option>
                      ))}
                    </select>
                  ) : fieldDef?.type === "date" ? (
                    <ErpDatePicker
                      mode="single"
                      lang={lang}
                      className="w-full"
                      value={{ from: (filter.value as string) || null }}
                      onApply={(v) => updateFilter(filter.id, { value: v.from ?? "" })}
                    />
                  ) : (
                    <Input
                      type={fieldDef?.type === "number" || fieldDef?.type === "currency" ? "number" : "text"}
                      value={filter.value as string}
                      onChange={(e) => updateFilter(filter.id, { value: e.target.value })}
                      placeholder={t(lang, "report.builder_enter_value", "Enter value...")}
                      className="h-8 text-xs bg-white dark:bg-slate-950"
                    />
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => removeFilter(filter.id)}
                    className="h-8 w-8 text-slate-400 hover:text-red-500 shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
