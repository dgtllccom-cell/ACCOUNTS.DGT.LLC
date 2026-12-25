"use client";
import { DEMO_CARD_COLORS, DemoBigFigure, DemoCard, DemoCards, DemoTopBar } from "@/components/design/demo-kit";
import { DemoListPanel } from "@/features/settings/components/demo-list-helpers";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Eye, PencilLine, Trash2, Plus, Search, Loader2, Printer, Users, ListChecks, CheckCircle2, XCircle } from "lucide-react";
import { apiGet, apiDelete } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Th } from "@/components/ui/translated-th";
import { UniversalReportModal } from "@/components/ui/universal-report-modal";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";

type ContactTypeRecord = {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
};

export function ContactTypeRegistry() {
  const router = useRouter();
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const [types, setTypes] = useState<ContactTypeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "Active" | "Inactive">("all");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(50);
  const [summary, setSummary] = useState({ total: 0, active: 0, inactive: 0 });
  const [showReport, setShowReport] = useState(false);

  async function loadTypes() {
    setLoading(true);
    try {
      const res = await apiGet<{ contactTypes: ContactTypeRecord[]; summary: typeof summary }>(
        `/api/erp/contact-types?limit=500&status=${statusFilter === "all" ? "" : statusFilter}`
      );
      setTypes(res.contactTypes || []);
      setSummary(res.summary || { total: 0, active: 0, inactive: 0 });
    } catch (err) {
      console.error("Failed to load contact types:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTypes();
  }, [statusFilter]);

  const filtered = useMemo(() => {
    const q = searchQuery.toLowerCase();
    if (!q) return types;
    return types.filter((t) => t.name.toLowerCase().includes(q) || t.code.toLowerCase().includes(q));
  }, [searchQuery, types]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  async function handleDelete(id: string) {
    if (!window.confirm(tt("common.delete", "Delete") + "?")) return;
    try {
      await apiDelete(`/api/erp/contact-types/${id}`);
      loadTypes();
    } catch (err: any) {
      alert(`Failed to delete: ${err.message}`);
    }
  }

  return (
    <>
    <div className="space-y-4" dir={isRtl ? "rtl" : "ltr"}>
    <DemoTopBar
      icon={<Users />}
      title={tt("ct.title", "Contact Types")}
      below={
        <div className="flex w-full flex-wrap items-center gap-2 [&_input]:bg-white [&_input]:text-slate-900 [&_select]:bg-white [&_select]:text-slate-900">
          <p className="m-0 w-full text-xs font-medium text-indigo-100">{tt("ct.subtitle", "Manage contact type categories")}</p>
          <Input
            className="h-9"
            placeholder={tt("common.search", "Search by name or code...")}
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-9 shrink-0 rounded-md border px-3 text-sm"
          >
            <option value="all">{tt("common.all", "All")}</option>
            <option value="Active">{tt("common.active", "Active")}</option>
            <option value="Inactive">{tt("common.inactive", "Inactive")}</option>
          </select>
        </div>
      }
    >
          <Button variant="outline" className="text-slate-900" onClick={() => setShowReport(true)}>
            <Printer className="w-4 h-4 mr-1" /> {tt("common.print", "Print")}
          </Button>
          <Button onClick={() => router.push("/dashboard/settings/contact-type/new")} className="bg-blue-600 text-white shadow-sm hover:bg-blue-700">
            <Plus className="w-4 h-4 mr-1" /> {tt("ct.new", "New Type")}
          </Button>
    </DemoTopBar>
    <DemoCards>
      <DemoCard color={DEMO_CARD_COLORS[0]} icon={<ListChecks />} title={tt("common.total", "Total").toUpperCase()}>
        <DemoBigFigure value={summary.total} />
      </DemoCard>
      <DemoCard color={DEMO_CARD_COLORS[1]} icon={<CheckCircle2 />} title={tt("common.active", "Active").toUpperCase()}>
        <DemoBigFigure value={summary.active} />
      </DemoCard>
      <DemoCard color={DEMO_CARD_COLORS[2]} icon={<XCircle />} title={tt("common.inactive", "Inactive").toUpperCase()}>
        <DemoBigFigure value={summary.inactive} />
      </DemoCard>
    </DemoCards>

        {loading ? (
          <div className="p-8 text-center">
            <Loader2 className="w-6 h-6 animate-spin mx-auto" />
          </div>
        ) : (
          <DemoListPanel title={tt("ct.title", "Contact Types")}>
            <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b">
                  <Th className="p-3">#</Th>
                  <Th className="p-3 text-left">{tt("common.code", "Code")}</Th>
                  <Th className="p-3 text-left">{tt("common.name", "Name")}</Th>
                  <Th className="p-3 text-left">{tt("common.category", "Category")}</Th>
                  <Th className="p-3 text-center">{tt("common.status", "Status")}</Th>
                  <Th className="p-3 text-center">{tt("common.actions", "Actions")}</Th>
                </tr>
              </thead>
              <tbody>
                {paginated.map((type, idx) => (
                  <tr key={type.id} className="border-b hover:bg-slate-50">
                    <td className="p-3">{(page - 1) * pageSize + idx + 1}</td>
                    <td className="p-3 font-mono text-xs">{type.code}</td>
                    <td className="p-3 font-semibold">{type.name}</td>
                    <td className="p-3 text-slate-600">{type.category}</td>
                    <td className="p-3 text-center">
                      <span
                        className={cn(
                          "px-2 py-1 rounded text-xs font-semibold",
                          type.is_active ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                        )}
                      >
                        {type.is_active ? tt("common.active", "Active") : tt("common.inactive", "Inactive")}
                      </span>
                    </td>
                    <td className="p-3 text-center">
                      <div className="flex gap-1 justify-center">
                        <button
                          onClick={() => router.push(`/dashboard/settings/contact-type/${type.id}/edit`)}
                          className="p-1 hover:bg-blue-100 rounded"
                        >
                          <PencilLine className="w-4 h-4 text-blue-600" />
                        </button>
                        <button
                          onClick={() => handleDelete(type.id)}
                          className="p-1 hover:bg-red-100 rounded"
                        >
                          <Trash2 className="w-4 h-4 text-red-600" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </DemoListPanel>
        )}
    </div>

    <UniversalReportModal
      isOpen={showReport}
      onClose={() => setShowReport(false)}
      title={tt("ct.report_title", "Contact Type Report")}
      subtitle={tt("ct.report_subtitle", "Master Contact Type Classification Registry")}
      exportFileName="contact_types_report"
      filters={[
        { label: tt("common.search", "Search"), value: searchQuery || tt("common.all", "All") },
        { label: tt("common.status", "Status"), value: statusFilter === "all" ? tt("common.all", "All") : statusFilter }
      ]}
      columns={[
        { key: "code", label: tt("common.code", "Code") },
        { key: "name", label: tt("ct.col_name", "Contact Type Name") },
        { key: "category", label: tt("common.category", "Category") },
        { key: "description", label: tt("common.description", "Description") },
        { key: "status", label: tt("common.status", "Status"), align: "center" }
      ]}
      data={filtered.map(t => ({
        code: t.code || "-",
        name: t.name,
        category: t.category || "-",
        description: t.description || "-",
        status: t.is_active ? tt("common.active", "Active") : tt("common.inactive", "Inactive")
      }))}
    />
    </>
  );
}
