"use client";

/**
 * Company Registry — every legal company in the ONE `companies` master (customer companies and
 * our internal / branch companies), scoped to the caller. Real data only: a missing value shows
 * "—". Row actions open Company 360, edit, add a sister company, print, hand over a task, delete.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { AlertTriangle, Building2, Eye, Loader2, MoreVertical, PencilLine, Plus, Search, Send, Trash2, Users } from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { pl } from "@/lib/reports/print-label";
import { JournalPrintButton } from "@/components/reports/journal-print-button";
import { TaskHandoverModal } from "@/features/transfer-center/components/task-handover-modal";
import { COMPANY_STATUS_OPTIONS, COMPANY_TYPES, STATUS_TONE, optionLabel } from "@/features/companies/company-labels";
import { cn } from "@/lib/utils";
import { Th } from "@/components/ui/translated-th";

type Row = {
  id: string;
  company_code: string | null;
  name: string;
  legal_name: string | null;
  trade_name: string | null;
  owner_name: string | null;
  owner_person_id: string | null;
  effective_company_type: "customer" | "internal" | null;
  registration_number: string | null;
  tax_number: string | null;
  country_id: string | null;
  country_name: string | null;
  license_expiry_date: string | null;
  company_status: string | null;
  registrations?: { type?: string | null; value?: string | null }[] | null;
  owner_code?: string | null;
};

/** Per-company usage from the Company Setup dashboard (GET /api/erp/companies/dashboard). */
export type RegistryUsage = Record<string, { total: number; forms: { label: string; n: number }[]; branches: number }>;

const PAGE = 15;
const daysTo = (d: string | null) => (d ? Math.round((new Date(d.slice(0, 10) + "T00:00:00Z").getTime() - Date.now()) / 86_400_000) : null);

