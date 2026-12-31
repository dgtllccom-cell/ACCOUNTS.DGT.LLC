"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CheckSquare, RefreshCw, Printer, Plus, Eye, Search, AlertTriangle, Clock,
  ListChecks, ShieldCheck, Bell, X
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { openScopedGenericReport, type GenericReportColumn } from "@/lib/reports/open-scoped-report";
import {
  STATUS_ORDER, fmtDate, fmtDateTime, priorityTone, statusTone,
  type TaskListItem, type TaskStatus,
} from "../lib/shared";
import { TaskDetailModal } from "./task-detail-modal";
import { AssignTaskForm } from "./assign-task-form";

import { DemoTopBar, demoGhostBtn, demoInput, demoSelect } from "@/components/design/demo-kit";
import { FullLineTable, SmallCards, own, text } from "@/components/design/full-line-table";
type Scope = "my" | "team" | "overdue" | "completed";

export function UserTasksView({ scope, lang: langProp, autoAssign = false }: { scope: Scope; lang?: string; autoAssign?: boolean }) {
  const s = useErpScreen("utask", langProp);
  const erpScope = useErpScope();

  const [rows, setRows] = useState<TaskListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [canManage, setCanManage] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | TaskStatus>("all");
  const [priorityFilter, setPriorityFilter] = useState<"all" | string>("all");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [showAssign, setShowAssign] = useState(autoAssign);
  const [summary, setSummary] = useState<any>(null);
  const [showNotif, setShowNotif] = useState(false);

  const [portalNode, setPortalNode] = useState<HTMLElement | null>(null);
  useEffect(() => { setPortalNode(document.getElementById("erp-page-actions-slot")); }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ scope });
      if (statusFilter !== "all") qs.set("status", statusFilter);
      if (priorityFilter !== "all") qs.set("priority", priorityFilter);
      if (search.trim()) qs.set("q", search.trim());
      const [lr, sr] = await Promise.all([
        fetch(`/api/erp/user-tasks?${qs.toString()}`, { credentials: "include" }),
        fetch(`/api/erp/user-tasks/summary`, { credentials: "include" }),
      ]);
      const lj = await lr.json();
      const sj = await sr.json();
      if (lj.ok) { setRows(lj.data.rows || []); setCanManage(Boolean(lj.data.canManage)); }
      if (sj.ok) setSummary(sj.data);
    } catch {
      /* keep last */
    } finally {
      setLoading(false);
    }
  }, [scope, statusFilter, priorityFilter, search]);

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [scope, statusFilter, priorityFilter]);

  const titleKey =
    scope === "team" ? "team_tasks" : scope === "overdue" ? "overdue" : scope === "completed" ? "completed" : "my_tasks";
  const titleFallback =
    scope === "team" ? "Team Tasks" : scope === "overdue" ? "Overdue Tasks" : scope === "completed" ? "Completed / Verified" : "My Tasks";

  const tiles = useMemo(() => {
    const total = rows.length;
    const overdue = rows.filter((r) => r.is_overdue).length;
    const inprog = rows.filter((r) => r.status === "in_progress").length;
    const done = rows.filter((r) => r.status === "completed" || r.status === "verified").length;
    return [
      { key: "k_assigned", fallback: "Assigned", value: total, icon: ListChecks, accent: "border-t-indigo-500", tone: "text-indigo-600" },
      { key: "k_in_progress", fallback: "In Progress", value: inprog, icon: Clock, accent: "border-t-sky-500", tone: "text-sky-600" },
      { key: "k_overdue", fallback: "Overdue", value: overdue, icon: AlertTriangle, accent: "border-t-rose-500", tone: "text-rose-600" },
      { key: "k_completed", fallback: "Completed", value: done, icon: CheckSquare, accent: "border-t-emerald-500", tone: "text-emerald-600" },
      {
        key: "k_awaiting_verify", fallback: "Awaiting Your Verification",
        value: summary?.awaitingMyVerification ?? 0, icon: ShieldCheck, accent: "border-t-amber-500", tone: "text-amber-600",
      },
    ];
  }, [rows, summary]);

  function printRegister() {
    const columns: GenericReportColumn[] = [
      { key: (r: any) => r.task_no || r.id?.slice(0, 8), label: s.t("col_task_no", "Task No") },
      { key: (r: any) => r.title, label: s.t("col_task", "Task") },
      { key: (r: any) => r.assignee_name || "", label: s.t("col_assignee", "Assignee") },
      { key: (r: any) => s.t(`pr_${r.priority}`, r.priority), label: s.t("col_priority", "Priority"), align: "center" },
      { key: (r: any) => fmtDate(r.due_at), label: s.t("col_due", "Due"), align: "center" },
      { key: (r: any) => s.t(`st_${r.status}`, r.status), label: s.t("col_status", "Status"), align: "center" },
      { key: (r: any) => r.country_name || "", label: s.t("col_country", "Country") },
      { key: (r: any) => r.city_branch_name || r.country_branch_name || "", label: s.t("col_branch", "Branch") },
    ];
    void openScopedGenericReport({
      title: s.t(titleKey, titleFallback),
      subtitle: s.t("subtitle", "User Tasks"),
      lang: s.lang,
      columns,
      rows: rows as unknown as Record<string, unknown>[],
      orientation: "landscape",
      countryId: erpScope.lockedCountryId,
      countryBranchId: erpScope.lockedCountryBranchId,
      cityBranchId: erpScope.lockedCityBranchId,
      countryName: erpScope.countryName,
      branchName: erpScope.branchDisplayName,
      printedBy: erpScope.userName,
      filters: [
        { label: s.t("col_status", "Status"), value: statusFilter === "all" ? s.t("filter_all", "All") : s.t(`st_${statusFilter}`, statusFilter) },
        ...(search ? [{ label: "Search", value: search }] : []),
        { label: "Records", value: String(rows.length) },
      ],
      summary: {
        [s.t("k_assigned", "Assigned")]: String(rows.length),
        [s.t("k_overdue", "Overdue")]: String(rows.filter((r) => r.is_overdue).length),
        [s.t("k_completed", "Completed")]: String(rows.filter((r) => r.status === "completed" || r.status === "verified").length),
      },
    });
  }

  async function markAllRead() {
    await fetch(`/api/erp/user-tasks/notifications`, { method: "POST", headers: { "content-type": "application/json" }, credentials: "include", body: "{}" });
    await load();
  }

  const showAssignBtn = canManage && (scope === "team" || scope === "my");

  return (
    <div dir={s.dir} className="min-h-screen bg-slate-50 p-4 text-sm font-sans md:p-6 dark:bg-slate-950">
      <div className="print:hidden space-y-4">
        {portalNode && createPortal(
          <div className="flex items-center gap-2">
            <span className="me-1 hidden items-center gap-1.5 text-xs font-semibold text-slate-500 sm:flex">
              <CheckSquare className="h-3.5 w-3.5" /> {s.t(titleKey, titleFallback)}
            </span>
            <button
              onClick={() => setShowNotif(true)}
              className="relative inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <Bell className="h-3.5 w-3.5" />
              {(summary?.unread ?? 0) > 0 && (
                <span className="absolute -end-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-bold text-white leading-none whitespace-nowrap">
                  {summary.unread > 99 ? "99+" : summary.unread}
                </span>
              )}
            </button>
            <Button size="sm" variant="outline" onClick={load} className="h-7">
              <RefreshCw className="h-3.5 w-3.5" /> <span className="hidden sm:inline">{s.t("refresh", "Refresh")}</span>
            </Button>
            <Button size="sm" onClick={printRegister} className="h-7 bg-blue-600 text-white hover:bg-blue-700">
              <Printer className="h-3.5 w-3.5" /> <span className="hidden sm:inline">{s.t("print_report", "Print Report")}</span>
            </Button>
            {showAssignBtn && (
              <Button size="sm" onClick={() => setShowAssign(true)} className="h-7 bg-indigo-600 text-white hover:bg-indigo-700">
                <Plus className="h-3.5 w-3.5" /> <span className="hidden sm:inline">{s.t("assign_task", "Assign Task")}</span>
              </Button>
            )}
          </div>,
          portalNode
        )}

        <DemoTopBar icon={<ListChecks />} title={s.t(titleKey, titleFallback)}>
          <label className="relative block w-full sm:w-64"><Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" aria-hidden />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()} aria-label={s.t("search_ph", "Search title, task no, reference…")} placeholder={s.t("search_ph", "Search title, task no, reference…")} className={`${demoInput} w-full ps-8`} /></label>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} aria-label={s.t("col_status", "Status")} className={demoSelect}>
            {(["all", "open", ...STATUS_ORDER] as const).map((st) => <option key={st} value={st}>{st === "all" ? s.t("filter_all", "All") : st === "open" ? s.t("filter_open", "Open / Active") : s.t(`st_${st}`, st)}</option>)}
          </select>
          {statusFilter !== "all" || priorityFilter !== "all" || search ? <button type="button" onClick={() => { setStatusFilter("all"); setPriorityFilter("all"); setSearch(""); }} className={demoGhostBtn}><X className="h-3.5 w-3.5" aria-hidden />{s.t("clear_filters", "Clear Filters")}</button> : null}
        </DemoTopBar>

        <SmallCards cards={[tiles.slice(0, 2), tiles.slice(2, 4), tiles.slice(4)].map(([first, ...more]) => ({ title: s.t(first.key, first.fallback), value: first.value, rows: more.map((x): [string, number] => [s.t(x.key, x.fallback), x.value]) }))} />

        <FullLineTable storageKey="report:user-tasks" title={s.t(titleKey, titleFallback)} count={rows.length} testId="user-tasks-table"
          empty={loading ? "…" : statusFilter !== "all" || search ? s.t("empty_filtered", "No tasks match the selected filters.") : scope === "my" ? s.t("empty_my", "You have no assigned tasks right now.") : s.t("empty", "No tasks yet.")}
          columns={[
            { key: "task", label: s.t("col_task", "Task"), w: 24 }, { key: "assignee", label: s.t("col_assignee", "Assignee"), w: 13 }, { key: "priority", label: s.t("col_priority", "Priority"), w: 9 }, { key: "due", label: s.t("col_due", "Due"), w: 10 },
            { key: "status", label: s.t("col_status", "Status"), w: 11 }, { key: "module", label: s.t("col_module", "Module"), w: 13 }, { key: "branch", label: s.t("col_branch", "Branch"), w: 14 },
          ]}
          rows={loading ? [] : rows.map((r) => ({ id: r.id, bg: r.unread_count > 0 ? "#eef2ff" : undefined, cells: [
            [{ t: r.title, bold: true, open: true }, { t: r.task_no || "", muted: true }], text(r.assignee_name), own(<span className={`inline-flex rounded-md px-2 py-0.5 font-semibold ${priorityTone(r.priority)}`}>{s.t(`pr_${r.priority}`, r.priority)}</span>),
            [{ t: fmtDate(r.due_at), bold: r.is_overdue, tone: r.is_overdue ? "red" as const : undefined }], own(<span className={`inline-flex rounded-md px-2 py-0.5 font-semibold ring-1 ${statusTone(r.status)}`}>{s.t(`st_${r.status}`, r.status)}</span>),
            text(r.related_module ? s.t(`mod_${r.related_module}`, r.related_module.replace(/_/g, " ")) : ""), text(r.city_branch_name || r.country_branch_name || r.country_name),
          ] }))}
          onOpen={(r) => setOpenId(r.id ?? null)}
          actions={(r) => <button type="button" aria-label={s.tGlobal("common.view", "View")} onClick={() => setOpenId(r.id ?? null)} className="inline-grid h-7 w-7 place-items-center rounded-[7px] border border-[#8fa0b8] bg-white text-[#1b2660] hover:bg-[#e4e9fb]"><Eye className="h-4 w-4" aria-hidden /></button>} />
      </div>

      {openId && (
        <TaskDetailModal
          taskId={openId}
          s={s}
          onClose={() => { setOpenId(null); load(); }}
          onChanged={load}
        />
      )}
      {showAssign && (
        <AssignTaskForm
          s={s}
          onClose={() => setShowAssign(false)}
          onCreated={() => { setShowAssign(false); load(); }}
        />
      )}
      {showNotif && (
        <NotificationsPanel s={s} summary={summary} onClose={() => setShowNotif(false)} onMarkAll={markAllRead} onOpenTask={(id) => { setShowNotif(false); setOpenId(id); }} />
      )}
    </div>
  );
}

