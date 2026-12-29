"use client";

import React, { useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import {
  Anchor, Building2, Landmark, Mail, MapPin, Settings, SlidersHorizontal,
  Warehouse, Globe, Globe2, Search, Filter, ShieldCheck, Database, RefreshCcw,
  Sparkles, Layers, Activity, ChevronRight, Plus, ArrowUpRight,
  LayoutDashboard, Users, Compass
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DEMO_CARD_COLORS, DemoBigFigure, DemoCard, DemoCards, DemoTopBar, demoGhostBtn, demoNewBtn, demoTabClass } from "@/components/design/demo-kit";
import { TemplateColorPicker } from "@/components/layout/template-color-picker";

import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t, type UiKey } from "@/lib/i18n/ui";

type SettingsItem = {
  title: string; description: string; href: Route; icon: typeof Building2;
  category: string; badge: string;
  tKey: UiKey; dKey: UiKey; catKey: UiKey; bKey: UiKey;
};

const settingsItems: SettingsItem[] = [
  { title: "Company Setup", description: "Company incorporation, owner identification, contacts, and registrations.", href: "/dashboard/settings/company-setup" as Route, icon: Building2, category: "Core Setup", badge: "Essential", tKey: "setmenu.t_company", dKey: "setmenu.d_company", catKey: "setmenu.cat_core", bKey: "setmenu.badge_essential" },
  { title: t("en", "setmenu.t_route_location", "Route & Location Master Management"), description: t("en", "setmenu.d_route_location", "Central master hierarchy: Countries, Ports/Borders/Depots, Gates/Terminals, Customs Offices, and Multi-Leg Route Rules."), href: "/dashboard/settings/location-master" as Route, icon: Compass, category: "Master Data", badge: "5-Tier Master", tKey: "setmenu.t_route_location", dKey: "setmenu.d_route_location", catKey: "setmenu.cat_master", bKey: "setmenu.badge_5tier" },
  { title: "Location Management", description: "Configure the global 4-level location hierarchy: Country, State, City, and Tehsil.", href: "/dashboard/settings/location" as Route, icon: MapPin, category: "Core Setup", badge: "Hierarchy", tKey: "setmenu.t_location", dKey: "setmenu.d_location", catKey: "setmenu.cat_core", bKey: "setmenu.badge_hierarchy" },
  { title: "Bank Master Form", description: "Create banks once and use them everywhere across accounts, payments, receipts, ledger, purchases, and reports.", href: "/dashboard/settings/bank" as Route, icon: Landmark, category: "Master Data", badge: "Financial", tKey: "setmenu.t_bank", dKey: "setmenu.d_bank", catKey: "setmenu.cat_master", bKey: "setmenu.badge_financial" },
  { title: t("en", "setmenu.t_transfer_modes", "Transfer Mode Master"), description: t("en", "setmenu.d_transfer_modes", "Central master for payment and transfer modes, transaction reference labels, and placeholders."), href: "/dashboard/settings/transfer-modes" as Route, icon: SlidersHorizontal, category: "Master Data", badge: "Financial", tKey: "setmenu.t_transfer_modes", dKey: "setmenu.d_transfer_modes", catKey: "setmenu.cat_master", bKey: "setmenu.badge_financial" },
  { title: t("en", "setmenu.t_bank_names", "Bank Names (by country)"), description: t("en", "setmenu.d_bank_names", "Country-wise list of bank names for payment forms. Not the company's own bank accounts."), href: "/dashboard/settings/bank-names" as Route, icon: SlidersHorizontal, category: "Master Data", badge: "Financial", tKey: "setmenu.t_bank_names", dKey: "setmenu.d_bank_names", catKey: "setmenu.cat_master", bKey: "setmenu.badge_financial" },
  { title: t("en", "setmenu.t_bill_report_details", "Bill Report Details"), description: t("en", "setmenu.d_bill_report_details", "Saved Loading, Payment, Goods and Final report texts reused on every purchase and sales bill."), href: "/dashboard/settings/bill-report-details" as Route, icon: SlidersHorizontal, category: "Master Data", badge: "Reports", tKey: "setmenu.t_bill_report_details", dKey: "setmenu.d_bill_report_details", catKey: "setmenu.cat_master", bKey: "setmenu.badge_reports" },
  { title: t("en", "setmenu.t_loading_types", "Loading Types"), description: t("en", "setmenu.d_loading_types", "By Sea, By Road and your own types, used in every booking and loading."), href: "/dashboard/settings/loading-types" as Route, icon: SlidersHorizontal, category: "Master Data", badge: "Logistics", tKey: "setmenu.t_loading_types", dKey: "setmenu.d_loading_types", catKey: "setmenu.cat_master", bKey: "setmenu.badge_reports" },
  { title: "Customer Management", description: "Manage customer / owner master records used across sales, receipts, accounts, and reports.", href: "/dashboard/settings/customers" as Route, icon: Users, category: "Master Data", badge: "CRM", tKey: "setmenu.t_customer", dKey: "setmenu.d_customer", catKey: "setmenu.cat_master", bKey: "setmenu.badge_crm" },
  { title: "Employee Management", description: "Manage employee master records used by HR, payroll, branch assignments, and permissions.", href: "/dashboard/settings/employees" as Route, icon: Users, category: "Master Data", badge: "HR", tKey: "setmenu.t_employee", dKey: "setmenu.d_employee", catKey: "setmenu.cat_master", bKey: "setmenu.badge_hr" },
  { title: "Warehouse Master Form", description: "Register warehouses or storage facilities connected with the company.", href: "/dashboard/settings/warehouse" as Route, icon: Warehouse, category: "Master Data", badge: "Logistics", tKey: "setmenu.t_warehouse", dKey: "setmenu.d_warehouse", catKey: "setmenu.cat_master", bKey: "setmenu.badge_logistics" },
  { title: "Port / Boundary Master", description: "Manage departure and arrival ports, border checkpoints, and airports for shipments.", href: "/dashboard/settings/ports" as Route, icon: Anchor, category: "Master Data", badge: "Trade", tKey: "setmenu.t_port", dKey: "setmenu.d_port", catKey: "setmenu.cat_master", bKey: "setmenu.badge_trade" },
  { title: "Management Parameters", description: "Draft parameter area for registration, contract, country, customer, and document types.", href: "/dashboard/settings/management" as Route, icon: SlidersHorizontal, category: "Core Setup", badge: "Parameters", tKey: "setmenu.t_params", dKey: "setmenu.d_params", catKey: "setmenu.cat_core", bKey: "setmenu.badge_params" },
  { title: "Nations & Branch Networks", description: "Country to Main Branch to City Branch topology overview and master configurations.", href: "/dashboard/settings/branch-network" as Route, icon: Globe, category: "Core Setup", badge: "Topology", tKey: "setmenu.t_topology", dKey: "setmenu.d_topology", catKey: "setmenu.cat_core", bKey: "setmenu.badge_topology" },
  { title: "Official Email Accounts (Titan SMTP)", description: "Manage official branch email accounts, Hostinger Titan SMTP settings, passwords, and status.", href: "/dashboard/settings/email-accounts" as Route, icon: Mail, category: "Communications", badge: "Hostinger Titan", tKey: "setmenu.t_email", dKey: "setmenu.d_email", catKey: "setmenu.cat_comm", bKey: "setmenu.badge_titan" },
  { title: "Dashboard System & Module Manager", description: "Super Admin dashboard allotment, screen visibility toggles, and per-role form alert controls.", href: "/dashboard/settings/dashboard-settings" as Route, icon: LayoutDashboard, category: "System & Security", badge: "Super Admin", tKey: "setmenu.t_dashmgr", dKey: "setmenu.d_dashmgr", catKey: "setmenu.cat_sys", bKey: "setmenu.badge_superadmin" },
  { title: t("en", "setmenu.t_dash_super_admin", "Dashboard Super Admin Setting"), description: t("en", "setmenu.d_dash_super_admin", "Choose which blocks the Super Admin dashboard shows, their width and order."), href: "/dashboard/settings/dashboard-super-admin" as Route, icon: LayoutDashboard, category: "System & Security", badge: "Super Admin", tKey: "setmenu.t_dash_super_admin", dKey: "setmenu.d_dash_super_admin", catKey: "setmenu.cat_sys", bKey: "setmenu.badge_superadmin" },
  { title: t("en", "menupos.title", "Menu position"), description: t("en", "menupos.hub_desc", "Main menu on the side or on top, for the whole ERP"), href: "/dashboard/settings/dashboard-super-admin#menu-position" as Route, icon: LayoutDashboard, category: "System & Security", badge: "Super Admin", tKey: "menupos.title", dKey: "menupos.hub_desc", catKey: "setmenu.cat_sys", bKey: "setmenu.badge_superadmin" },
  { title: t("en", "setmenu.t_dash_country_admin", "Dashboard Country Admin Setting"), description: t("en", "setmenu.d_dash_country_admin", "Choose which blocks the Country Admin dashboard shows, their width and order."), href: "/dashboard/settings/dashboard-country-admin" as Route, icon: LayoutDashboard, category: "System & Security", badge: "Super Admin", tKey: "setmenu.t_dash_country_admin", dKey: "setmenu.d_dash_country_admin", catKey: "setmenu.cat_sys", bKey: "setmenu.badge_superadmin" },
  { title: t("en", "setmenu.t_dash_branch", "Dashboard Branch Setting"), description: t("en", "setmenu.d_dash_branch", "Choose which blocks the Branch dashboard shows, their width and order."), href: "/dashboard/settings/dashboard-branch" as Route, icon: LayoutDashboard, category: "System & Security", badge: "Super Admin", tKey: "setmenu.t_dash_branch", dKey: "setmenu.d_dash_branch", catKey: "setmenu.cat_sys", bKey: "setmenu.badge_superadmin" },
  { title: t("en", "setmenu.t_dash_shipping_line", "Dashboard Shipping Line Setting"), description: t("en", "setmenu.d_dash_shipping_line", "Choose which blocks the Shipping Line dashboard shows, their width and order."), href: "/dashboard/settings/dashboard-shipping-line" as Route, icon: LayoutDashboard, category: "System & Security", badge: "Super Admin", tKey: "setmenu.t_dash_shipping_line", dKey: "setmenu.d_dash_shipping_line", catKey: "setmenu.cat_sys", bKey: "setmenu.badge_superadmin" },
  { title: "KYC Verification & Compliance Reports", description: "Track 15-day grace period countdowns, missing documents, and compliance status for country branches, city branches, and accounts.", href: "/dashboard/kyc-reports" as Route, icon: ShieldCheck, category: "System & Security", badge: "KYC Audit", tKey: "setmenu.t_kyc", dKey: "setmenu.d_kyc", catKey: "setmenu.cat_sys", bKey: "setmenu.badge_kyc" },
  { title: "Local Translation Management", description: "Super Admin offline 5-language dictionary manager (English, Urdu, Pashto, Farsi, Arabic).", href: "/dashboard/translations" as Route, icon: Globe2, category: "System & Security", badge: "5 Languages", tKey: "setmenu.t_translation", dKey: "setmenu.d_translation", catKey: "setmenu.cat_sys", bKey: "setmenu.badge_5lang" }
];

