"use client";

/** Drop-downs of the Sales Booking form that end with "New": the name is kept in Settings → Option Masters and offered on every booking. */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Loader2, Plus } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TickRow } from "@/components/forms/ship-type-form";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { t } from "@/lib/i18n/ui";
import { addOptionMaster, useOptionMasters } from "@/lib/master-data/option-masters-client";
import { SBK_OPTION_KINDS, cleanSalesUnit, parseSalesUnit, salesUnitCode } from "@/lib/sales/booking-options";
import { cn } from "@/lib/utils";
import { SBK_OPTIONS, optionLabel, sbkInput } from "./sales-booking-shell";

const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
const small = "h-9 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-900 outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

/** The closed field + the list; `children(close)` is the "New" form shown in place of the list. */
function OptionList({ lang, id, testId, text, disabled, options, isOn, onPick, children }) {
  const s = useErpScreen("sbk", lang);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const show = (next) => { setOpen(next); setAdding(false); };
  return (
    <Popover open={open && !disabled} onOpenChange={show}>
      <PopoverTrigger asChild>
        <button id={id} type="button" data-testid={testId} disabled={disabled} aria-haspopup="listbox" className={cn(sbkInput, "flex items-center justify-between gap-2 text-start")}>
          <span className="min-w-0 flex-1 truncate"><bdi>{text || s.t("select", "Select")}</bdi></span><ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" dir={s.dir} className="w-[var(--radix-popover-trigger-width)] min-w-56 p-1.5">
        {adding ? children({ close: () => show(false), cancel: () => setAdding(false) }) : (
          <>
            <div role="listbox" className="max-h-72 overflow-y-auto">
              {options.map((o) => <TickRow key={o.value} on={isOn(o)} onClick={() => { onPick(o); show(false); }}><bdi>{o.label}</bdi></TickRow>)}
            </div>
            <button type="button" data-testid={testId ? `${testId}-new` : undefined} onClick={() => setAdding(true)}
              className="mt-1 flex min-h-10 w-full items-center gap-2 border-t border-slate-200 px-2.5 pt-1 text-[13px] font-bold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-300 dark:hover:bg-slate-800">
              <Plus className="h-4 w-4" aria-hidden="true" />{s.t("new", "New")}
            </button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

function NewForm({ lang, testId, busy, error, ready, onSave, onCancel, children }) {
  return (
    <form data-testid={testId ? `${testId}-form` : undefined} className="space-y-2 p-1.5"
      onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (ready && !busy) onSave(); }}>
      {children}
      {error && <p role="alert" className="text-xs font-semibold text-red-700 dark:text-red-300">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={!ready || busy} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-700 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50">
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}{t(lang, "om.save_new", "Save")}
        </button>
        <button type="button" onClick={onCancel} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">{t(lang, "om.cancel", "Cancel")}</button>
      </div>
    </form>
  );
}

function NewName({ lang, testId, kind, options, onPick, close, cancel }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    const text = name.replace(/\s+/g, " ").trim();
    const known = options.find((o) => same(o.value, text) || same(o.label, text));
    if (known) { onPick(known.value); close(); return; }
    setBusy(true); setError("");
    const saved = await addOptionMaster(kind, text);
    setBusy(false);
    if (!saved) { setError(t(lang, "sbk.option_not_saved")); return; }
    onPick(saved.code); close();
  };
  return (
    <NewForm lang={lang} testId={testId} busy={busy} error={error} ready={Boolean(name.trim())} onSave={() => void save()} onCancel={cancel}>
      <input autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder={t(lang, "om.new_name")} aria-label={t(lang, "om.new_name")} className={small} />
    </NewForm>
  );
}

/** list: pay | paymethod | cond | ctype | csize */
export function SbkOptionSelect({ lang, list, value, onChange, id, testId, disabled = false }) {
  const kind = SBK_OPTION_KINDS[list];
  const { options: master, reload } = useOptionMasters(kind);
  const options = useMemo(() => {
    const builtIn = SBK_OPTIONS[list] || [];
    // the Settings list decides what is offered; built-in values keep their translated label
    const rows = master.length
      ? master.map((o) => ({ value: o.code, label: builtIn.some(([v]) => same(v, o.code)) ? optionLabel(lang, list, o.code) : o.name || o.code }))
      : builtIn.map(([v]) => ({ value: v, label: optionLabel(lang, list, v) }));
    if (value && !rows.some((o) => same(o.value, value))) rows.push({ value, label: optionLabel(lang, list, value) });
    return rows;
  }, [master, list, lang, value]);
  const text = options.find((o) => same(o.value, value))?.label;
  return (
    <OptionList lang={lang} id={id} testId={testId || id} text={text} disabled={disabled} options={options} isOn={(o) => same(o.value, value)} onPick={(o) => onChange(o.value)}>
      {(ctl) => <NewName lang={lang} testId={testId || id} kind={kind} options={options} onPick={(v) => { reload(); onChange(v); }} {...ctl} />}
    </OptionList>
  );
}

function NewUnit({ lang, testId, onPick, close, cancel }) {
  const [draft, setDraft] = useState({ name: "", net: "", gross: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key) => (e) => { setError(""); setDraft((p) => ({ ...p, [key]: e.target.value })); };
  const save = async () => {
    const result = cleanSalesUnit(draft);
    if ("error" in result) { setError(t(lang, result.error === "gross" ? "sbk.unit_err_gross" : "sbk.unit_err_name")); return; }
    setBusy(true); setError("");
    const saved = await addOptionMaster("sales_unit", salesUnitCode(result.unit));
    setBusy(false);
    if (!saved) { setError(t(lang, "sbk.option_not_saved")); return; }
    onPick(result.unit); close();
  };
  return (
    <NewForm lang={lang} testId={testId} busy={busy} error={error} ready onSave={() => void save()} onCancel={cancel}>
      <input autoFocus maxLength={40} value={draft.name} onChange={set("name")} placeholder={t(lang, "om.new_name")} aria-label={t(lang, "om.new_name")} className={small} />
      <div className="grid grid-cols-2 gap-2">
        {[["net", "sbk.unit_net_kg", "50"], ["gross", "sbk.unit_gross_kg", "50.25"]].map(([key, label, example]) => (
          <label key={key} className="min-w-0 text-[11px] font-semibold text-slate-700 dark:text-slate-300">{t(lang, label)}
            <input type="number" inputMode="decimal" min="0" step="any" dir="ltr" value={draft[key]} onChange={set(key)} placeholder={example} className={cn(small, "mt-1")} />
          </label>
        ))}
      </div>
    </NewForm>
  );
}

const weightText = (n) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 3 });

