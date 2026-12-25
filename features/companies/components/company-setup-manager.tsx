"use client";
import { DemoTopBar, demoGhostBtn, demoNewBtn, demoWhiteBtn } from "@/components/design/demo-kit";

/**
 * Company Setup — the ONE Company Master home (route /dashboard/settings/company-setup):
 *   ?                      → Company Registry
 *   ?action=new            → New company (Manual or Scan/Upload via Document Intelligence)
 *   ?companyId=<id>        → Edit company
 *   ?view=360&companyId=   → Company 360
 */

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTopBarSlots } from "@/components/layout/use-top-bar-slots";
import { useRouter, useSearchParams } from "next/navigation";
import type { Route } from "next";
import { Building2, Plus, Table2 } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { CompanyRegistry } from "@/features/companies/components/company-registry";
import { CompanyIncorporationForm } from "@/features/companies/components/company-incorporation-form";
import { Company360Panel } from "@/features/companies/components/company-360-panel";
import { CompanySetupDashboard } from "@/features/companies/components/company-setup-dashboard";
import { EntryMethodSelector } from "@/features/document-intelligence/components/entry-method-selector";
import { cn } from "@/lib/utils";

interface CompanySetupManagerProps {
  initialCompanyId?: string;
  initialAction?: string;
  lang?: string;
}

type View = "table" | "form" | "360";

export function CompanySetupManager({ initialCompanyId, initialAction, lang: initialLang }: CompanySetupManagerProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const s = useErpScreen("csm", initialLang);

  const queryAction = searchParams?.get("action") || initialAction;
  const queryCompanyId = searchParams?.get("companyId") || initialCompanyId;
  const queryView = searchParams?.get("view");

  const initialView: View = queryView === "360" && queryCompanyId ? "360" : queryAction === "new" || queryCompanyId ? "form" : "table";
  const [view, setView] = useState<View>(initialView);
  const [companyId, setCompanyId] = useState<string | undefined>(queryCompanyId || undefined);
  const [ownerId, setOwnerId] = useState<string | undefined>(undefined);
  const [formKey, setFormKey] = useState(0);

  useEffect(() => {
    if (queryView === "360" && queryCompanyId) {
      setCompanyId(queryCompanyId);
      setView("360");
    } else if (queryCompanyId) {
      setCompanyId(queryCompanyId);
      setView("form");
    } else if (queryAction === "new") {
      setCompanyId(undefined);
      setView("form");
    }
  }, [queryCompanyId, queryAction, queryView]);

  const go = (qs: string) => router.replace(`/dashboard/settings/company-setup${qs}` as Route);
  const toTable = () => {
    setCompanyId(undefined);
    setOwnerId(undefined);
    setView("table");
    go("");
  };
  const toNew = (owner?: string) => {
    setCompanyId(undefined);
    setOwnerId(owner);
    setFormKey((k) => k + 1);
    setView("form");
  };
  const toEdit = (id: string) => {
    setCompanyId(id);
    setOwnerId(undefined);
    setFormKey((k) => k + 1);
    setView("form");
    go(`?companyId=${id}`);
  };
  const to360 = (id: string) => {
    setCompanyId(id);
    setView("360");
    go(`?view=360&companyId=${id}`);
  };

  const slots = useTopBarSlots();
  const navButtons = (compact: boolean) => (
    <>
      <button
        type="button"
        data-testid="csm-directory"
        onClick={toTable}
        className={!compact ? (view === "table" ? demoWhiteBtn : demoGhostBtn) : cn(
          "inline-flex items-center gap-1.5 rounded-lg border font-bold",
          "h-7 px-2.5 text-[11px]",
          view === "table" ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300" : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
        )}
      >
        <Table2 className={compact ? "h-3.5 w-3.5 text-blue-600" : "h-4 w-4 text-blue-600"} /> {s.t("directory", "Registered Companies Directory")}
      </button>
      <button
        type="button"
        data-testid="csm-new"
        onClick={() => toNew()}
        className={compact ? "inline-flex items-center gap-1.5 bg-blue-600 font-bold text-white hover:bg-blue-700 h-7 rounded-lg px-2.5 text-[11px]" : demoNewBtn}
      >
        <Plus className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} /> {s.t("register_new", "Register New Company")}
      </button>
    </>
  );

  return (
    <div dir={s.dir} className="w-full space-y-4 font-sans">
      {/* Owner 06-Dec-2026: no separate "Company Setup" strip — Directory / Register New sit in the ERP top bar (Back … ✕). */}
      {slots.actions ? (
        createPortal(<div className="order-2 flex flex-wrap items-center gap-1.5">{navButtons(true)}</div>, slots.actions)
      ) : (
        <DemoTopBar
          testId="company-setup-top"
          icon={<Building2 />}
          title={s.t("title", "Company Setup")}
          below={<p className="m-0 text-xs font-medium text-indigo-100">{s.t("subtitle", "Company Master — legal companies of customers and our own registered entities.")}</p>}
        >
          {navButtons(false)}
        </DemoTopBar>
      )}

      {view === "table" && <CompanySetupDashboard lang={s.lang} companiesTab={({ usage, showWhereUsed }) => <CompanyRegistry onRegisterNew={toNew} onEditCompany={toEdit} onOpen360={to360} usage={usage} onWhereUsed={showWhereUsed} />} />}

      {view === "360" && companyId && <div data-testid="c360-a4-frame" className="mx-auto w-full max-w-[210mm]"><Company360Panel key={companyId} companyId={companyId} onEdit={toEdit} onAddSister={toNew} onClose={toTable} topBar={slots} /></div>}

      {view === "form" && (
        <EntryMethodSelector targetModule="companies" domain="business" lang={s.lang} skipGate={Boolean(companyId)}>
          <CompanyIncorporationForm
            key={formKey}
            mode="embedded"
            initialCompanyId={companyId}
            initialOwnerPersonId={ownerId}
            onClose={toTable}
            onSave={(d) => {
              if (d.id) to360(d.id);
            }}
          />
        </EntryMethodSelector>
      )}
    </div>
  );
}