export default function SettingsPage() {
  const lang = useActiveLanguage();
  const [selectedLayoutOption, setSelectedLayoutOption] = useState<"option1" | "option2" | "option3">("option1");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");

  const categories = ["All", "Core Setup", "Master Data", "Communications", "System & Security"];
  const CAT_KEY: Record<string, UiKey> = {
    "All": "common.all",
    "Core Setup": "setmenu.cat_core",
    "Master Data": "setmenu.cat_master",
    "Communications": "setmenu.cat_comm",
    "System & Security": "setmenu.cat_sys"
  };
  const catLabel = (cat: string) => t(lang, CAT_KEY[cat] ?? "common.all", cat);

  const filteredItems = settingsItems.filter(item => {
    const q = searchQuery.toLowerCase();
    const matchesSearch = item.title.toLowerCase().includes(q) ||
                          item.description.toLowerCase().includes(q) ||
                          t(lang, item.tKey, item.title).toLowerCase().includes(q) ||
                          t(lang, item.dKey, item.description).toLowerCase().includes(q);
    const matchesCategory = activeCategory === "All" || item.category === activeCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="space-y-4 pb-12">
      {/* ──────────────────────────────────────────────────────────────
          HEADER OPTION 1: thin demo top bar (owner-approved design) + the 3 demo cards
          ────────────────────────────────────────────────────────────── */}
      {selectedLayoutOption === "option1" && (
        <div className="space-y-4">
          <DemoTopBar
            testId="settings-top"
            icon={<Settings />}
            title={t(lang, "setmenu.system_settings_controls", "System Settings & Controls")}
            search={searchQuery}
            onSearch={setSearchQuery}
            searchPlaceholder={t(lang, "setmenu.search_modules_ph", "Search settings modules, parameters...")}
            below={
              <>
                {categories.map((cat) => (
                  <button key={cat} type="button" onClick={() => setActiveCategory(cat)} className={demoTabClass(activeCategory === cat)}>
                    {catLabel(cat)}
                  </button>
                ))}
                <span className="ms-auto flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-indigo-100">
                  <Link href="/dashboard" className="hover:text-white">{t(lang, "nav.dashboard", "Dashboard")}</Link>
                  <ChevronRight className="h-3 w-3 rtl:rotate-180" />
                  <span>{t(lang, "setmenu.workspace", "Workspace")}</span>
                  <ChevronRight className="h-3 w-3 rtl:rotate-180" />
                  <span className="font-bold text-white">{t(lang, "setmenu.settings_controls", "Settings & Controls")}</span>
                </span>
                <p className="m-0 w-full text-xs font-medium text-indigo-100">
                  {t(lang, "setmenu.hub_desc", "Enterprise configuration hub for branch, company, account, and permission workflows.")}
                </p>
              </>
            }
          >
            <button type="button" className={demoGhostBtn}>
              <RefreshCcw className="h-3.5 w-3.5" />
              {t(lang, "setmenu.sync_system", "Sync System")}
            </button>
            <button type="button" className={demoNewBtn}>
              <Plus className="h-3.5 w-3.5" />
              {t(lang, "setmenu.new_parameter", "New Parameter")}
            </button>
          </DemoTopBar>

          {/* Summary Metric Cards */}
          <DemoCards>
            <DemoCard color={DEMO_CARD_COLORS[0]} icon={<Layers />} title={t(lang, "setmenu.active_setup_modules", "Active Setup Modules")}>
              <DemoBigFigure value={<>9 {t(lang, "common.active", "Active")}</>} badge={<span className="text-emerald-600">+100% {t(lang, "setmenu.operational", "operational")}</span>} />
            </DemoCard>
            <DemoCard color={DEMO_CARD_COLORS[1]} icon={<Mail />} title={t(lang, "setmenu.official_mailboxes", "Official Mailboxes")}>
              <DemoBigFigure value="Titan SMTP" badge="SSL / STARTTLS" />
            </DemoCard>
            <DemoCard color={DEMO_CARD_COLORS[2]} icon={<ShieldCheck />} title={t(lang, "setmenu.system_security", "System Security")}>
              <DemoBigFigure value={<span className="text-emerald-600">{t(lang, "setmenu.protected", "Protected")}</span>} badge={t(lang, "setmenu.multi_tenant_scoped", "Multi-tenant Scoped")} />
            </DemoCard>
          </DemoCards>
        </div>
      )}

      {/* Existing ERP color preference restored to the production Settings page. */}
      <section className="rounded-xl border bg-card p-4 shadow-sm" aria-label={t(lang, "setmenu.theme_colors", "Theme Colors")}>
        <h2 className="text-sm font-semibold">{t(lang, "common.settings", "Settings")} — {t(lang, "setmenu.theme_colors", "Theme Colors")}</h2>
        <p className="mb-3 text-xs text-muted-foreground">{t(lang, "setmenu.theme_colors_desc", "Choose one of 10 ERP colors. Your selection is saved automatically.")}</p>
        <TemplateColorPicker lang={lang} />
      </section>
      {/* Design Options Switcher Toolbar — dev-only */}
      {process.env.NODE_ENV === 'development' && (
      <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3.5 dark:border-blue-900/50 dark:bg-blue-950/40">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-blue-900 dark:text-blue-200">
              Header Design Preview Options:
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setSelectedLayoutOption("option1")}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                selectedLayoutOption === "option1"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200"
              )}
            >
              Option 1: Command Center
            </button>
            <button
              onClick={() => setSelectedLayoutOption("option2")}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                selectedLayoutOption === "option2"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200"
              )}
            >
              Option 2: Executive Banner
            </button>
            <button
              onClick={() => setSelectedLayoutOption("option3")}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                selectedLayoutOption === "option3"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200"
              )}
            >
              Option 3: Minimalist Toolbar
            </button>
          </div>
        </div>
      </div>
      )}

      {/* ──────────────────────────────────────────────────────────────
          HEADER OPTION 2: EXECUTIVE HERO BANNER (Gradient Mesh + Embedded Search + Shortcut Key)
          ────────────────────────────────────────────────────────────── */}
      {selectedLayoutOption === "option2" && (
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-blue-900 via-indigo-950 to-slate-900 p-4 text-white sm:p-8 shadow-xl">
          {/* Subtle decorative background circles */}
          <div className="absolute -right-12 -top-12 h-64 w-64 rounded-full bg-blue-500/10 blur-3xl" />
          <div className="absolute -bottom-12 right-1/3 h-48 w-48 rounded-full bg-indigo-500/10 blur-2xl" />

          <div className="relative z-10 space-y-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full border border-blue-400/30 bg-blue-500/10 px-3 py-1 text-[11px] font-semibold text-blue-300 backdrop-blur">
                  <Activity className="h-3 w-3 text-blue-400" />
                  {t(lang, "setmenu.enterprise_core", "Digital Dock Enterprise Core")}
                </div>
                <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-white">
                  {t(lang, "setmenu.config_center", "ERP Configuration Center")}
                </h1>
                <p className="mt-1 max-w-xl text-xs text-blue-200/80 leading-relaxed">
                  {t(lang, "setmenu.config_center_desc", "Manage core parameters, branch network topologies, company incorporations, bank masters, and official email settings.")}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" className="bg-white/10 text-xs font-semibold text-white border border-white/20 hover:bg-white/20">
                  <Database className="mr-1.5 h-3.5 w-3.5" />
                  {t(lang, "setmenu.backup_db", "Backup DB")}
                </Button>
                <Button size="sm" className="bg-blue-500 text-xs font-semibold text-white shadow-lg hover:bg-blue-400">
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  {t(lang, "setmenu.create_master", "Create Master")}
                </Button>
              </div>
            </div>

            {/* Embedded Search Box with Shortcut */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-300" />
                <Input
                  type="text"
                  placeholder={t(lang, "setmenu.filter_rules_ph", "Type to filter settings or search parameter rules… (⌘K)")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-10 border-blue-400/30 bg-slate-900/60 pl-10 pr-12 text-xs text-white placeholder:text-blue-200/60 focus:border-blue-400"
                />
                <kbd className="absolute right-3 top-1/2 -translate-y-1/2 rounded border border-white/20 bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold text-blue-200 whitespace-nowrap">
                  ⌘K
                </kbd>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setActiveCategory(cat)}
                    className={cn(
                      "rounded-lg px-3 py-2 text-xs font-semibold transition",
                      activeCategory === cat
                        ? "bg-white text-blue-950 shadow-md"
                        : "bg-white/10 text-blue-200 hover:bg-white/20"
                    )}
                  >
                    {catLabel(cat)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ──────────────────────────────────────────────────────────────
          HEADER OPTION 3: MINIMALIST TABBED TOOLBAR (Clean Sleek Toolbar + Compact Pills)
          ────────────────────────────────────────────────────────────── */}
      {selectedLayoutOption === "option3" && (
        <div className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <SlidersHorizontal className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight">{t(lang, "setmenu.system_settings", "System Settings")}</h1>
                <p className="text-xs text-muted-foreground">
                  {t(lang, "setmenu.workspace_setup_desc", "Workspace setup & master data configurations")}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="text"
                  placeholder={t(lang, "setmenu.filter_settings_ph", "Filter settings...")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <Button size="sm" variant="outline" className="h-8 text-xs">
                <Filter className="mr-1.5 h-3 w-3" />
                {t(lang, "common.filter", "Filter")}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={cn(
                    "rounded-md px-3 py-1 text-xs font-medium transition",
                    activeCategory === cat
                      ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  {catLabel(cat)}
                </button>
              ))}
            </div>

            <span className="text-xs text-muted-foreground">
              Showing {filteredItems.length} of {settingsItems.length} modules
            </span>
          </div>
        </div>
      )}

      {/* ──────────────────────────────────────────────────────────────
          SETTINGS MODULE CARDS GRID
          ────────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {filteredItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="group relative rounded-xl border bg-card p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary hover:shadow-md"
          >
            <div className="flex items-start justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                <item.icon className="h-5 w-5" aria-hidden />
              </div>

              <div className="flex items-center gap-1.5">
                <Badge variant="secondary" className="text-[11px] font-semibold">
                  {t(lang, item.bKey, item.badge)}
                </Badge>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              </div>
            </div>

            <h2 className="mt-4 font-bold text-card-foreground group-hover:text-primary">{t(lang, item.tKey, item.title)}</h2>
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">{t(lang, item.dKey, item.description)}</p>
          </Link>
        ))}
      </div>

      {/* Footer System Info Card */}
      <section className="rounded-xl border bg-card p-5">
        <div className="flex items-start gap-3">
          <Settings className="mt-0.5 h-5 w-5 text-primary" aria-hidden />
          <div>
            <h2 className="font-bold text-sm">{t(lang, "setmenu.core_configuration", "Core Configuration")}</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {t(lang, "setmenu.core_configuration_desc", "All settings modules are synced with role-based access permissions. Super Admins have full access across all countries and branch networks.")}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
