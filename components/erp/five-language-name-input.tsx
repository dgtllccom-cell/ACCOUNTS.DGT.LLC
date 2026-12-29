"use client";

/**
 * <FiveLanguageNameInput> — the ONE shared name-entry helper of the Central Master Name Dictionary.
 *
 * Sits under a form's own name field (the form's field and layout are unchanged). As the user types a name in ANY of
 * EN / UR / FA / AR / PS it searches the central dictionary (GET /api/erp/name-dictionary/lookup) and:
 *  - exact / composed match from approved entries → fills the other four languages (never a field the user edited);
 *  - match on review candidates only (not yet approved) → shown, filled only when the user clicks "Use this name",
 *    and the record's names then stay "needs verification" (never saved as approved);
 *  - ambiguous → the user must pick (nothing is chosen silently);
 *  - unknown / partly unknown → offers a transliteration suggestion marked "needs verification";
 *  - the five small language fields can be opened, typed in (lookup in that language) and corrected.
 * The parent sends `value` as `nameTranslations` with the record save; the server stores the five names against the
 * same record (record_translations) — see lib/services/name-dictionary-service.ts.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { BookCheck, ChevronDown, Languages, Loader2, TriangleAlert } from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { NAME_LANGS, detectNameLang, type NameForms, type NameLang, type PartialNameForms } from "@/lib/name-dictionary/normalize";
import type { Candidate, LookupResult } from "@/lib/name-dictionary/engine";

export type FieldOrigin = "dict" | "user" | "suggestion";
export type NameTranslationsValue = {
  values: PartialNameForms;
  origins: Partial<Record<NameLang, FieldOrigin>>;
  /** every language filled and none of them an unverified suggestion */
  verified: boolean;
};

/** The block a form sends with its save (`nameTranslations`). Null when nothing was filled. */
export function nameTranslationsPayload(v: NameTranslationsValue | null | undefined): { values: PartialNameForms; verified: boolean } | null {
  if (!v || !NAME_LANGS.some((l) => v.values[l])) return null;
  return { values: v.values, verified: v.verified };
}

/** Compose the five names of a full name from the five names of its parts (e.g. first + last name fields). */
export function joinNameTranslations(parts: Array<NameTranslationsValue | null | undefined>): NameTranslationsValue | null {
  const present = parts.filter((p): p is NameTranslationsValue => Boolean(p && NAME_LANGS.some((l) => p.values[l])));
  if (!present.length) return null;
  const values: PartialNameForms = {};
  const origins: Partial<Record<NameLang, FieldOrigin>> = {};
  for (const l of NAME_LANGS) {
    values[l] = present.map((p) => p.values[l] || "").filter(Boolean).join(" ");
    origins[l] = present.some((p) => p.origins[l] === "suggestion" || !p.values[l]) ? "suggestion" : "dict";
  }
  return { values, origins, verified: present.length === parts.filter(Boolean).length && present.every((p) => p.verified) };
}

const LANG_LABEL: Record<NameLang, string> = { en: "EN", ur: "UR", fa: "FA", ar: "AR", ps: "PS" };
const isVerified = (values: PartialNameForms, origins: Partial<Record<NameLang, FieldOrigin>>) =>
  NAME_LANGS.every((l) => Boolean(values[l]?.trim()) && origins[l] !== "suggestion");

type Props = {
  /** the name as typed in the form's own field */
  text: string;
  value: NameTranslationsValue | null;
  onChange: (value: NameTranslationsValue | null) => void;
  /** when given, picking a dropdown suggestion also replaces the last word of the form's own field */
  onTextChange?: (text: string) => void;
  /** ERP language (optional; the active language is used otherwise) */
  lang?: string | null;
  className?: string;
};

type LookupResponse = LookupResult & { suggestions: Candidate[] };

