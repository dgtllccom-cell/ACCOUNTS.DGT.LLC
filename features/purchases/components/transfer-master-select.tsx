"use client";

/**
 * P/S Journal → Transfer form drop-downs with "+ New" at the bottom (owner 23-Dec-2026).
 * The form's built-in choices stay first; names added with "+ New" (or in Settings → Option Masters) are saved once in the
 * shared master and listed under them on every screen. A chosen added name has the value `custom:<name>`.
 */
import { useState } from "react";
import { addOptionMaster, useOptionMasters, type OptionKind } from "@/lib/master-data/option-masters-client";

export type MasterSelectOption = { value: string; label: string; disabled?: boolean };
export type MasterSelectGroup = { label?: string; options: MasterSelectOption[] };

export const CUSTOM_PREFIX = "custom:";
export const isCustomValue = (v: string) => v.startsWith(CUSTOM_PREFIX);
export const customName = (v: string) => (isCustomValue(v) ? v.slice(CUSTOM_PREFIX.length) : "");
const NEW_VALUE = "__new__";

export function TransferMasterSelect({
  id, kind, value, onChange, groups, placeholder, className, testId, T, addedGroupLabel,
}: {
  id?: string;
  kind: OptionKind;
  value: string;
  onChange: (value: string) => void;
  groups: MasterSelectGroup[];
  placeholder?: string;
  className: string;
  testId?: string;
  T: (k: string, fb: string) => string;
  /** label of the optgroup holding the added names */
  addedGroupLabel?: string;
}) {
  const { options, reload } = useOptionMasters(kind);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const builtIn = new Set(groups.flatMap((g) => g.options.map((o) => o.label.trim().toLowerCase())));
  const added = options.filter((o) => o.name && !builtIn.has(o.name.trim().toLowerCase()));
  // a saved value that is no longer in the master (switched off) still shows
  const extraCurrent = isCustomValue(value) && !added.some((o) => o.name === customName(value)) ? customName(value) : "";

  const save = async () => {
    const name = draft.trim().replace(/\s+/g, " ");
    if (!name) return;
    setSaving(true); setFailed(false);
    try {
      const saved = await addOptionMaster(kind, name);
      if (!saved) setFailed(true);
      reload();
      onChange(CUSTOM_PREFIX + (saved?.name ?? name));
      setAdding(false); setDraft("");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-w-0">
      <select
        id={id}
        value={adding ? NEW_VALUE : value}
        onChange={(e) => {
          if (e.target.value === NEW_VALUE) { setAdding(true); setDraft(""); return; }
          setAdding(false); onChange(e.target.value);
        }}
        className={className}
        data-testid={testId}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {groups.map((g, gi) => g.label
          ? <optgroup key={gi} label={g.label}>{g.options.map((o) => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}</optgroup>
          : g.options.map((o) => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>))}
        {(added.length > 0 || extraCurrent) && (
          <optgroup label={addedGroupLabel ?? T("tms_added", "Added names")}>
            {added.map((o) => <option key={o.code} value={CUSTOM_PREFIX + o.name}>{o.name}</option>)}
            {extraCurrent && <option value={value}>{extraCurrent}</option>}
          </optgroup>
        )}
        <option value={NEW_VALUE}>{T("tms_new", "+ New")}</option>
      </select>
      {adding && (
        <div className="mt-1.5 flex gap-1.5" data-testid={testId ? `${testId}-new` : undefined}>
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void save(); } if (e.key === "Escape") setAdding(false); }}
            placeholder={T("tms_new_name", "Write the new name")}
            aria-label={T("tms_new_name", "Write the new name")}
            dir="auto"
            className="h-9 min-w-0 flex-1 rounded-lg border border-indigo-300 bg-white px-2.5 text-[13px] outline-none focus:border-indigo-600 dark:border-indigo-800 dark:bg-slate-950"
          />
          <button type="button" disabled={saving || !draft.trim()} onClick={() => void save()}
            className="h-9 rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white disabled:opacity-50">{T("tms_add", "Add")}</button>
          <button type="button" onClick={() => setAdding(false)}
            className="h-9 rounded-lg border border-slate-300 px-3 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300">{T("cancel", "Cancel")}</button>
        </div>
      )}
      {adding && <p className="mt-1 text-[11px] text-slate-500">{T("tms_saved_hint", "Saved in Settings → Option Masters and offered everywhere.")}</p>}
      {failed && <p role="status" className="mt-1 text-[11px] font-semibold text-amber-700">{T("tms_not_saved", "Used here, but not saved in the master yet.")}</p>}
    </div>
  );
}