export function CompanyRegistry({
  onRegisterNew,
  onEditCompany,
  onOpen360,
  usage,
  onWhereUsed,
  onPrint,
}: {
  onRegisterNew?: (ownerPersonId?: string) => void;
  onEditCompany?: (companyId: string) => void;
  onOpen360?: (companyId: string) => void;
  usage?: RegistryUsage;
  onWhereUsed?: (companyId: string) => void;
  onPrint?: (companyId: string) => void;
} = {}) {
  const router = useRouter();
  const s = useErpScreen("creg");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [countryFilter, setCountryFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [handoff, setHandoff] = useState<Row | null>(null);
  const [moreNumbers, setMoreNumbers] = useState<Row | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await apiGet<any>(`/api/erp/companies?lang=${encodeURIComponent(s.lang)}`);
      setRows((r?.companies ?? []) as Row[]);
    } catch (e: any) {
      setError(e?.message || s.t("load_failed", "Companies could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, [s]);

  useEffect(() => {
    void load();
  }, [load]);

  const open360 = (id: string) => (onOpen360 ? onOpen360(id) : router.push(`/dashboard/settings/company-setup?view=360&companyId=${id}` as Route));
  const edit = (id: string) => (onEditCompany ? onEditCompany(id) : router.push(`/dashboard/settings/company-setup?companyId=${id}` as Route));
  const addSister = (ownerId?: string) => (onRegisterNew ? onRegisterNew(ownerId) : router.push(`/dashboard/settings/company-setup?action=new` as Route));

  async function remove(r: Row) {
    if (!window.confirm(`${s.t("confirm_delete", "Delete this company record?")}\n${r.legal_name || r.name}`)) return;
    const res = await fetch(`/api/erp/companies/${encodeURIComponent(r.id)}`, { method: "DELETE", credentials: "include" });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      window.alert(body?.error?.message || s.t("delete_failed", "The company could not be deleted."));
      return;
    }
    await load();
  }

  const countries = useMemo(() => [...new Set(rows.map((r) => r.country_name).filter(Boolean) as string[])].sort(), [rows]);
  const status = (r: Row) => r.company_status || "active";

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (typeFilter !== "all" && (r.effective_company_type ?? "unclassified") !== typeFilter) return false;
      if (statusFilter !== "all") {
        const dd = daysTo(r.license_expiry_date);
        if (statusFilter === "expiring") {
          if (dd === null || dd < 0 || dd > 30) return false;
        } else if (status(r) !== statusFilter) return false;
      }
      if (countryFilter !== "all" && r.country_name !== countryFilter) return false;
      if (!term) return true;
      return [r.name, r.legal_name, r.trade_name, r.owner_name, r.company_code, r.registration_number, r.tax_number, r.country_name]
        .filter(Boolean)
        .some((x) => String(x).toLowerCase().includes(term));
    });
  }, [rows, q, typeFilter, statusFilter, countryFilter]);

  useEffect(() => setPage(1), [q, typeFilter, statusFilter, countryFilter]);
  const pageRows = filtered.slice((page - 1) * PAGE, page * PAGE);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));

  const kpi = useMemo(() => {
    const expiring = rows.filter((r) => {
      const dd = daysTo(r.license_expiry_date);
      return dd !== null && dd >= 0 && dd <= 30;
    }).length;
    const expired = rows.filter((r) => {
      const dd = daysTo(r.license_expiry_date);
      return status(r) === "expired" || (dd !== null && dd < 0);
    }).length;
    return {
      total: rows.length,
      customer: rows.filter((r) => r.effective_company_type === "customer").length,
      internal: rows.filter((r) => r.effective_company_type === "internal").length,
      expiring,
      expired,
    };
  }, [rows]);

  /** Registration · License · Tax: all company numbers in ONE column (brief p.3), first 3 then "+N". */
  const numbersOf = (r: Row) => {
    const list = (Array.isArray(r.registrations) ? r.registrations : [])
      .filter((x) => x?.value)
      .map((x) => ({ type: String(x.type || "").trim(), value: String(x.value) }));
    if (r.registration_number && !list.some((x) => x.value === r.registration_number)) list.unshift({ type: "REG", value: r.registration_number });
    if (r.tax_number && !list.some((x) => x.value === r.tax_number)) list.push({ type: "TRN", value: r.tax_number });
    return list;
  };
  async function toggleActive(r: Row) {
    const next = status(r) === "active" ? "suspended" : "active";
    const res = await fetch(`/api/erp/companies/${encodeURIComponent(r.id)}`, {
      method: "PATCH", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ companyStatus: next }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      window.alert(body?.error?.message || s.t("status_failed", "The status could not be changed."));
      return;
    }
    await load();
  }
  const expiryChip = (dd: number | null) =>
    dd === null ? null : dd < 0
      ? <span className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">{s.t("lic_expired", "Expired")}</span>
      : dd <= 30
        ? <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">{s.t("lic_in_days", "in")} {dd} {s.t("lic_days", "days")}</span>
        : <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">{s.t("lic_valid", "Valid")}</span>;

  const typeLabel = (r: Row) => (r.effective_company_type ? optionLabel(COMPANY_TYPES, r.effective_company_type, s.lang) : s.t("unclassified", "Unclassified"));
  const printRows = filtered.map((r, i) => ({
    sr: i + 1,
    code: r.company_code || "—",
    company: r.legal_name || r.name,
    type: typeLabel(r),
    owner: r.owner_name || "—",
    registration: r.registration_number || "—",
    trn: r.tax_number || "—",
    country: r.country_name || "—",
    expiry: r.license_expiry_date ? r.license_expiry_date.slice(0, 10) : "—",
    status: optionLabel(COMPANY_STATUS_OPTIONS, status(r), s.lang),
  }));

  const select = "h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900";

  return (
    <div dir={s.dir} className="space-y-4 font-sans text-slate-900 dark:text-slate-100">
      {/* KPI cards are replaced by the Company Setup dashboard cards (owner brief p.3) */}
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative w-full flex-1 sm:w-auto sm:min-w-[220px]">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            data-testid="registry-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={s.t("search_ph", "Search name, code, registration no., TRN, owner…")}
            className="h-9 w-full rounded-lg border border-slate-300 bg-white ps-8 pe-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        <select data-testid="filter-type" className={select} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="all">{s.t("all_types", "All Types")}</option>
          {COMPANY_TYPES.map((o) => (
            <option key={o.value} value={o.value}>{s.tGlobal(o.key, o.en)}</option>
          ))}
          <option value="unclassified">{s.t("unclassified", "Unclassified")}</option>
        </select>
        <select data-testid="filter-status" className={select} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">{s.t("all_status", "All Status")}</option>
          {COMPANY_STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{s.tGlobal(o.key, o.en)}</option>
          ))}
          <option value="expiring">{s.t("expiring_30", "Expiring within 30 days")}</option>
        </select>
        <select className={select} value={countryFilter} onChange={(e) => setCountryFilter(e.target.value)}>
          <option value="all">{s.t("all_countries", "All Countries")}</option>
          {countries.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <JournalPrintButton
          title={s.t("title", "Company Management Registry")}
          columns={[
            { key: "sr", label: "#", align: "center" },
            { key: "code", label: pl("Company Code") },
            { key: "company", label: pl("Company") },
            { key: "type", label: pl("Company Type") },
            { key: "owner", label: pl("Owner") },
            { key: "registration", label: pl("Registration No.") },
            { key: "trn", label: pl("TRN") },
            { key: "country", label: pl("Country") },
            { key: "expiry", label: pl("License Expiry") },
            { key: "status", label: pl("Status") },
          ]}
          rows={printRows}
          filters={[
            ...(q.trim() ? [{ label: s.tGlobal("common.search", "Search"), value: q.trim() }] : []),
            ...(typeFilter !== "all" ? [{ label: pl("Company Type"), value: typeFilter === "unclassified" ? s.t("unclassified", "Unclassified") : optionLabel(COMPANY_TYPES, typeFilter, s.lang) }] : []),
            ...(countryFilter !== "all" ? [{ label: pl("Country"), value: countryFilter }] : []),
          ]}
          orientation="landscape"
        />
        <button type="button" data-testid="registry-new" onClick={() => addSister()} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700">
          <Plus className="h-4 w-4" /> {s.t("new_company", "New Company")}
        </button>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table data-testid="company-registry-table" className="w-full min-w-[980px] text-xs">
          <thead className="bg-slate-50 text-slate-500 dark:bg-slate-950">
            <tr>
              {[
                s.t("col_company_serial", "Company / Serial"),
                s.t("company_type", "Company Type"),
                s.t("col_owner", "Owner"),
                s.t("col_numbers", "Registration · License · Tax"),
                s.t("col_country", "Country"),
                s.t("col_expiry", "License Expiry"),
                s.t("col_branches", "Branches"),
                s.t("col_times_used", "Times used"),
                s.t("col_used_in", "Used in"),
                s.t("col_status", "Status"),
                "",
              ].map((h) => (
                <Th key={h} className={cn("px-3 py-2.5 font-semibold", s.textStart)}>{h}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={11} className="px-3 py-8 text-center text-slate-500">
                  <Loader2 className="me-2 inline h-4 w-4 animate-spin" /> {s.t("loading", "Loading company registry...")}
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td colSpan={11} className="px-3 py-8 text-center text-rose-600">{error}</td>
              </tr>
            ) : pageRows.length === 0 ? (
              <tr>
                <td colSpan={11} className="px-3 py-8 text-center text-slate-500">{s.t("no_results", "No company accounts found matching your filters.")}</td>
              </tr>
            ) : (
              pageRows.map((r) => {
                const dd = daysTo(r.license_expiry_date);
                return (
                  <tr key={r.id} data-testid="company-row" className="border-t border-slate-100 hover:bg-slate-50/70 dark:border-slate-800 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2">
                      <button type="button" onClick={() => open360(r.id)} className="text-start font-semibold text-blue-700 hover:underline dark:text-blue-300">
                        {r.legal_name || r.name}
                      </button>
                      <div className="font-mono text-[10px] text-slate-400">{r.company_code ? `${s.t("serial", "Serial")} ${r.company_code}` : s.t("no_serial", "No serial yet")}</div>
                    </td>
                    <td className="px-3 py-2"><span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", r.effective_company_type === "internal" ? "bg-blue-50 text-blue-700" : "bg-violet-50 text-violet-700")}>{typeLabel(r)}</span></td>
                    <td className="px-3 py-2">
                      {r.effective_company_type === "internal" ? <span className="text-slate-500">{s.t("own_company", "Own company")}</span> : r.owner_name ? (
                        <span className="flex items-center gap-1.5">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[10px] font-bold text-emerald-700">{r.owner_name.slice(0, 1).toUpperCase()}</span>
                          <span><span className="block font-semibold">{r.owner_name}</span>{r.owner_code && <span className="block font-mono text-[10px] text-slate-400">{r.owner_code}</span>}</span>
                        </span>
                      ) : <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-600 dark:bg-red-950/40 dark:text-red-400">{s.t("owner_missing", "Owner missing")}</span>}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">
                      {(() => {
                        const nums = numbersOf(r);
                        if (!nums.length) return "—";
                        return (
                          <>
                            {nums.slice(0, 3).map((n, i) => <div key={i}><span className="me-1 text-[9px] text-slate-400">{n.type}</span>{n.value}</div>)}
                            {nums.length > 3 && <button type="button" onClick={() => setMoreNumbers(r)} className="text-[10px] font-bold text-blue-700">+{nums.length - 3} · {s.t("view", "View")}</button>}
                          </>
                        );
                      })()}
                    </td>
                    <td className="px-3 py-2">{r.country_name ? <>📍 {r.country_name}</> : "—"}</td>
                    <td className="px-3 py-2">
                      {r.license_expiry_date ? <div className="space-y-0.5"><div>{r.license_expiry_date.slice(0, 10)}</div>{expiryChip(dd)}</div> : "—"}
                    </td>
                    <td className="px-3 py-2 text-center"><span className="rounded-full bg-blue-50 px-2 font-bold text-blue-700">{usage?.[r.id]?.branches ?? 0}</span></td>
                    <td className="px-3 py-2 text-center">
                      <button type="button" onClick={() => onWhereUsed?.(r.id)} className="rounded-full bg-blue-50 px-2 font-bold text-blue-700">{usage?.[r.id]?.total ?? 0}</button>
                    </td>
                    <td className="px-3 py-2">
                      {(() => {
                        const forms = (usage?.[r.id]?.forms ?? []).filter((f) => f.n > 0);
                        if (!forms.length) return <span className="text-slate-300">—</span>;
                        return (
                          <div className="flex flex-wrap gap-1">
                            {forms.slice(0, 2).map((f) => <span key={f.label} className="rounded-md bg-blue-50 px-1.5 text-[10px] text-blue-700">{f.label} {f.n}</span>)}
                            {forms.length > 2 && <button type="button" onClick={() => onWhereUsed?.(r.id)} className="rounded-md border border-blue-200 px-1.5 text-[10px] font-bold text-blue-700">+{forms.length - 2} · {s.t("view", "View")}</button>}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-3 py-2">
                      <span className={cn("rounded px-1.5 py-0.5 font-semibold ring-1 ring-inset", STATUS_TONE[status(r)] ?? STATUS_TONE.active)}>
                        {optionLabel(COMPANY_STATUS_OPTIONS, status(r), s.lang)}
                      </span>
                    </td>
                    <td className="relative px-3 py-2">
                      <div className="flex items-center gap-1">
                        <button type="button" data-testid="row-menu" title={s.t("tip_actions", "Actions")} onClick={() => setMenuId(menuId === r.id ? null : r.id)} className="rounded-md border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
                          <MoreVertical className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {menuId === r.id && (
                        <>
                          <div className="fixed inset-0 z-40" onClick={() => setMenuId(null)} />
                          <div className="absolute end-3 top-10 z-50 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                            {([
                              ["row-360", <Eye key="i" className="h-4 w-4 text-blue-600" />, s.t("menu_view", "View company profile"), () => open360(r.id)],
                              ["row-edit", <PencilLine key="i" className="h-4 w-4" />, s.t("menu_edit", "Edit company"), () => edit(r.id)],
                              ["row-used", <Building2 key="i" className="h-4 w-4 text-teal-600" />, s.t("menu_where_used", "Where it is used"), () => (onWhereUsed ? onWhereUsed(r.id) : open360(r.id))],
                              ["row-print", <Building2 key="i" className="h-4 w-4 text-slate-500" />, s.t("menu_print", "Print profile"), () => (onPrint ? onPrint(r.id) : open360(r.id))],
                              ["row-toggle", <AlertTriangle key="i" className="h-4 w-4 text-amber-600" />, status(r) === "active" ? s.t("menu_deactivate", "Deactivate") : s.t("menu_activate", "Activate"), () => void toggleActive(r)],
                            ] as const).map(([tid, icon, label, fn]) => (
                              <button key={tid} type="button" data-testid={tid} onClick={() => { setMenuId(null); fn(); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                                {icon} {label}
                              </button>
                            ))}
                            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                            {r.effective_company_type === "customer" && r.owner_person_id && (
                              <button type="button" onClick={() => { setMenuId(null); addSister(r.owner_person_id ?? undefined); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40">
                                <Plus className="h-4 w-4" /> {s.t("add_sister", "Add Sister Company")}
                              </button>
                            )}
                            <button type="button" onClick={() => { setMenuId(null); setHandoff(r); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
                              <Send className="h-4 w-4 text-indigo-600" /> {s.tGlobal("tc.handover_task", "Handover / Delegate Task to User")}
                            </button>
                            <button type="button" data-testid="row-delete" onClick={() => { setMenuId(null); void remove(r); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40">
                              <Trash2 className="h-4 w-4" /> {s.t("delete", "Delete")}
                            </button>
                          </div>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          {s.t("showing", "Showing")} {filtered.length ? (page - 1) * PAGE + 1 : 0} {s.t("to", "to")} {Math.min(page * PAGE, filtered.length)} {s.t("of", "of")} {filtered.length} {s.t("entries", "entries")}
        </span>
        <div className="flex gap-1">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40 dark:border-slate-700">‹</button>
          <span className="px-2 py-1 tabular-nums">{page} / {pages}</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-slate-300 px-2.5 py-1 disabled:opacity-40 dark:border-slate-700">›</button>
        </div>
      </div>

      {moreNumbers && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setMoreNumbers(null)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-xl dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 text-sm font-bold">{moreNumbers.legal_name || moreNumbers.name}</div>
            {numbersOf(moreNumbers).map((n, i) => (
              <div key={i} className="flex justify-between border-t border-slate-100 py-1.5 text-xs dark:border-slate-800"><span className="text-slate-500">{n.type || "—"}</span><span className="font-mono font-semibold">{n.value}</span></div>
            ))}
            <button type="button" onClick={() => setMoreNumbers(null)} className="mt-3 w-full rounded-lg border border-slate-200 py-1.5 text-xs font-bold dark:border-slate-700">{s.t("close", "Close")}</button>
          </div>
        </div>
      )}

      {handoff && (
        <TaskHandoverModal
          open={Boolean(handoff)}
          onClose={() => setHandoff(null)}
          orderReference={handoff.legal_name || handoff.name}
          sourceTable="companies"
          sourceId={handoff.id}
          targetUrl={`/dashboard/settings/company-setup?view=360&companyId=${handoff.id}`}
          defaultTask={s.tGlobal("tc.please_complete_work", "Please review and complete assigned work.")}
          sourceCountryId={handoff.country_id}
          sourceCountryBranchId={null}
          sourceCityBranchId={null}
          domain="business"
          customerPartyName={handoff.legal_name || handoff.name}
          onSuccess={() => setHandoff(null)}
          lang={s.lang}
        />
      )}
    </div>
  );
}