export function FiveLanguageNameInput({ text, value, onChange, onTextChange, lang, className }: Props) {
  const s = useErpScreen("namedict", lang);
  const [result, setResult] = useState<LookupResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [choices, setChoices] = useState<Record<number, string>>({});
  const valueRef = useRef(value);
  valueRef.current = value;
  const seq = useRef(0);

  const apply = (forms: NameForms, origin: FieldOrigin, skipLang?: NameLang) => {
    const cur = valueRef.current ?? { values: {}, origins: {}, verified: false };
    const values = { ...cur.values };
    const origins = { ...cur.origins };
    for (const l of NAME_LANGS) {
      if (l === skipLang || origins[l] === "user") continue;
      values[l] = forms[l];
      origins[l] = origin;
    }
    onChange({ values, origins, verified: isVerified(values, origins) });
  };

  const runLookup = async (q: string, fieldLang: NameLang | null, fromField?: NameLang) => {
    const id = ++seq.current;
    if (!q.trim()) { setResult(null); return; }
    setLoading(true);
    try {
      const params = new URLSearchParams({ q, screen: s.lang });
      if (fieldLang) params.set("lang", fieldLang);
      const res = await apiGet<LookupResponse>(`/api/erp/name-dictionary/lookup?${params.toString()}`);
      if (id !== seq.current) return;
      setResult(res);
      setChoices({});
      if (res.autoFill && res.composed) apply(res.composed, "dict", fromField);
      else if (!fromField) {
        // a new name that does not auto-fill: drop the previous name's automatic values (user-typed ones stay)
        const cur = valueRef.current;
        if (cur) {
          const values = { ...cur.values };
          const origins = { ...cur.origins };
          for (const l of NAME_LANGS) if (l !== res.lang && origins[l] !== "user") { values[l] = ""; origins[l] = undefined; }
          onChange({ values, origins, verified: isVerified(values, origins) });
        }
      }
    } catch {
      if (id === seq.current) setResult(null);
    } finally {
      if (id === seq.current) setLoading(false);
    }
  };

  // look the form's own field up as the user types (debounced)
  useEffect(() => {
    const q = text.trim();
    const handle = setTimeout(() => {
      if (q) {
        // the typed text is the user's own spelling in its language
        const typedLang = detectNameLang(q, s.lang);
        const cur = valueRef.current;
        if (cur?.origins[typedLang] !== "user") {
          const values = { ...(cur?.values ?? {}), [typedLang]: q };
          const origins = { ...(cur?.origins ?? {}), [typedLang]: "dict" as FieldOrigin };
          onChange({ values, origins, verified: isVerified(values, origins) });
        }
      }
      void runLookup(q, null, undefined);
    }, 350);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const editField = (l: NameLang, v: string) => {
    const cur = valueRef.current ?? { values: {}, origins: {}, verified: false };
    const values = { ...cur.values, [l]: v };
    const origins = { ...cur.origins, [l]: v.trim() ? ("user" as FieldOrigin) : undefined };
    onChange({ values, origins, verified: isVerified(values, origins) });
  };

  const pickWhole = (c: Candidate) => apply(c.forms, "dict");
  const pickSuggestion = (c: Candidate) => {
    if (onTextChange && result) {
      const words = text.trim().split(/\s+/);
      words[words.length - 1] = c.forms[result.lang];
      onTextChange(words.join(" "));
    } else {
      pickWhole(c);
    }
  };

  const chooseSegment = (segIdx: number, candId: string) => {
    if (!result) return;
    const next = { ...choices, [segIdx]: candId };
    setChoices(next);
    const segs = result.segments.map((sg, i) => (sg.status === "ambiguous" ? { ...sg, matches: sg.matches.filter((m) => m.id === next[i]) } : sg));
    if (segs.some((sg) => sg.status === "ambiguous" && sg.matches.length !== 1)) return;
    const forms = {} as NameForms;
    for (const l of NAME_LANGS) forms[l] = segs.map((sg) => (sg.matches.length === 1 ? sg.matches[0].forms[l] : sg.suggestion?.[l] ?? "")).filter(Boolean).join(" ");
    const unverified = segs.some((sg) => sg.status === "unknown" || sg.status === "pending" || (sg.matches.length === 1 && sg.matches[0].status !== "approved"));
    apply(forms, unverified ? "suggestion" : "dict");
  };

  const status = result?.status ?? "empty";
  const filled = value ? NAME_LANGS.filter((l) => value.values[l]?.trim()).length : 0;
  const badge = useMemo(() => {
    if (loading) return { cls: "text-slate-500", icon: <Loader2 className="h-3 w-3 animate-spin" />, label: s.t("searching", "Searching name dictionary…") };
    if (status === "exact" || status === "composed") return { cls: "text-emerald-700 dark:text-emerald-300", icon: <BookCheck className="h-3 w-3" />, label: s.t("matched", "Found in name dictionary — other languages filled") };
    if (status === "pending") return { cls: "text-amber-700 dark:text-amber-300", icon: <TriangleAlert className="h-3 w-3" />, label: s.t("pending_found", "Found in name dictionary but not yet verified — confirm to use") };
    if (status === "ambiguous") return { cls: "text-amber-700 dark:text-amber-300", icon: <TriangleAlert className="h-3 w-3" />, label: s.t("ambiguous", "More than one name matches — choose the correct one") };
    if (status === "partial" || status === "unknown") return { cls: "text-rose-700 dark:text-rose-300", icon: <TriangleAlert className="h-3 w-3" />, label: s.t("unknown", "Not in name dictionary — suggestion needs verification") };
    return null;
  }, [loading, status, s]);

  if (!text.trim() && !filled) return null;

  return (
    <div className={`mt-1 rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-900/40 ${className ?? ""}`} dir={s.dir}>
      <div className="flex flex-wrap items-center gap-2">
        {badge && <span className={`inline-flex items-center gap-1 font-semibold ${badge.cls}`}>{badge.icon}{badge.label}</span>}
        {value && !value.verified && filled > 0 && (
          <span className="rounded-full bg-amber-100 px-1.5 py-0.5 font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">{s.t("needs_verification", "Needs verification")}</span>
        )}
        <button type="button" onClick={() => setOpen((o) => !o)} className="ms-auto inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">
          <Languages className="h-3 w-3" />{s.t("five_languages", "5 languages")} ({filled}/5)
          <ChevronDown className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>

      {/* whole-name choices (ambiguous) */}
      {status === "ambiguous" && result && result.segments.map((sg, i) => sg.status === "ambiguous" && (
        <div key={i} className="mt-1 flex flex-wrap items-center gap-1">
          <span className="font-semibold text-slate-600 dark:text-slate-300">{sg.text}:</span>
          {sg.matches.map((m) => (
            <button key={m.id} type="button" onClick={() => chooseSegment(i, m.id)}
              className={`rounded-md border px-1.5 py-0.5 font-semibold ${choices[i] === m.id ? "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"}`}>
              {m.forms[s.lang as NameLang] || m.forms.en} <span className="text-slate-400">· {m.forms.en} · {s.t(`type_${m.type}`, m.type)}{m.status !== "approved" ? ` · ${s.t("pending", "pending")}` : ""}</span>
            </button>
          ))}
        </div>
      ))}

      {/* review candidate(s) from the dictionary: filled only after the user confirms (stays "needs verification") */}
      {status === "pending" && result?.composed && (
        <div className="mt-1 flex flex-wrap items-center gap-1">
          <span className="font-semibold text-slate-800 dark:text-slate-100">{NAME_LANGS.map((l) => result.composed![l]).join(" · ")}</span>
          <button type="button" onClick={() => apply(result.composed!, "suggestion")} className="rounded-md border border-amber-400 bg-amber-50 px-1.5 py-0.5 font-bold text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200">
            {s.t("use_this_name", "Use this name")}
          </button>
        </div>
      )}

      {/* unknown / partial: offer the suggestion */}
      {(status === "unknown" || status === "partial") && result?.composed && (
        <div className="mt-1 flex flex-wrap items-center gap-1">
          <span className="text-slate-600 dark:text-slate-300">{s.t("suggestion", "Suggested spelling")}:</span>
          <span className="font-semibold text-slate-800 dark:text-slate-100">{result.composed[s.lang as NameLang] || result.composed.en}</span>
          <button type="button" onClick={() => apply(result.composed!, "suggestion")} className="rounded-md border border-amber-400 bg-amber-50 px-1.5 py-0.5 font-bold text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200">
            {s.t("use_suggestion", "Use suggestion")}
          </button>
        </div>
      )}

      {/* prefix suggestions from the dictionary */}
      {result && result.suggestions.length > 0 && status !== "exact" && status !== "composed" && (
        <div className="mt-1 flex flex-wrap gap-1">
          {result.suggestions.map((c) => (
            <button key={c.id} type="button" onClick={() => pickSuggestion(c)} title={NAME_LANGS.map((l) => c.forms[l]).join(" · ")}
              className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-slate-700 hover:bg-blue-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">
              {c.forms[result.lang]}{c.status !== "approved" ? ` (${s.t("pending", "pending")})` : ""}
            </button>
          ))}
        </div>
      )}

      {open && (
        <div className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-5">
          {NAME_LANGS.map((l) => (
            <label key={l} className="flex min-w-0 flex-col gap-0.5">
              <span className="font-bold text-slate-500">{LANG_LABEL[l]} · {s.t(`lang_${l}`, l)}</span>
              <input
                value={value?.values[l] ?? ""}
                dir={l === "en" ? "ltr" : "rtl"}
                onChange={(e) => editField(l, e.target.value)}
                onBlur={(e) => { const v = e.target.value.trim(); if (v) void runLookup(v, l, l); }}
                className={`h-8 min-w-0 rounded-md border bg-white px-2 text-xs text-slate-900 outline-none focus:border-blue-500 dark:bg-slate-800 dark:text-slate-100 ${value?.origins[l] === "suggestion" ? "border-amber-400" : "border-slate-300 dark:border-slate-600"}`}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