function NotificationsPanel({
  s, summary, onClose, onMarkAll, onOpenTask,
}: {
  s: ReturnType<typeof useErpScreen>;
  summary: any;
  onClose: () => void;
  onMarkAll: () => void;
  onOpenTask: (id: string) => void;
}) {
  const items: any[] = summary?.notifications ?? [];
  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-black/20" onClick={onClose}>
      <div dir={s.dir} className="h-full w-full max-w-sm overflow-y-auto bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-2">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-700"><Bell className="h-4 w-4" /> {s.t("notif_title", "Task Notifications")}</h2>
          <button onClick={onClose} aria-label={s.tGlobal("common.close", "Close")} className="rounded p-1 text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        <button onClick={onMarkAll} className="mb-2 text-[11px] font-semibold text-indigo-600 hover:underline">{s.t("mark_all_read", "Mark all read")}</button>
        <ul className="divide-y divide-slate-100">
          {items.length === 0 && <li className="py-6 text-center text-xs text-slate-400">{s.t("empty", "No tasks yet.")}</li>}
          {items.map((n) => (
            <li key={n.id}>
              <button onClick={() => onOpenTask(n.task_id)} className={`block w-full px-1 py-2 text-start ${n.is_read ? "opacity-60" : ""}`}>
                <div className="flex items-center gap-1.5">
                  {!n.is_read && <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />}
                  <span className="text-xs font-semibold text-slate-700">{s.t(`ev_${n.kind}`, n.kind)}</span>
                  <span className="ms-auto text-[11px] text-slate-400">{fmtDateTime(n.created_at)}</span>
                </div>
                <p className="break-words text-xs text-slate-500">{n.title} · {n.task_no}</p>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
