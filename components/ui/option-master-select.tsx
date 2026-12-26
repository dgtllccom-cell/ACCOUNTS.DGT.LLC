"use client";

import { useMemo, useState } from "react";
import { SearchSelect } from "@/components/ui/search-select";
import { addOptionMaster, useOptionMasters, type OptionKind } from "@/lib/master-data/option-masters-client";
import { t } from "@/lib/i18n/ui";

/**
 * A drop-down over one Settings → Option Masters list (quantity names, divide types, quality texts …).
 * Type a name that is not in the list and press "+ New": it is saved once in the master and offered on every screen.
 * The value stored on the form is the option's code (for quality texts: the text itself). Extra values (an old bill's
 * own value, or a screen's built-in choices) are kept in the list so nothing already saved disappears.
 */
export function OptionMasterSelect({ kind, value, onChange, label, lang, extra = [], placeholder, testId }: {
  kind: OptionKind;
  value: string;
  onChange: (value: string, option?: { kgPerUnit: number | null }) => void;
  label: string;
  lang: string;
  extra?: Array<{ value: string; label: string }>;
  placeholder?: string;
  testId?: string;
}) {
  const { options, reload } = useOptionMasters(kind);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const create = async (q: string) => {
    const name = q.trim();
    if (!name) return;
    setSaving(true);
    try {
      const saved = await addOptionMaster(kind, name);
      reload();
      onChange(saved?.code ?? name, saved ?? undefined);
      setAdding(false);
      setDraft("");
    } finally {
      setSaving(false);
    }
  };
  const list = useMemo(() => {
    const out: Array<{ value: string; label: string }> = [];
    const seen = new Set<string>();
    const push = (v: string, l: string) => {
      const k = v.trim().toLowerCase();
      if (!v.trim() || seen.has(k)) return;
      seen.add(k);
      out.push({ value: v, label: l });
    };
    for (const o of options) push(o.code, o.name && o.name !== o.code ? `${o.name} (${o.code})` : o.code);
    for (const e of extra) push(e.value, e.label);
    if (value) push(value, value);
    return out;
  }, [options, extra, value]);

  return (
    <div data-testid={testId} className="min-w-0">
      <SearchSelect
        label={label}
        // "Bags" on the form and "BAGS" in the master are the same choice
        value={list.find((o) => o.value === value)?.value ?? list.find((o) => o.value.trim().toLowerCase() === (value || "").trim().toLowerCase())?.value ?? value}
        options={list}
        placeholder={placeholder ?? t(lang as never, "om.pick", "Select…")}
        createButtonPlacement="inside"
        createLabel={t(lang as never, "om.new", "+ New")}
        onValueChange={(v) => onChange(v, options.find((o) => o.code === v) ?? undefined)}
        onCreateWithSearch={create}
        onCreateNew={() => setAdding(true)}
      />
      {adding && (
        <div className="mt-1.5 flex gap-1.5">
          <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void create(draft); } if (e.key === "Escape") setAdding(false); }}
            placeholder={t(lang as never, "om.new_name", "Write the new name")} data-testid={testId ? `${testId}-new` : undefined}
            className="h-9 min-w-0 flex-1 rounded-lg border border-blue-300 bg-white px-2.5 text-[13px] outline-none focus:border-blue-600 dark:border-blue-800 dark:bg-slate-950" />
          <button type="button" disabled={saving || !draft.trim()} onClick={() => void create(draft)} className="h-9 rounded-lg bg-blue-700 px-3 text-xs font-bold text-white disabled:opacity-50">{t(lang as never, "om.save_new", "Save")}</button>
          <button type="button" onClick={() => setAdding(false)} className="h-9 rounded-lg border border-slate-300 px-3 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300">{t(lang as never, "om.cancel", "Cancel")}</button>
        </div>
      )}
    </div>
  );
}