/** Packing unit of a goods line. A unit that knows its weight ("BAGS · 50 kg") also fills net and gross KG per unit. */
export function SbkUnitSelect({ lang, id, testId, name, netKg, onChange, disabled = false }) {
  const { options: master, reload } = useOptionMasters("sales_unit");
  const options = useMemo(() => {
    const weighed = master.map((o) => parseSalesUnit(o.code)).filter(Boolean)
      .map((unit) => ({ value: salesUnitCode(unit), label: `${unit.name} · ${weightText(unit.netKg)} kg`, unit }));
    const plain = SBK_OPTIONS.unit.map(([v]) => ({ value: v, label: optionLabel(lang, "unit", v), unit: { name: v } }));
    return [...weighed, ...plain];
  }, [master, lang]);
  const isOn = (o) => same(o.unit.name, name) && (o.unit.netKg ? Math.abs(o.unit.netKg - (netKg || 0)) < 0.0005 : !(netKg > 0));
  const known = optionLabel(lang, "unit", name);
  const text = name ? [known, netKg > 0 ? `${weightText(netKg)} kg` : null].filter(Boolean).join(" · ") : "";
  return (
    <OptionList lang={lang} id={id} testId={testId || id} text={text} disabled={disabled} options={options} isOn={isOn} onPick={(o) => onChange(o.unit)}>
      {(ctl) => <NewUnit lang={lang} testId={testId || id} onPick={(unit) => { reload(); onChange(unit); }} {...ctl} />}
    </OptionList>
  );
}

const RECENT_MAX = 8;
const readRecent = (key) => { try { const list = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(list) ? list.filter((n) => Number(n) > 0) : []; } catch { return []; } };
/** Numbers used on earlier lines, kept in this browser only. */
export function rememberNumber(name, value) {
  const n = Number(value);
  if (!(n > 0)) return;
  const key = `sbk-recent-${name}`;
  try { localStorage.setItem(key, JSON.stringify([n, ...readRecent(key).filter((x) => Number(x) !== n)].slice(0, RECENT_MAX))); } catch { /* the list is only a convenience */ }
}

/** A number that can be typed, or picked from the drop-down (the offered values first, then the ones used before). "New" empties the field to write another. */
export function SbkNumberPick({ lang, id, testId, name, value, onChange, offered = [], suffix = "", disabled = false, invalid = false, placeholder = "0", label }) {
  const s = useErpScreen("sbk", lang);
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState([]);
  const field = useRef(null);
  useEffect(() => { if (open) setRecent(readRecent(`sbk-recent-${name}`)); }, [open, name]);
  const rows = [...offered, ...recent.filter((n) => !offered.some((o) => Number(o.value) === Number(n))).sort((a, b) => a - b).map((n) => ({ value: n }))];
  return (
    <div className="relative">
      <input ref={field} id={id} data-testid={testId || id} type="number" inputMode="decimal" min="0" step="any" dir="ltr" value={value || ""} placeholder={placeholder} aria-label={label} disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))} aria-invalid={invalid || undefined} className={cn(sbkInput, "pe-9", invalid && "border-red-500 bg-red-50 text-red-700")} />
      <Popover open={open && !disabled} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" data-testid={`${testId || id}-list`} disabled={disabled} aria-haspopup="listbox" aria-label={label} className="absolute inset-y-0 end-0 grid w-9 place-items-center text-slate-700 disabled:opacity-40 dark:text-slate-200">
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" dir={s.dir} className="w-56 p-1.5" onCloseAutoFocus={(e) => { e.preventDefault(); field.current?.focus(); }}>
          <div role="listbox" className="max-h-64 overflow-y-auto">
            {rows.map((o) => (
              <TickRow key={`${o.label || ""}${o.value}`} on={Number(o.value) === Number(value)} onClick={() => { onChange(Number(o.value)); setOpen(false); }}>
                {o.label ? `${o.label} · ` : ""}<bdi>{weightText(o.value)}{suffix && ` ${suffix}`}</bdi>
              </TickRow>
            ))}
          </div>
          <button type="button" onClick={() => { onChange(0); setOpen(false); }} className="mt-1 flex min-h-10 w-full items-center gap-2 border-t border-slate-200 px-2.5 pt-1 text-[13px] font-bold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-300 dark:hover:bg-slate-800">
            <Plus className="h-4 w-4" aria-hidden="true" />{s.t("new", "New")}
          </button>
        </PopoverContent>
      </Popover>
    </div>
  );
}
