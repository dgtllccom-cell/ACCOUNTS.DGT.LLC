"use client";

/**
 * Settings → Name Dictionary: review / approve / reject entries of the Central Master Name Dictionary, test a lookup in
 * any language, and import the owner's dictionary file (dry run first; idempotent; never overwrites approved entries).
 */

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, FileUp, Pencil, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { apiGet, apiPost } from "@/lib/api/client";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { FiveLanguageNameInput, type NameTranslationsValue } from "@/components/erp/five-language-name-input";
import { NAME_LANGS } from "@/lib/name-dictionary/normalize";
import { COMPONENT_TYPES } from "@/lib/name-dictionary/engine";

type Item = { id: string; external_id: string | null; name_group: string | null; component_type: string; status: string; en: string; ur: string | null; fa: string | null; ar: string | null; ps: string | null; review_reasons: string[] | null };
type ListResponse = { items: Item[]; total: number; stats: Record<string, number>; groups: Array<{ name: string; count: number }> };
type Forms = Record<"en" | "ur" | "fa" | "ar" | "ps", string>;
type ImportReport = {
  mode: string; sheet: string | null; missingColumns: string[];
  counts: Record<string, number>; applied: { inserted: number; updated: number; variantsAdded: number; failed: number };
  problems: Array<{ line: number | null; kind: string; reason: string; en?: string }>;
};

const PAGE = 50;
const INP = "h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100";
const BTN = "inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-bold disabled:opacity-50";

