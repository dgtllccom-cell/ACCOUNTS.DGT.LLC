"use client";

import { useEffect, useMemo, useState } from "react";
import { ListBar } from "@/components/ui/list-bar";
import { Plus, Pencil, Trash2, Loader2, X } from "lucide-react";
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { getLanguageDirection } from "@/lib/i18n/languages";
import { ReportActions } from "@/components/ui/report-actions";
import { Th } from "@/components/ui/translated-th";
import { UniversalReportModal } from "@/components/ui/universal-report-modal";

type Category = {
  id: string;
  countryId: string | null;
  categoryCode: string | null;
  categoryName: string;
  description: string | null;
  isActive: boolean;
};

const empty = { id: "", categoryCode: "", categoryName: "", description: "", isActive: true };

export function ProductCategoriesManagementView({ lang }: { lang: SupportedLanguage }) {
  const dir = getLanguageDirection(lang);
  const [rows, setRows] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [form, setForm] = useState<typeof empty>(empty);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showReport, setShowReport] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/erp/master-data/categories");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load");
      setRows(json.categories || []);
    } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  const [activeFilter, setActiveFilter] = useState<"all" | "active" | "inactive">("all");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const categoriesAll = rows;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const byStatus = activeFilter === "all" ? rows : rows.filter((c) => (activeFilter === "active") === Boolean(c.isActive));
    if (!q) return byStatus;
    return byStatus.filter((c) => (c.categoryName || "").toLowerCase().includes(q) || (c.categoryCode || "").toLowerCase().includes(q));
  }, [rows, query, activeFilter]);
  const shown = filtered.slice(page * pageSize, page * pageSize + pageSize);

  function startAdd() { setForm(empty); setEditing(true); }
  function startEdit(c: Category) {
    setForm({ id: c.id, categoryCode: c.categoryCode ?? "", categoryName: c.categoryName, description: c.description ?? "", isActive: c.isActive });
    setEditing(true);
  }

  async function save() {
    if (!form.categoryName.trim()) { setError("Category Name is required"); return; }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        categoryCode: form.categoryCode.trim() || null,
        categoryName: form.categoryName.trim(),
        description: form.description.trim() || null,
        isActive: form.isActive,
      };
      const res = form.id
        ? await fetch(`/api/erp/master-data/categories/${form.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
        : await fetch("/api/erp/master-data/categories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save");
      setEditing(false);
      setForm(empty);
      await load();
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  }

  async function remove(id: string) {
    if (!confirm(t(lang, "pc.delete") + "?")) return;
    try {
      const res = await fetch(`/api/erp/master-data/categories/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to delete");
      await load();
    } catch (e: any) { setError(e.message); }
  }

  return (
    <div dir={dir} className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-xl font-black text-slate-900 dark:text-white">{t(lang, "pc.title")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <ReportActions title={t(lang, "pc.title")} rows={filtered} columns={[{ key: "categoryCode", label: t(lang, "pc.code") }, { key: "categoryName", label: t(lang, "pc.name") }, { key: "description", label: t(lang, "pc.description") }]} />
          <button onClick={startAdd} className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800">
            <Plus className="h-4 w-4" /> {t(lang, "pc.add")}
          </button>
        </div>
      </div>

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{error}</div> : null}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <ListBar
          title={t(lang, "pc.report_title", "Product Categories Report")}
          count={filtered.length}
          chips={([["all", t(lang, "common.all", "All"), "bg-slate-400"], ["active", t(lang, "pc.active", "Active"), "bg-emerald-500"], ["inactive", t(lang, "pc.inactive", "Inactive"), "bg-slate-400"]] as const).map(([k, label, dot]) => ({
            key: k, label, dot: k === "all" ? undefined : dot, on: activeFilter === k, onClick: () => { setActiveFilter(k); setPage(0); },
            count: k === "all" ? categoriesAll.length : categoriesAll.filter((c) => (k === "active") === Boolean(c.isActive)).length,
          }))}
          search={query} onSearch={(v) => { setQuery(v); setPage(0); }} searchPlaceholder={t(lang, "pc.search")}
          pager={{ page, pageSize, onPageChange: setPage, onPageSizeChange: (n) => { setPageSize(n); setPage(0); } }}
        />
        <div className="overflow-x-auto">
        <table className="w-full text-start text-sm">
          <thead className="bg-slate-50 text-[11px] font-black uppercase tracking-wide text-slate-500 dark:bg-slate-950/60">
            <tr>
              <Th className="px-4 py-3 text-start">{t(lang, "pc.code")}<span className="block text-[10px] font-medium normal-case">{t(lang, "pc.name")}</span></Th>
              <Th className="px-4 py-3 text-start">{t(lang, "pc.description")}</Th>
              <Th className="px-4 py-3 text-start">{t(lang, "pc.active")}</Th>
              <Th className="px-4 py-3 text-end"></Th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={4} className="px-4 py-10 text-center text-slate-400"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={4} className="px-4 py-10 text-center text-slate-400">{t(lang, "pc.empty")}</td></tr>
            ) : shown.map((c) => (
              <tr key={c.id} className="border-t border-slate-100 dark:border-slate-800">
                <td className="px-4 py-3"><b className="block font-mono">{c.categoryCode || "-"}</b><span className="block text-[12px] text-slate-600 dark:text-slate-300">{c.categoryName}</span></td>
                <td className="px-4 py-3 text-slate-500">{c.description || "-"}</td>
                <td className="px-4 py-3">
                  <span className={c.isActive ? "rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-500 dark:bg-slate-800"}>
                    {c.isActive ? "●" : "○"}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1">
                    <button onClick={() => startEdit(c)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800" title={t(lang, "pc.edit")}><Pencil className="h-4 w-4" /></button>
                    <button onClick={() => remove(c.id)} className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40" title={t(lang, "pc.delete")}><Trash2 className="h-4 w-4" /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      {editing ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setEditing(false)}>
          <div dir={dir} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-black">{form.id ? t(lang, "pc.edit") : t(lang, "pc.add")}</h2>
              <button onClick={() => setEditing(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-3">
              <label className="block">
                <span className="text-[11px] font-black uppercase tracking-wide text-slate-400">{t(lang, "pc.code")}</span>
                <input value={form.categoryCode} onChange={(e) => setForm({ ...form, categoryCode: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-950" />
              </label>
              <label className="block">
                <span className="text-[11px] font-black uppercase tracking-wide text-slate-400">{t(lang, "pc.name")}</span>
                <input value={form.categoryName} onChange={(e) => setForm({ ...form, categoryName: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-950" />
              </label>
              <label className="block">
                <span className="text-[11px] font-black uppercase tracking-wide text-slate-400">{t(lang, "pc.description")}</span>
                <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-950" />
              </label>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} className="h-4 w-4 rounded" />
                {t(lang, "pc.active")}
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setEditing(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">{t(lang, "pc.cancel")}</button>
              <button onClick={save} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{t(lang, "pc.save")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <UniversalReportModal
        isOpen={showReport}
        onClose={() => setShowReport(false)}
        title={t(lang, "pc.report_title", "Product Categories Report")}
        subtitle={t(lang, "pc.report_subtitle", "Master Product Category Classification")}
        exportFileName="product_categories_report"
        filters={[{ label: t(lang, "common.search", "Search"), value: query || t(lang, "common.all", "All") }]}
        columns={[
          { key: "categoryCode", label: t(lang, "pc.code", "Category Code") },
          { key: "categoryName", label: t(lang, "pc.name", "Category Name") },
          { key: "description", label: t(lang, "pc.description", "Description") },
          { key: "status", label: t(lang, "common.status", "Status"), align: "center" }
        ]}
        data={filtered.map(c => ({
          categoryCode: c.categoryCode || "-",
          categoryName: c.categoryName,
          description: c.description || "-",
          status: c.isActive ? t(lang, "pc.active", "Active") : t(lang, "pc.inactive", "Inactive")
        }))}
      />
    </div>
  );
}
