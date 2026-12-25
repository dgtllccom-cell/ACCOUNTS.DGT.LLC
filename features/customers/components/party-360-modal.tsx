"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import {
  Building2,
  Briefcase,
  Landmark,
  UserCheck,
  Phone,
  Mail,
  MapPin,
  ExternalLink,
  X,
  Plus,
  FileSpreadsheet,
  CheckCircle2,
  Calendar,
  Layers,
  Warehouse,
  Truck,
  ShieldCheck,
  Printer,
  BookOpen
} from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { localizeName } from "@/lib/i18n/transliteration";
import { translateValue } from "@/lib/i18n/table-values";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import type { PartyAffiliationSummary } from "@/lib/services/party-360-service";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { openCompany360Report } from "@/lib/reports/open-company-360-report-window";

export type Party360ModalProps = {
  customerId?: string;
  name?: string;
  /** Name already resolved for the selected language by the caller (lib/i18n/customer-name.ts). */
  displayName?: string;
  employeeId?: string;
  lang?: SupportedLanguage;
  onClose: () => void;
};

export function Party360Modal({
  customerId,
  name,
  displayName: displayNameProp,
  employeeId,
  lang: langProp = "en",
  onClose
}: Party360ModalProps) {
  const router = useRouter();
  const lang = useActiveLanguage(langProp);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<PartyAffiliationSummary | null>(null);
  const [activeTab, setActiveTab] = useState<"all" | "companies" | "employees" | "banks" | "warehouses" | "trucks" | "clearingAgents" | "accounts">("all");

  useEffect(() => {
    let isMounted = true;
    (async () => {
      setLoading(true);
      try {
        const queryParams = new URLSearchParams();
        if (customerId) queryParams.set("customerId", customerId);
        if (name) queryParams.set("name", name);
        if (employeeId) queryParams.set("employeeId", employeeId);
        queryParams.set("lang", lang);

        const res = await apiGet<{ summary: PartyAffiliationSummary }>(
          `/api/erp/parties/360-summary?${queryParams.toString()}`
        );
        if (isMounted && res?.summary) {
          setSummary(res.summary);
        }
      } catch (err) {
        console.error("Failed to load Party 360 summary:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [customerId, name, employeeId, lang]);

  // The saved (legal) name is never re-spelled: an authorized translation in the selected language, otherwise the saved name.
  const displayName = displayNameProp || summary?.customerDisplayName || summary?.customerName || name || t(lang, "p360.title_fallback", "Party 360");
  const urduName = displayName;
  const fatherName = summary?.fatherName || null;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 p-3 sm:p-5 backdrop-blur-xs font-sans">
      <div className="relative w-full max-w-4xl max-h-[92vh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Modal Top Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 px-6 py-4 bg-slate-50/70 dark:bg-slate-950/50">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-indigo-600 to-blue-500 text-white shadow-md">
              <Layers className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  {t(lang, "p360.erp_links_title", "Person Master — ERP Links & Registration Details")}
                </span>
                {summary?.customerCode && (
                  <span className="rounded-md bg-indigo-100 dark:bg-indigo-950/60 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                    {summary.customerCode}
                  </span>
                )}
              </div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white leading-tight">
                {urduName}
                {fatherName && (
                  <span className="text-xs font-semibold text-slate-500 ms-2">
                    ({t(lang, "p360.father_prefix", "S/o")}: {fatherName})
                  </span>
                )}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                openCompany360Report({
                  company: {
                    name: summary?.companies?.[0]?.name || displayName,
                    legalName: summary?.companies?.[0]?.legalName || summary?.companies?.[0]?.name || displayName,
                    nameUrdu: urduName,
                    businessType: summary?.companies?.[0]?.businessType || null,
                    countryName: summary?.countryName || null,
                    cityName: summary?.cityName || null,
                    address: summary?.address || "—",
                    phone: summary?.mobile || summary?.phone || "—",
                    email: summary?.email || "—"
                  },
                  owner: {
                    name: displayName,
                    fatherName: summary?.fatherName,
                    customerCode: summary?.customerCode,
                    employeeCode: summary?.employees?.[0]?.employeeCode,
                    phone: summary?.mobile || summary?.phone,
                    email: summary?.email,
                    country: summary?.countryName,
                    city: summary?.cityName,
                    address: summary?.address
                  },
                  manager: summary?.employees?.[0] ? {
                    name: summary.employees[0].fullName,
                    fatherName: summary.employees[0].fatherName,
                    customerCode: summary.employees[0].employeeCode,
                    employeeCode: summary.employees[0].employeeCode,
                    phone: summary.mobile,
                    email: summary.email
                  } : null,
                  sisterCompanies: summary?.companies || [],
                  banks: summary?.banks || [],
                  lang
                });
              }}
              className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200 text-xs font-bold gap-1.5 h-8.5 rounded-xl cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>{t(lang, "creg.print_dossier", "Print 360° PDF")}</span>
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 transition cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading ? (
            <div className="py-16 text-center space-y-3">
              <div className="inline-block h-8 w-8 animate-spin rounded-full border-3 border-indigo-600 border-r-transparent" />
              <p className="text-xs font-bold text-slate-500">
                {t(lang, "p360.aggregating_records", "Aggregating 360° cross-system records...")}
              </p>
            </div>
          ) : !summary ? (
            <div className="py-12 text-center text-slate-400 text-xs font-semibold">
              {t(lang, "p360.no_linkages_found", "No cross-module linkages found.")}
            </div>
          ) : (
            <>
              {/* Top Overview KPI Banner */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
                {/* Accounts Count */}
                <div 
                  onClick={() => setActiveTab("accounts")}
                  className={`p-3 rounded-2xl border cursor-pointer transition-all ${
                    activeTab === "accounts" 
                      ? "border-sky-500 bg-sky-50/80 dark:bg-sky-950/40 shadow-sm" 
                      : "border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between text-sky-600 dark:text-sky-400 mb-1">
                    <span className="text-[11px] font-black uppercase">
                      {t(lang, "p360.accounts_title", "Accounts")}
                    </span>
                    <BookOpen className="h-3.5 w-3.5" />
                  </div>
                  <p className="text-lg font-black text-slate-900 dark:text-white">
                    {(summary.accounts || []).length}
                  </p>
                  <p className="text-[11px] text-slate-500 whitespace-normal break-words">
                    {t(lang, "p360.chart_of_accounts", "Chart of Accounts")}
                  </p>
                </div>
                {/* Companies Count */}
                <div 
                  onClick={() => setActiveTab("companies")}
                  className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                    activeTab === "companies" 
                      ? "border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/40 shadow-sm" 
                      : "border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between text-indigo-600 dark:text-indigo-400 mb-1">
                    <span className="text-[11px] font-black uppercase">
                      {t(lang, "p360.companies_label", "Companies")}
                    </span>
                    <Building2 className="h-4 w-4" />
                  </div>
                  <p className="text-xl font-black text-slate-900 dark:text-white">
                    {summary.companies.length}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {t(lang, "p360.companies_kpi_sub", "As Owner / Director")}
                  </p>
                </div>

                {/* Employee Records */}
                <div 
                  onClick={() => setActiveTab("employees")}
                  className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                    activeTab === "employees" 
                      ? "border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/40 shadow-sm" 
                      : "border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 mb-1">
                    <span className="text-[11px] font-black uppercase">
                      {t(lang, "p360.employment_kpi_title", "Employment")}
                    </span>
                    <Briefcase className="h-4 w-4" />
                  </div>
                  <p className="text-xl font-black text-slate-900 dark:text-white">
                    {summary.employees.length}
                  </p>
                  <p className="text-[11px] text-slate-500 whitespace-normal break-words">
                    {summary.employees[0]?.employeeCode || t(lang, "p360.employment_not_staff", "Not Staff")}
                  </p>
                </div>

                {/* Banks Count */}
                <div 
                  onClick={() => setActiveTab("banks")}
                  className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                    activeTab === "banks" 
                      ? "border-amber-500 bg-amber-50/80 dark:bg-amber-950/40 shadow-sm" 
                      : "border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between text-amber-600 dark:text-amber-400 mb-1">
                    <span className="text-[11px] font-black uppercase">
                      {t(lang, "p360.banks_label", "Banks")}
                    </span>
                    <Landmark className="h-4 w-4" />
                  </div>
                  <p className="text-xl font-black text-slate-900 dark:text-white">
                    {summary.banks.length}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {t(lang, "p360.banks_kpi_sub", "Active Master Banks")}
                  </p>
                </div>

                {/* Warehouses */}
                <div
                  onClick={() => setActiveTab("warehouses")}
                  className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                    activeTab === "warehouses"
                      ? "border-teal-500 bg-teal-50/80 dark:bg-teal-950/40 shadow-sm"
                      : "border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between text-teal-600 dark:text-teal-400 mb-1">
                    <span className="text-[11px] font-black uppercase">{t(lang, "p360.warehouses_title", "Warehouses")}</span>
                    <Warehouse className="h-4 w-4" />
                  </div>
                  <p className="text-xl font-black text-slate-900 dark:text-white">{summary.warehouses.length}</p>
                  <p className="text-[11px] text-slate-500">{t(lang, "p360.warehouses_kpi_sub", "Owner / Responsible")}</p>
                </div>

                {/* Trucks */}
                <div
                  onClick={() => setActiveTab("trucks")}
                  className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                    activeTab === "trucks"
                      ? "border-orange-500 bg-orange-50/80 dark:bg-orange-950/40 shadow-sm"
                      : "border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between text-orange-600 dark:text-orange-400 mb-1">
                    <span className="text-[11px] font-black uppercase">{t(lang, "p360.trucks_title", "Trucks")}</span>
                    <Truck className="h-4 w-4" />
                  </div>
                  <p className="text-xl font-black text-slate-900 dark:text-white">{summary.trucks.length}</p>
                  <p className="text-[11px] text-slate-500">{t(lang, "p360.trucks_kpi_sub", "Owner / Driver")}</p>
                </div>

                {/* Clearing Agents */}
                <div
                  onClick={() => setActiveTab("clearingAgents")}
                  className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                    activeTab === "clearingAgents"
                      ? "border-fuchsia-500 bg-fuchsia-50/80 dark:bg-fuchsia-950/40 shadow-sm"
                      : "border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between text-fuchsia-600 dark:text-fuchsia-400 mb-1">
                    <span className="text-[11px] font-black uppercase">{t(lang, "p360.clearing_agents_title", "Clearing Agent")}</span>
                    <ShieldCheck className="h-4 w-4" />
                  </div>
                  <p className="text-xl font-black text-slate-900 dark:text-white">{summary.clearingAgents.length}</p>
                  <p className="text-[11px] text-slate-500">{t(lang, "p360.clearing_agents_kpi_sub", "Linked Agent Records")}</p>
                </div>

                {/* Customer Account */}
                <div
                  onClick={() => setActiveTab("all")}
                  className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50"
                >
                  <div className="flex items-center justify-between text-blue-600 dark:text-blue-400 mb-1">
                    <span className="text-[11px] font-black uppercase">
                      {t(lang, "p360.party_type_label", "Party Type")}
                    </span>
                    <UserCheck className="h-4 w-4" />
                  </div>
                  <p className="text-sm font-black text-slate-900 dark:text-white whitespace-normal break-words">
                    {summary.partyType || "Customer"}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {summary.cityName || summary.countryName || "-"}
                  </p>
                </div>
              </div>

              {/* Personal Contact & Location Dossier Card */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-2.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t(lang, "party360.master_identity_contact", "📍 Master Identity & Contact Details")}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <Phone className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                    <span>{summary.mobile || summary.phone || "-"}</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <Mail className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                    <span className="whitespace-normal break-words">{summary.email || "-"}</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <MapPin className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                    <span className="whitespace-normal break-words">
                      {[summary.address, summary.cityName, summary.stateName, summary.countryName].filter(Boolean).join(", ") || "-"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Section 0: Accounts */}
              {(activeTab === "all" || activeTab === "accounts") && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-sky-600" />
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                        {t(lang, "p360.linked_accounts_heading", "Linked Chart of Accounts ({n})").replace("{n}", String((summary.accounts || []).length))}
                      </h3>
                    </div>
                  </div>

                  {(summary.accounts || []).length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {summary.accounts.map((ac) => (
                        <div
                          key={ac.id}
                          className="flex items-center justify-between p-3 rounded-xl border border-sky-100 dark:border-sky-900/40 bg-white dark:bg-slate-900 shadow-xs"
                        >
                          <div className="flex items-center gap-2.5 whitespace-normal break-words">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-200 font-mono font-bold text-xs">
                              <BookOpen className="h-4 w-4" />
                            </div>
                            <div className="whitespace-normal break-words">
                              <div className="flex items-center gap-1.5">
                                <span className="font-extrabold text-xs text-slate-900 dark:text-white whitespace-normal break-words">
                                  {ac.name}
                                </span>
                                <span className="rounded bg-sky-50 dark:bg-sky-950 px-1.5 py-0.5 font-mono text-[11px] font-bold text-sky-700 dark:text-sky-300 whitespace-nowrap">
                                  {ac.code}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 whitespace-normal break-words">
                                {[ac.domain?.toUpperCase(), ac.currency, ac.branchName || ac.countryName].filter(Boolean).join(" • ")}
                              </p>
                            </div>
                          </div>
                          <div className="text-end shrink-0">
                            <span className="font-mono font-bold text-xs text-slate-800 dark:text-slate-200">
                              {Number(ac.currentBalance || 0).toLocaleString()} {ac.currency}
                            </span>
                            <p className="text-[11px] font-bold text-emerald-600 capitalize">
                              {ac.status ? translateValue(lang, ac.status) : t(lang, "p360.status_active", "Active")}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic bg-slate-50 dark:bg-slate-950/30 p-3 rounded-xl">
                      {t(lang, "p360.no_linked_accounts", "No linked accounts found in chart of accounts.")}
                    </p>
                  )}
                </div>
              )}

              {/* Section 1: Companies Owned / Managed */}
              {(activeTab === "all" || activeTab === "companies") && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-indigo-600" />
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                        {t(lang, "party360.registered_companies", "🏢 Registered Sister & Owned Companies ({n})").replace("{n}", String(summary.companies.length))}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        router.push(`/dashboard/settings/company-setup` as Route);
                      }}
                      className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {t(lang, "party360.new_sister_company", "New Sister Company")}
                    </button>
                  </div>

                  {summary.companies.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {summary.companies.map((co, idx) => (
                        <div
                          key={co.id}
                          className="flex items-center justify-between p-3 rounded-xl border border-indigo-100 dark:border-indigo-900/40 bg-white dark:bg-slate-900 shadow-xs"
                        >
                          <div className="flex items-center gap-2.5 whitespace-normal break-words">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 font-black text-xs">
                              {idx + 1}
                            </span>
                            <div className="whitespace-normal break-words">
                              <p className="font-extrabold text-xs text-slate-900 dark:text-white whitespace-normal break-words">
                                {localizeName(co.name, lang)}
                              </p>
                              <p className="text-[11px] text-slate-500 whitespace-normal break-words">
                                {[co.businessType, co.cityName, co.countryName].filter(Boolean).join(" • ")}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              router.push(`/dashboard/settings/company-setup?companyId=${co.id}` as Route);
                            }}
                            className="shrink-0 text-xs font-bold text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 p-1.5 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 rounded-lg cursor-pointer"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic bg-slate-50 dark:bg-slate-950/30 p-3 rounded-xl">
                      {t(lang, "party360.no_registered_companies", "No registered companies linked to this entity.")}
                    </p>
                  )}
                </div>
              )}

              {/* Section 2: Employee Records */}
              {(activeTab === "all" || activeTab === "employees") && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Briefcase className="h-4 w-4 text-emerald-600" />
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                        {t(lang, "party360.employee_staff_records", "👔 Employee & Staff Records ({n})").replace("{n}", String(summary.employees.length))}
                      </h3>
                    </div>
                  </div>

                  {summary.employees.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {summary.employees.map((emp) => (
                        <div
                          key={emp.id}
                          className="flex items-center justify-between p-3 rounded-xl border border-emerald-100 dark:border-emerald-900/40 bg-white dark:bg-slate-900 shadow-xs"
                        >
                          <div className="flex items-center gap-2.5 whitespace-normal break-words">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 font-mono font-bold text-xs">
                              {emp.employeeCode.slice(-3)}
                            </div>
                            <div className="whitespace-normal break-words">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-xs text-slate-900 dark:text-white whitespace-normal break-words">
                                  {emp.fullName}
                                </span>
                                <span className="rounded bg-emerald-50 dark:bg-emerald-950 px-1.5 py-0.2 font-mono text-[11px] font-bold text-emerald-700">
                                  {emp.employeeCode}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 whitespace-normal break-words">
                                {[emp.jobTitle, emp.department, emp.branchName].filter(Boolean).join(" • ")}
                              </p>
                            </div>
                          </div>
                          <div className="shrink-0 flex items-center gap-2">
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 whitespace-nowrap">
                              {emp.status || "Active"}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                router.push(`/dashboard/general-office/employees?employeeId=${emp.id}` as Route);
                              }}
                              className="text-xs font-bold text-emerald-600 hover:text-emerald-800 dark:text-emerald-400 p-1.5 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 rounded-lg cursor-pointer"
                            >
                              <ExternalLink className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic bg-slate-50 dark:bg-slate-950/30 p-3 rounded-xl">
                      {t(lang, "party360.no_employee_profile", "No employee profile registered for this entity.")}
                    </p>
                  )}
                </div>
              )}

              {/* Section 3: Bank Master Accounts */}
              {(activeTab === "all" || activeTab === "banks") && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Landmark className="h-4 w-4 text-amber-600" />
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                        {t(lang, "party360.linked_bank_accounts", "🏦 Linked Bank Accounts ({n})").replace("{n}", String(summary.banks.length))}
                      </h3>
                    </div>
                  </div>

                  {summary.banks.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {summary.banks.map((bnk) => (
                        <div
                          key={bnk.id}
                          className="flex items-center justify-between p-3 rounded-xl border border-amber-100 dark:border-amber-900/40 bg-white dark:bg-slate-900 shadow-xs"
                        >
                          <div className="flex items-center gap-2.5 whitespace-normal break-words">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 font-bold text-xs">
                              {bnk.currency || "$"}
                            </div>
                            <div className="whitespace-normal break-words">
                              <p className="font-extrabold text-xs text-slate-900 dark:text-white whitespace-normal break-words">
                                {localizeName(bnk.bankName, lang)}
                              </p>
                              <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400 whitespace-normal break-words">
                                {bnk.accountNumber || "-"}
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
                            {bnk.accountStatus || "Active"}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic bg-slate-50 dark:bg-slate-950/30 p-3 rounded-xl">
                      {t(lang, "party360.no_linked_banks", "No linked bank accounts found.")}
                    </p>
                  )}
                </div>
              )}

              {/* Section 4: Warehouses */}
              {(activeTab === "all" || activeTab === "warehouses") && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Warehouse className="h-4 w-4 text-teal-600" />
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                      {t(lang, "p360.warehouses_section_title", "Warehouses")} ({summary.warehouses.length})
                    </h3>
                  </div>

                  {summary.warehouses.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {summary.warehouses.map((w) => (
                        <div
                          key={w.id}
                          className="flex items-center justify-between p-3 rounded-xl border border-teal-100 dark:border-teal-900/40 bg-white dark:bg-slate-900 shadow-xs"
                        >
                          <div className="flex items-center gap-2.5 whitespace-normal break-words">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-200 font-bold text-xs">
                              <Warehouse className="h-4 w-4" />
                            </div>
                            <div className="whitespace-normal break-words">
                              <p className="font-extrabold text-xs text-slate-900 dark:text-white whitespace-normal break-words">
                                {localizeName(w.warehouseName, lang)}
                              </p>
                              <p className="text-[11px] text-slate-500 whitespace-normal break-words">
                                {[w.warehouseCode, w.warehouseType].filter(Boolean).join(" • ")}
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 text-[11px] font-bold px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 whitespace-nowrap">
                            {w.role}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic bg-slate-50 dark:bg-slate-950/30 p-3 rounded-xl">
                      {t(lang, "p360.no_warehouses", "No linked warehouses found.")}
                    </p>
                  )}
                </div>
              )}

              {/* Section 5: Trucks (Owner / Driver) */}
              {(activeTab === "all" || activeTab === "trucks") && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Truck className="h-4 w-4 text-orange-600" />
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                      {t(lang, "p360.trucks_section_title", "Trucks (Owner / Driver)")} ({summary.trucks.length})
                    </h3>
                  </div>

                  {summary.trucks.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {summary.trucks.map((tr) => (
                        <div
                          key={tr.id}
                          className="flex items-center justify-between p-3 rounded-xl border border-orange-100 dark:border-orange-900/40 bg-white dark:bg-slate-900 shadow-xs"
                        >
                          <div className="flex items-center gap-2.5 whitespace-normal break-words">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-100 dark:bg-orange-950 text-orange-800 dark:text-orange-200 font-mono font-bold text-xs">
                              <Truck className="h-4 w-4" />
                            </div>
                            <div className="whitespace-normal break-words">
                              <p className="font-extrabold text-xs text-slate-900 dark:text-white whitespace-normal break-words font-mono">
                                {tr.truckNumber}
                              </p>
                              {tr.truckSerial && (
                                <p className="text-[11px] text-slate-500 whitespace-normal break-words">{tr.truckSerial}</p>
                              )}
                            </div>
                          </div>
                          <span className="shrink-0 text-[11px] font-bold px-2 py-0.5 rounded-md bg-orange-50 text-orange-800 border border-orange-200 whitespace-nowrap">
                            {tr.role}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic bg-slate-50 dark:bg-slate-950/30 p-3 rounded-xl">
                      {t(lang, "p360.no_trucks", "No linked trucks found.")}
                    </p>
                  )}
                </div>
              )}

              {/* Section 6: Clearing Agent records */}
              {(activeTab === "all" || activeTab === "clearingAgents") && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-fuchsia-600" />
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">
                      {t(lang, "p360.clearing_agents_section_title", "Clearing Agent Records")} ({summary.clearingAgents.length})
                    </h3>
                  </div>

                  {summary.clearingAgents.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {summary.clearingAgents.map((ca) => (
                        <div
                          key={ca.id}
                          className="flex items-center justify-between p-3 rounded-xl border border-fuchsia-100 dark:border-fuchsia-900/40 bg-white dark:bg-slate-900 shadow-xs"
                        >
                          <div className="flex items-center gap-2.5 whitespace-normal break-words">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-fuchsia-100 dark:bg-fuchsia-950 text-fuchsia-800 dark:text-fuchsia-200 font-bold text-xs">
                              <ShieldCheck className="h-4 w-4" />
                            </div>
                            <div className="whitespace-normal break-words">
                              <p className="font-extrabold text-xs text-slate-900 dark:text-white whitespace-normal break-words">
                                {localizeName(ca.name, lang)}
                              </p>
                              {ca.clearingAgentCode && (
                                <p className="text-[11px] text-slate-500 whitespace-normal break-words font-mono">{ca.clearingAgentCode}</p>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic bg-slate-50 dark:bg-slate-950/30 p-3 rounded-xl">
                      {t(lang, "p360.no_clearing_agents", "No linked clearing agent records found.")}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800/80 px-6 py-3.5 bg-slate-50/70 dark:bg-slate-950/50">
          <p className="text-[11px] text-slate-500 font-medium">
            {t(lang, "party360.auto_unified_note", "💡 All linkages automatically unified from Master Database.")}
          </p>
          <Button
            type="button"
            onClick={onClose}
            className="h-9 px-5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
          >
            {t(lang, "party360.close", "Close")}
          </Button>
        </div>
      </div>
    </div>
  );
}