export function NameDictionaryAdmin() {
  const s = useErpScreen("namedict");
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("needs_review");
  const [type, setType] = useState("");
  const [group, setGroup] = useState("");
  const [issuesOnly, setIssuesOnly] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ id: string; forms: Forms } | null>(null);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [testText, setTestText] = useState("");
  const [testValue, setTestValue] = useState<NameTranslationsValue | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [approveValid, setApproveValid] = useState(false);
  const [importing, setImporting] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ limit: String(PAGE), offset: String(offset) });
      if (q.trim()) p.set("q", q.trim());
      if (status) p.set("status", status);
      if (type) p.set("type", type);
      if (group) p.set("group", group);
      if (issuesOnly) p.set("issues", "1");
      setData(await apiGet<ListResponse>(`/api/erp/name-dictionary/components?${p.toString()}`));
      setSelected(new Set());
    } catch {
      setMessage({ ok: false, text: s.t("error", "Something went wrong.") });
    } finally {
      setLoading(false);
    }
  }, [q, status, type, group, issuesOnly, offset, s]);

  useEffect(() => { const h = setTimeout(() => void load(), 250); return () => clearTimeout(h); }, [load]);

  const errorText = (e: any) => {
    const byCode: Record<string, string> = {
      DUPLICATE_SPELLING: s.t("err_duplicate_spelling", "The same spelling is already approved for another name of this type."),
      INCOMPLETE: s.t("err_incomplete", "All five languages are required before approval."),
      WRONG_SCRIPT: s.t("err_wrong_script", "A spelling is written in the wrong script."),
      APPROVED_LOCKED: s.t("err_approved_locked", "An approved name is corrected only through approval.")
    };
    return e?.status === 403 ? s.t("forbidden_hint", "Only a dictionary approver can approve or import names.") : (byCode[e?.code] || s.t("error", "Something went wrong."));
  };

  const act = async (id: string, action: "approve" | "reject" | "update", forms?: Forms) => {
    setMessage(null);
    try {
      await apiPost(`/api/erp/name-dictionary/components/${id}`, { action, ...(forms ? { forms } : {}) });
      setMessage({ ok: true, text: action === "approve" ? s.t("approved_ok", "Name approved.") : action === "reject" ? s.t("rejected_ok", "Name rejected.") : s.t("saved_ok", "Saved.") });
      setEditing(null);
      void load();
    } catch (e: any) {
      setMessage({ ok: false, text: errorText(e) });
    }
  };

  const bulk = async (action: "approve" | "reject") => {
    if (!selected.size) return;
    const question = action === "approve"
      ? s.t("confirm_bulk_approve", "Approve the selected names? Check the native-language spellings first.")
      : s.t("confirm_bulk_reject", "Reject the selected names?");
    if (!window.confirm(`${question} (${selected.size})`)) return;
    setMessage(null);
    try {
      const r = await apiPost<{ done: number; skipped: number; failed: unknown[] }>("/api/erp/name-dictionary/components/bulk", { action, ids: [...selected] });
      setMessage({ ok: r.failed.length === 0, text: `${s.t("bulk_done", "Done")}: ${r.done} · ${s.t("bulk_skipped", "Skipped")}: ${r.skipped} · ${s.t("bulk_failed", "Not approved")}: ${r.failed.length}` });
      void load();
    } catch (e: any) {
      setMessage({ ok: false, text: errorText(e) });
    }
  };

  /** Review notes of a row in the screen language (source ids stay as data). */
  const issueText = (reason: string): string => {
    const [code, ref] = reason.split(":").length > 1 && !reason.startsWith("warn:") ? [reason.split(":")[0], reason.split(":").slice(1).join(":")] : [reason, ""];
    const lang = (c: string) => s.t(`lang_${c}`, c);
    let m: RegExpMatchArray | null;
    if (code === "duplicate_en") return `${s.t("issue_duplicate_en", "Same English name as")} ${ref}`;
    if ((m = code.match(/^same_(ur|fa|ar|ps)_as$/))) return `${s.t("issue_same_spelling", "Same spelling as another name")} (${lang(m[1])}) ${ref}`;
    if ((m = code.match(/^same_en_different_(en|ur|fa|ar|ps)$/))) return `${s.t("issue_same_en_different", "Same English, different spelling")} (${lang(m[1])}) ${ref}`;
    if ((m = code.match(/^same_(en|ur|fa|ar|ps)_spelling_as_another_approved_entry$/))) return `${s.t("issue_same_spelling", "Same spelling as another name")} (${lang(m[1])})`;
    if ((m = code.match(/^missing_(en|ur|fa|ar|ps)$/))) return `${s.t("issue_missing", "Missing spelling")} (${lang(m[1])})`;
    if ((m = code.match(/^wrong_script_(en|ur|fa|ar|ps)$/))) return `${s.t("issue_wrong_script", "Wrong script")} (${lang(m[1])})`;
    if ((m = code.match(/^warn:(ur|fa|ar|ps)_/))) return `${s.t("issue_letters", "Letters of another language")} (${lang(m[1])})`;
    if (code === "proposed") return s.t("issue_proposed", "Proposed from a form");
    if (code === "rejected" || code === "bulk_reject") return s.t("status_rejected", "Rejected");
    return code;
  };
  /** import-report problem → the active language (the server sends fixed English sentences / review codes) */
  const problemText = (p: ImportReport["problems"][number]): string => {
    const r = p.reason ?? "";
    let m: RegExpMatchArray | null;
    let text = r;
    if (p.kind === "needs_review") text = r.split(/,\s*/).filter(Boolean).map(issueText).join(" · ");
    else if ((m = r.match(/^missing required columns: (.*)$/))) text = `${s.t("imp_missing_columns", "Missing columns")}: ${m[1]}`;
    else if ((m = r.match(/^invalid component_type "(.*)"$/))) text = `${s.t("imp_invalid_type", "Unknown name type")} "${m[1]}"`;
    else if (r === "English (EN) value is missing") text = issueText("missing_en");
    else if ((m = r.match(/^EN "(.*)" is not Latin script$/))) text = `${issueText("wrong_script_en")} "${m[1]}"`;
    else if ((m = r.match(/^same (?:component_id|entry) as line (\d+) with different data$/))) text = `${s.t("imp_same_as_line", "Same entry as line")} ${m[1]}`;
    else if (r === "approved entry has different spellings (kept unchanged)") text = s.t("imp_approved_kept", "Approved name has different spellings — kept unchanged");
    else if (r === "same spelling already approved for another name") text = s.t("err_duplicate_spelling", "The same spelling is already approved for another name of this type.");
    return `${s.t(`imp_kind_${p.kind}`, p.kind)}: ${text}`;
  };

  const runImport = async (commit: boolean) => {
    if (!file) return;
    setImporting(true);
    setMessage(null);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("commit", commit ? "1" : "0");
      fd.set("approveValid", approveValid ? "1" : "0");
      const res = await fetch("/api/erp/name-dictionary/import", { method: "POST", body: fd, credentials: "include" });
      const body = await res.json().catch(() => null);
      if (res.status === 403) throw Object.assign(new Error("forbidden"), { status: 403 });
      if (!res.ok || !body?.ok) throw new Error(s.t("error", "Something went wrong."));
      setReport(body.data as ImportReport);
      if (commit) void load();
    } catch (e: any) {
      setMessage({ ok: false, text: e?.status === 403 ? s.t("forbidden_hint", "Only a dictionary approver can approve or import names.") : s.t("error", "Something went wrong.") });
    } finally {
      setImporting(false);
    }
  };

  const stats = data?.stats ?? {};
  const total = data?.total ?? 0;

  return (
    <section dir={s.dir} className="space-y-2 p-2 sm:p-3">
      {/* one thin top bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-gradient-to-r from-[#1e1b4b] to-[#2563eb] px-2 py-1.5 text-white">
        <button type="button" onClick={() => router.back()} className="grid h-7 w-7 place-items-center rounded-lg bg-white/15 hover:bg-white/25" aria-label={s.t("prev", "Previous")}><ArrowLeft className="h-4 w-4 rtl:rotate-180" /></button>
        <h1 className="m-0 text-sm font-extrabold">{s.t("page_title", "Name Dictionary")}</h1>
        <div className="relative">
          <Search className="pointer-events-none absolute start-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => { setQ(e.target.value); setOffset(0); }} placeholder={s.t("search", "Search name")} className={`${INP} ps-7`} />
        </div>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setOffset(0); }} className={INP}>
          <option value="">{s.t("status_all", "All statuses")}</option>
          <option value="approved">{s.t("status_approved", "Approved")} ({stats.approved ?? 0})</option>
          <option value="needs_review">{s.t("status_needs_review", "Needs review")} ({stats.needs_review ?? 0})</option>
          <option value="owner_confirmation">{s.t("status_owner_confirmation", "Owner confirmation")} ({stats.owner_confirmation ?? 0})</option>
          <option value="rejected">{s.t("status_rejected", "Rejected")} ({stats.rejected ?? 0})</option>
        </select>
        <select value={group} onChange={(e) => { setGroup(e.target.value); setOffset(0); }} className={INP}>
          <option value="">{s.t("group_all", "All groups")}</option>
          {(data?.groups ?? []).map((g) => <option key={g.name} value={g.name}>{g.name} ({g.count})</option>)}
        </select>
        <label className="inline-flex items-center gap-1 text-[11px] font-semibold">
          <input type="checkbox" checked={issuesOnly} onChange={(e) => { setIssuesOnly(e.target.checked); setOffset(0); }} />{s.t("issues_only", "Only names with issues")}
        </label>
        <select value={type} onChange={(e) => { setType(e.target.value); setOffset(0); }} className={INP}>
          <option value="">{s.t("type_all", "All types")}</option>
          {COMPONENT_TYPES.map((t) => <option key={t} value={t}>{s.t(`type_${t}`, t)}</option>)}
        </select>
        <span className="ms-auto text-[11px] text-white/80">{s.t("page_subtitle", "Central five-language name dictionary used by every form")}</span>
      </div>

      {message && <p className={`rounded-lg px-2 py-1 text-xs font-semibold ${message.ok ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200" : "bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200"}`}>{message.text}</p>}

      <div className="grid gap-2 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-1 text-xs font-black text-slate-800 dark:text-slate-100">{s.t("test_lookup", "Test a name")}</h2>
          <input value={testText} onChange={(e) => setTestText(e.target.value)} placeholder={s.t("test_lookup_placeholder", "Type a name in any language")} className={`${INP} w-full`} dir="auto" />
          <FiveLanguageNameInput text={testText} value={testValue} onChange={setTestValue} onTextChange={setTestText} />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-1 flex items-center gap-1 text-xs font-black text-slate-800 dark:text-slate-100"><FileUp className="h-3.5 w-3.5 text-blue-600" />{s.t("import_title", "Import dictionary file")}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <label className={`${BTN} cursor-pointer border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200`}>
              {file ? file.name : s.t("import_choose", "Choose .xlsx or .csv file")}
              <input type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setReport(null); }} />
            </label>
            <button type="button" disabled={!file || importing} onClick={() => void runImport(false)} className={`${BTN} border-blue-300 bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200`}>{s.t("import_dry_run", "Check file (no changes)")}</button>
            <button type="button" disabled={!file || importing || !report || report.mode !== "dry_run"} onClick={() => void runImport(true)} className={`${BTN} border-emerald-400 bg-emerald-600 text-white`}>{s.t("import_commit", "Import into dictionary")}</button>
          </div>
          <label className="mt-1 flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={approveValid} onChange={(e) => setApproveValid(e.target.checked)} />{s.t("import_approve_valid", "Approve valid rows when the file has no status column")}
          </label>
          {report && (
            <div className="mt-1.5 text-[11px]">
              <p className="font-bold text-slate-700 dark:text-slate-200">{s.t("import_result", "Import result")}{report.sheet ? ` · ${report.sheet}` : ""}</p>
              <table className="mt-1 w-full border-collapse">
                <tbody>
                  {([
                    ["import_rows", "Rows", report.counts.rows],
                    ["import_insert", "New", report.mode === "commit" ? report.applied.inserted : report.counts.insert],
                    ["import_update", "Updated", report.mode === "commit" ? report.applied.updated : report.counts.update],
                    ["import_variants", "Spellings added", report.mode === "commit" ? report.applied.variantsAdded : report.counts.add_variants],
                    ["import_unchanged", "Unchanged", report.counts.unchanged],
                    ["import_conflict", "Conflicts (kept)", report.counts.conflict],
                    ["import_error", "Errors", report.counts.error + (report.applied.failed || 0)]
                  ] as Array<[string, string, number]>).map(([k, f, n]) => (
                    <tr key={k}><td className="border border-slate-200 px-1.5 py-0.5 dark:border-slate-700">{s.t(k, f)}</td><td className="border border-slate-200 px-1.5 py-0.5 text-end font-bold dark:border-slate-700">{n ?? 0}</td></tr>
                  ))}
                </tbody>
              </table>
              {report.problems.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer font-bold text-amber-700 dark:text-amber-300">{s.t("import_problems", "Rows to check")} ({report.problems.length})</summary>
                  <ul className="max-h-40 overflow-auto">
                    {report.problems.map((p, i) => <li key={i} className="text-start"><bdi dir="ltr">#{p.line ?? "-"}</bdi> {p.en ? <bdi dir="ltr">{p.en}</bdi> : null} — {problemText(p)}</li>)}
                  </ul>
                </details>
              )}
            </div>
          )}
        </div>
      </div>

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-2 py-1 text-xs dark:border-blue-900 dark:bg-blue-950/30">
          <span className="font-bold">{s.t("selected", "Selected")}: {selected.size}</span>
          <button type="button" onClick={() => void bulk("approve")} className={`${BTN} h-7 border-emerald-300 bg-emerald-50 text-emerald-700`}><Check className="h-3 w-3" />{s.t("bulk_approve", "Approve selected")}</button>
          <button type="button" onClick={() => void bulk("reject")} className={`${BTN} h-7 border-rose-300 bg-rose-50 text-rose-700`}><X className="h-3 w-3" />{s.t("bulk_reject", "Reject selected")}</button>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full min-w-[1100px] border-collapse text-xs">
          <thead className="bg-slate-100 dark:bg-slate-800">
            <tr>
              <th className="w-7 border border-slate-200 px-1 py-1 dark:border-slate-700">
                <input type="checkbox" aria-label={s.t("selected", "Selected")}
                  checked={Boolean(data?.items.length) && data!.items.filter((i) => i.status !== "approved").every((i) => selected.has(i.id))}
                  onChange={(e) => setSelected(e.target.checked ? new Set((data?.items ?? []).filter((i) => i.status !== "approved").map((i) => i.id)) : new Set())} />
              </th>
              <th className={`border border-slate-200 px-2 py-1 ${s.textStart} dark:border-slate-700`}>{s.t("col_id", "ID")}</th>
              {NAME_LANGS.map((l) => <th key={l} className={`border border-slate-200 px-2 py-1 ${s.textStart} dark:border-slate-700`}>{s.t(`lang_${l}`, l)}</th>)}
              <th className={`border border-slate-200 px-2 py-1 ${s.textStart} dark:border-slate-700`}>{s.t("col_type", "Type")}</th>
              <th className={`border border-slate-200 px-2 py-1 ${s.textStart} dark:border-slate-700`}>{s.t("col_group", "Group")}</th>
              <th className={`border border-slate-200 px-2 py-1 ${s.textStart} dark:border-slate-700`}>{s.t("col_status", "Status")}</th>
              <th className={`border border-slate-200 px-2 py-1 ${s.textStart} dark:border-slate-700`}>{s.t("col_issues", "Issues")}</th>
              <th className={`border border-slate-200 px-2 py-1 ${s.textStart} dark:border-slate-700`}>{s.t("col_actions", "Actions")}</th>
            </tr>
          </thead>
          <tbody>
            {loading && !data && <tr><td colSpan={12} className="px-2 py-3 text-center text-slate-500">{s.t("loading", "Loading…")}</td></tr>}
            {data && data.items.length === 0 && <tr><td colSpan={12} className="px-2 py-3 text-center text-slate-500">{s.t("empty", "No names found.")}</td></tr>}
            {data?.items.map((it) => {
              const isEditing = editing?.id === it.id;
              const reasons = (it.review_reasons ?? []).filter(Boolean);
              return (
                <tr key={it.id} className="align-top hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="border border-slate-200 px-1 py-1 text-center dark:border-slate-700">
                    {it.status !== "approved" && (
                      <input type="checkbox" checked={selected.has(it.id)} aria-label={s.t("selected", "Selected")}
                        onChange={(e) => setSelected((prev) => { const n = new Set(prev); if (e.target.checked) n.add(it.id); else n.delete(it.id); return n; })} />
                    )}
                  </td>
                  <td dir="ltr" className="border border-slate-200 px-2 py-1 text-start font-mono text-[10.5px] dark:border-slate-700">{it.external_id || "—"}</td>
                  {NAME_LANGS.map((l) => (
                    <td key={l} dir={l === "en" ? "ltr" : "rtl"} className="border border-slate-200 px-2 py-1 text-start dark:border-slate-700">
                      {isEditing
                        ? <input value={editing!.forms[l]} dir={l === "en" ? "ltr" : "rtl"} onChange={(e) => setEditing({ id: it.id, forms: { ...editing!.forms, [l]: e.target.value } })} className={`${INP} h-7 w-full min-w-[90px]`} />
                        : ((it as any)[l] || "—")}
                    </td>
                  ))}
                  <td className="border border-slate-200 px-2 py-1 dark:border-slate-700">{s.t(`type_${it.component_type}`, it.component_type)}</td>
                  <td dir="ltr" className="border border-slate-200 px-2 py-1 text-start dark:border-slate-700">{it.name_group || "—"}</td>
                  <td className="border border-slate-200 px-2 py-1 dark:border-slate-700">
                    <span className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10.5px] font-bold ${it.status === "approved" ? "bg-emerald-50 text-emerald-700" : it.status === "rejected" ? "bg-slate-100 text-slate-500" : it.status === "owner_confirmation" ? "bg-violet-50 text-violet-700" : "bg-amber-50 text-amber-700"}`}>{s.t(`status_${it.status}`, it.status)}</span>
                  </td>
                  <td className="border border-slate-200 px-2 py-1 text-[10.5px] text-slate-600 dark:border-slate-700 dark:text-slate-300">
                    {reasons.length ? <ul className="space-y-0.5">{reasons.map((r, i) => <li key={i}>{issueText(r)}</li>)}</ul> : "—"}
                  </td>
                  <td className="border border-slate-200 px-2 py-1 dark:border-slate-700">
                    {it.status !== "approved" && (
                      <span className="flex flex-wrap gap-1">
                        {isEditing ? (
                          <>
                            <button type="button" onClick={() => void act(it.id, "update", editing!.forms)} className={`${BTN} h-7 border-blue-300 bg-blue-50 text-blue-700`}>{s.t("save", "Save")}</button>
                            <button type="button" onClick={() => void act(it.id, "approve", editing!.forms)} className={`${BTN} h-7 border-emerald-300 bg-emerald-50 text-emerald-700`}><Check className="h-3 w-3" />{s.t("save_approve", "Save and approve")}</button>
                            <button type="button" onClick={() => setEditing(null)} className={`${BTN} h-7 border-slate-300`}>{s.t("cancel", "Cancel")}</button>
                          </>
                        ) : (
                          <>
                            <button type="button" onClick={() => setEditing({ id: it.id, forms: { en: it.en ?? "", ur: it.ur ?? "", fa: it.fa ?? "", ar: it.ar ?? "", ps: it.ps ?? "" } })} className={`${BTN} h-7 border-slate-300 bg-white text-slate-700 dark:bg-slate-800 dark:text-slate-200`}><Pencil className="h-3 w-3" />{s.t("edit", "Edit")}</button>
                            <button type="button" onClick={() => void act(it.id, "approve")} className={`${BTN} h-7 border-emerald-300 bg-emerald-50 text-emerald-700`}><Check className="h-3 w-3" />{s.t("approve", "Approve")}</button>
                            {it.status !== "rejected" && <button type="button" onClick={() => void act(it.id, "reject")} className={`${BTN} h-7 border-rose-300 bg-rose-50 text-rose-700`}><X className="h-3 w-3" />{s.t("reject", "Reject")}</button>}
                          </>
                        )}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-2 py-1 text-[11px] dark:border-slate-800">
          <span>{s.t("total", "Total")}: {total}</span>
          <span className="flex gap-1">
            <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))} className={`${BTN} h-7 border-slate-300`}>{s.t("prev", "Previous")}</button>
            <button type="button" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)} className={`${BTN} h-7 border-slate-300`}>{s.t("next", "Next")}</button>
          </span>
        </div>
      </div>
    </section>
  );
}
