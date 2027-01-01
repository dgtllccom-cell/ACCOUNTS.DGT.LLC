"use client";

import { ScreenTextTranslator } from "@/components/i18n/screen-text-translator";
import { translateScreenText } from "@/lib/i18n/screen-text";
import { useEffect, useMemo, useState, useRef, Suspense } from "react";
import Link from "next/link";
import { 
  ArrowLeftRight,
  BadgePercent,
  BookOpen,
  Briefcase,
  Building,
  Building2,
  CheckCircle2,
  ChevronDown,
  Coins,
  Compass,
  CreditCard,
  FileSpreadsheet,
  Globe,
  History,
  LayoutDashboard,
  MapPin,
  Menu,
  PlusCircle,
  Receipt,
  Repeat,
  Search,
  Shield,
  ShieldCheck,
  Home,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  Settings,
  X
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { forgetRows } from "@/lib/api/last-rows";
import type { SidebarMenuVisibilityMap, SidebarNode } from "@/lib/navigation/sidebar";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { t } from "@/lib/i18n/ui";
import { GlobalCalculator } from "@/components/layout/global-calculator";
import { AiBusinessAssistant } from "@/components/layout/ai-business-assistant";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { filterSidebarTree } from "@/lib/navigation/sidebar";
import { enterpriseRoles, virtualRoles, type EnterpriseRole } from "@/lib/permissions/enterprise-roles";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PremiumSidebarNav } from "@/components/layout/premium-sidebar-nav";
import { DigitalDockPremiumSidebar, DAMAN_SIDEBAR_ITEMS, allowedMenuPages } from "@/components/layout/digital-dock-premium-sidebar";
import { translateHeader } from "@/lib/i18n/table-headers";
import { findPages } from "@/lib/search/page-finder";
import { SUPPORTED_LANGUAGES_FOR_SEARCH, pageNames } from "@/lib/search/page-names";
import { evaluateRouteAccess } from "@/lib/navigation/route-policy";
import { DashboardContentGate } from "@/components/layout/dashboard-content-gate";
import { dashboardForRoles } from "@/lib/permissions/enterprise-roles";
import { isUserManager } from "@/lib/permissions/user-management-scope";
import { PreferencesControls } from "@/components/layout/preferences-controls";
import { ErpPageActions } from "@/components/layout/erp-page-actions";
import { TableCardViewController, TOPBAR_VIEW_SLOT_ID } from "@/components/layout/table-card-view-controller";
import { FitToScreenGuard } from "@/components/layout/fit-to-screen-guard";
import { FieldErrorGuard } from "@/components/layout/field-error-guard";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { fetchBranding, brandingName } from "@/lib/branding/client";
import { ActiveRecordProvider } from "@/lib/support/active-record-context";
import type { SessionScopeDisplay } from "@/lib/permissions/scope-display";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { TopMenuBar } from "@/components/layout/top-menu-bar";
import type { MenuPosition } from "@/lib/ui/menu-layout-model";

export function DashboardFrame({
  children,
  nodes,
  lang: langProp,
  roles,
  permissions,
  isShippingScoped,
  operationalDomains,
  ledgerVisibility,
  canViewFinancials,
  userEmail,
  userName,
  scopeDisplay,
  menuPosition = "side"
}: {
  children: React.ReactNode;
  nodes: SidebarNode[];
  lang: SupportedLanguage;
  roles: EnterpriseRole[] | null;
  permissions?: string[] | null;
  isShippingScoped?: boolean;
  operationalDomains?: ("business" | "shipping" | "both")[];
  ledgerVisibility?: "scoped" | "shipping_only" | "full";
  canViewFinancials?: boolean;
  userEmail: string;
  userName?: string | null;
  scopeDisplay?: SessionScopeDisplay | null;
  /** Settings → Menu position (whole ERP, read on the server so there is no flash): "top" = top menu bar on desktop widths. */
  menuPosition?: MenuPosition;
}) {
  const router = useRouter();
  const topMenu = menuPosition === "top";
  const erpScope = useErpScope();
  // The server threads `lang` from the erp_lang cookie, but the client language switcher is the live
  // source of truth (localStorage erp_lang, read reactively by useActiveLanguage). If the two ever
  // diverge (e.g. login set localStorage but not the cookie, or a stale/absent cookie), the sidebar
  // and every label below would render in the server's stale language while the page body follows the
  // client — the "half-English, half-Urdu" screen. Reconcile: once mounted, prefer the client's active
  // language; fall back to the server prop during SSR/first render (useActiveLanguage returns "en" on
  // the server, matching SSR, so this introduces no hydration mismatch).
  const activeLang = useActiveLanguage();
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  // Log out leaves the dashboard: the rows kept for quick reopening go with it.
  useEffect(() => forgetRows, []);
  const lang: SupportedLanguage = mounted ? activeLang : (langProp || activeLang || "en");
  const displayUserName = userName
    ? translateScreenText(lang, userName)
    : t(lang, "role.super_admin", "Super Admin");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const pathname = usePathname();
  const isWizardPath = useMemo(() => {
    return pathname === "/dashboard/purchase/new-purchase-booking-order" ||
           pathname === "/dashboard/purchase/purchase-confirm";
  }, [pathname]);



  // Expose the signed-in user's display name so client-side print/report engines
  // can stamp "Printed / Generated by" with the real user instead of "ERP User".
  useEffect(() => {
    if (typeof window !== "undefined") {
      (window as unknown as { __ERP_USER_NAME__?: string }).__ERP_USER_NAME__ = userName || "";
    }
  }, [userName]);

  useEffect(() => {
    setDrawerOpen(false);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (drawerOpen || mobileOpen)) {
        setDrawerOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [drawerOpen, mobileOpen]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategoryTab, setSelectedCategoryTab] = useState<string>("All");
  const [dbResults, setDbResults] = useState<any[]>([]);
  const [searchingDb, setSearchingDb] = useState(false);

  // Date Filter Dropdown State

  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  // Dynamic entity branding for the sidebar header — resolved from the signed-in
  // scope's country_company_profiles via the shared /api/erp/branding resolver.
  // Never a hard-coded company name.
  const [brandCompany, setBrandCompany] = useState<string | null>(null);
  const [brandScopeLine, setBrandScopeLine] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetchBranding(null)
      .then((b) => {
        const resolved = brandingName(b, lang);
        setBrandCompany(resolved ? resolved.replace(/Daman Business Group/gi, "Damaan Business Group") : null);
        const scope = [b?.countryName].filter(Boolean).join(" · ");
        setBrandScopeLine(scope || null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [lang]);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const [sidebarMenuVisibility, setSidebarMenuVisibility] = useState<SidebarMenuVisibilityMap | null>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const sidebarDefaultVisibility: SidebarMenuVisibilityMap = {
    menu_purchase_stock_section: false
  };

  function resolveMenuRoleScope(): "super_admin" | "country_admin" | "branch_admin" | "agent_user" | null {
    if (!roles || roles.length === 0) return null;
    if (roles.includes("super_admin")) return "super_admin";
    if (roles.includes("country_admin") || roles.includes("country_user")) return "country_admin";
    if (roles.includes("main_branch_admin") || roles.includes("city_branch_admin") || roles.includes("accountant") || roles.includes("cashier")) {
      return "branch_admin";
    }
    if (roles.includes("agent_user")) return "agent_user";
    return "branch_admin";
  }

  useEffect(() => {
    function handleChunkError(event: PromiseRejectionEvent | ErrorEvent) {
      const reason = "reason" in event ? event.reason : (event as ErrorEvent).error;
      const msg = String(reason?.message || reason || "");
      const isChunkError =
        reason?.name === "ChunkLoadError" ||
        msg.includes("Loading chunk") ||
        msg.includes("ChunkLoadError") ||
        msg.includes("failed to fetch") ||
        msg.includes("Failed to fetch dynamically imported module");

      if (isChunkError) {
        const countKey = "erp_auto_chunk_cnt";
        const tsKey = "erp_auto_chunk_ts";
        const now = Date.now();
        const lastTs = parseInt(sessionStorage.getItem(tsKey) || "0", 10);
        let count = parseInt(sessionStorage.getItem(countKey) || "0", 10);

        if (now - lastTs > 15000) count = 0;

        if (count < 3) {
          sessionStorage.setItem(countKey, String(count + 1));
          sessionStorage.setItem(tsKey, String(now));
          if (window.isSecureContext && "serviceWorker" in navigator) {
            navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister())).catch(() => {});
          }
          if ("caches" in window) {
            caches.keys().then((keys) => keys.forEach((k) => caches.delete(k))).catch(() => {});
          }
          let targetRoute: string | null = null;
          try {
            const match = msg.match(/_next\/static\/chunks\/app(\/[^.\?]+?)(?:\/page|\/layout|\/route|-[a-f0-9]+|\.js)/i);
            if (match && match[1]) targetRoute = match[1];
          } catch (e) {}
          const dest = targetRoute || window.location.pathname;
          window.location.replace(dest + (dest.includes("?") ? "&" : "?") + "_v=" + now);
        }
      }
    }

    window.addEventListener("unhandledrejection", handleChunkError);
    window.addEventListener("error", handleChunkError);

    const resetTimer = setTimeout(() => {
      try {
        sessionStorage.removeItem("erp_auto_chunk_cnt");
        sessionStorage.removeItem("erp_auto_chunk_ts");
      } catch {}
    }, 3000);

    return () => {
      clearTimeout(resetTimer);
      window.removeEventListener("unhandledrejection", handleChunkError);
      window.removeEventListener("error", handleChunkError);
    };
  }, [lang]);

  useEffect(() => {
    const scopeKey = resolveMenuRoleScope();
    if (!scopeKey) {
      setSidebarMenuVisibility(null);
      return;
    }

    let cancelled = false;
    async function loadMenuVisibility() {
      let allotments: any = null;

      try {
        const res = await fetch("/api/erp/admin/dashboard-settings", { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        allotments = json?.data?.allotments ?? null;
      } catch {
        allotments = null;
      }

      if (!allotments && typeof window !== "undefined") {
        try {
          const raw = localStorage.getItem("erp_dashboard_allotments_v2");
          allotments = raw ? JSON.parse(raw) : null;
        } catch {
          allotments = null;
        }
      }

      const visibility = {
        ...sidebarDefaultVisibility,
        ...(scopeKey && allotments?.[scopeKey] ? allotments[scopeKey] : {})
      };
      if (!cancelled) setSidebarMenuVisibility(visibility);
    }

    void loadMenuVisibility();
    return () => {
      cancelled = true;
    };
  }, [roles]);

  useEffect(() => {
    const query = searchQuery.trim();
    if (query.length < 2) {
      setDbResults([]);
      return;
    }

    setSearchingDb(true);
    const delayDebounceFn = setTimeout(async () => {
      try {
        const res = await fetch(`/api/erp/search?q=${encodeURIComponent(query)}`);
        const payload = await res.json();
        if (payload?.ok && payload?.data?.results) {
          setDbResults(payload.data.results);
        } else {
          setDbResults([]);
        }
      } catch (err) {
        console.error("Global search error:", err);
        setDbResults([]);
      } finally {
        setSearchingDb(false);
      }
    }, 400);

    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
      if (notificationsRef.current && !notificationsRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredNodes = useMemo(
    () => filterSidebarTree(nodes, roles, permissions ?? null, sidebarMenuVisibility),
    [nodes, roles, permissions, sidebarMenuVisibility]
  );
  // Top-bar heading = the menu section the current page belongs to (it used to say "Dashboard" on every page). Built from the
  // menu the user actually sees (DAMAN_SIDEBAR_ITEMS), translated the same way as the breadcrumb in erp-page-actions.
  const sectionTitle = useMemo(() => {
    type N = { label: string; href?: string; children?: N[] };
    const clean = (h?: string) => (h || "").split("?")[0].replace(/\/$/, "");
    let best: { len: number; label: string } | null = null;
    const visit = (list: N[], top: N) => {
      for (const n of list) {
        const h = clean(n.href);
        if (h && h !== "/dashboard" && (pathname === h || pathname.startsWith(h + "/")) && (!best || h.length > best.len)) best = { len: h.length, label: top.label };
        if (n.children) visit(n.children, top);
      }
    };
    for (const top of DAMAN_SIDEBAR_ITEMS as unknown as N[]) visit([top], top);
    const found = best as { label: string } | null;
    return found ? translateHeader(lang, found.label) : t(lang, "nav.dashboard", "Dashboard");
  }, [pathname, lang]);
  const mobileNavItems = useMemo(() => {
    const roleList = (roles ?? []) as string[];
    const isSuper = roleList.includes("super_admin");
    const home = dashboardForRoles(roleList, { isSuperAdmin: isSuper });
    const routeOk = (href: string) =>
      isSuper || Boolean(permissions?.length && evaluateRouteAccess({ pathname: href, permissions, roles, operationalDomains, canViewFinancials }).allowed);
    const items: Array<{
      key: string;
      href?: string;
      icon: typeof Home;
      label: string;
      active: boolean;
      show: boolean;
      isDrawerTrigger?: boolean;
    }> = [
      { key: "home", href: home, icon: LayoutDashboard, label: t(lang, "nav.dashboard", "Dashboard"), active: pathname === "/dashboard" || pathname === home, show: true },
      // One short word per tab: the long keys ("Total Customers", "Shipping & Clearing", "Open navigation") collided on phones.
      { key: "customers", href: "/dashboard/customers", icon: Users, label: t(lang, "nav.tab_customers", "Customers"), active: pathname.startsWith("/dashboard/customers"), show: routeOk("/dashboard/customers") },
      // /dashboard/shipping-clearing never existed (404 on every page through link prefetch); the real landing page is the Logistics dashboard.
      { key: "shipping", href: "/dashboard/logistics", icon: Truck, label: t(lang, "nav.tab_shipments", "Shipments"), active: ["/dashboard/logistics", "/dashboard/shipping", "/dashboard/clearing-agent"].some((p) => pathname.startsWith(p)), show: routeOk("/dashboard/logistics") },
      { key: "ledgers", href: "/dashboard/ledger/detailed", icon: Coins, label: t(lang, "nav.ledgers", "Ledgers"), active: pathname.startsWith("/dashboard/ledger"), show: routeOk("/dashboard/ledger/detailed") },
      { key: "menu", icon: Menu, label: t(lang, "nav.tab_menu", "Menu"), active: mobileOpen || drawerOpen, show: true, isDrawerTrigger: true },
    ];
    return items.filter((i) => i.show);
  }, [roles, permissions, operationalDomains, canViewFinancials, pathname, lang, mobileOpen, drawerOpen]);

  const roleLabel = useMemo(() => {
    if (!roles || roles.length === 0) return null;

    const labels: Partial<Record<EnterpriseRole, string>> = {
      super_admin: t(lang, "role.super_admin", "Super Admin"),
      super_admin_reports: t(lang, "role.super_admin_reports", "Super Admin Reports Auditor"),
      country_admin: t(lang, "role.country_admin", "Country Admin"),
      country_user: t(lang, "role.country_user", "Country User"),
      main_branch_admin: t(lang, "role.main_branch_admin", "Main Branch Admin"),
      city_branch_admin: t(lang, "role.city_branch_admin", "City Branch Admin"),
      accountant: t(lang, "role.accountant", "Accountant"),
      cashier: t(lang, "role.cashier", "Cashier"),
      agent_user: t(lang, "role.agent_user", "Agent User"),
      staff_user: t(lang, "role.staff_user", "Staff User"),
      auditor_viewer: t(lang, "role.auditor_viewer", "Auditor / Viewer"),
      global_operations_admin: t(lang, "role.global_operations_admin", "Global Operations Admin"),
      country_operations_admin: t(lang, "role.country_operations_admin", "Country Operations Admin"),
      city_operations_admin: t(lang, "role.city_operations_admin", "City Branch Operations Admin"),
      shipping_line_admin: t(lang, "role.shipping_line_admin", "Shipping Line Admin"),
      shipping_line_user: t(lang, "role.shipping_line_user", "Shipping Line User"),
      business_super_admin: t(lang, "role.business_super_admin", "Business Super Admin"),
      shipping_super_admin: t(lang, "role.shipping_super_admin", "Shipping Line Super Admin")
    };

    // virtual (profile-derived) roles first: an operations login must not be labelled with the business role that shares its scope
    for (const role of [...virtualRoles, ...enterpriseRoles] as EnterpriseRole[]) {
      if (roles.includes(role) && labels[role]) return labels[role];
    }

    return (roles[0] && labels[roles[0] as EnterpriseRole]) ?? null;
  }, [roles, lang]);

  const activeScopeLocation = useMemo(() => {
    if (roles?.includes("super_admin") || erpScope.isSuperAdmin) {
      return t(lang, "cpage.all_countries_global" as any, "Global Head Office");
    }
    return (
      erpScope.cityBranchName ||
      erpScope.countryBranchName ||
      erpScope.countryName ||
      erpScope.branchDisplayName ||
      scopeDisplay?.cityBranchName ||
      scopeDisplay?.countryBranchName ||
      scopeDisplay?.countryName ||
      scopeDisplay?.branchDisplayName ||
      null
    );
  }, [roles, erpScope, scopeDisplay, lang]);

  const fullRoleScopeLabel = useMemo(() => {
    const role = roleLabel || t(lang, "nav.administrator", "Administrator");
    if (!activeScopeLocation) return role;
    return `${role} • ${activeScopeLocation}`;
  }, [roleLabel, activeScopeLocation, lang]);

  const searchItems = useMemo(() => {
    return [
      { title: t(lang, "cmd.dashboard_overview" as any, "Dashboard Overview"), titleKey: "cmd.dashboard_overview", category: "Navigation" as const, href: "/dashboard", keywords: "home main landing dashboard overview", icon: LayoutDashboard, tone: "indigo" as const },
      { title: t(lang, "cmd.super_admin_dashboard" as any, "Super Admin Dashboard"), titleKey: "cmd.super_admin_dashboard", category: "Navigation" as const, href: "/dashboard/super-admin", keywords: "super admin dashboard summary stats", icon: ShieldCheck, tone: "emerald" as const },
      { title: t(lang, "cmd.country_admin_dashboard" as any, "Country Admin Dashboard"), titleKey: "cmd.country_admin_dashboard", category: "Navigation" as const, href: "/dashboard/country", keywords: "country admin dashboard summary stats", icon: Globe, tone: "sky" as const },
      { title: t(lang, "cmd.city_branch_dashboard" as any, "City Branch Dashboard"), titleKey: "cmd.city_branch_dashboard", category: "Navigation" as const, href: "/dashboard/city", keywords: "city branch dashboard summary stats", icon: Building2, tone: "amber" as const },
      { title: t(lang, "cmd.customers_directory" as any, "Customers Directory List"), titleKey: "cmd.customers_directory", category: "Modules" as const, href: "/dashboard/settings/customers", keywords: "customers directory clients list accounts", icon: Users, tone: "blue" as const },
      { title: t(lang, "cmd.add_customer" as any, "Add New Customer Profile"), titleKey: "cmd.add_customer", category: "Actions" as const, href: "/dashboard/settings/customers/setup", keywords: "create add new customer account client profile", icon: UserPlus, tone: "emerald" as const },
      { title: t(lang, "cmd.country_branch_setup" as any, "Country Branch Setup"), titleKey: "cmd.country_branch_setup", category: "Modules" as const, href: "/dashboard/new-entry/branch-entry/country-branch", keywords: "country branch office setup creation edit", icon: MapPin, tone: "sky" as const },
      { title: t(lang, "cmd.city_branch_setup" as any, "City Branch Setup"), titleKey: "cmd.city_branch_setup", category: "Modules" as const, href: "/dashboard/new-entry/branch-entry/city-branch", keywords: "city branch office setup creation edit", icon: Building, tone: "violet" as const },
      { title: t(lang, "cmd.super_admin_branch_registry" as any, "Super Admin Branch Registry"), titleKey: "cmd.super_admin_branch_registry", category: "Modules" as const, href: "/dashboard/new-entry/branches/super-admin", keywords: "super admin branch registry setup", icon: Shield, tone: "indigo" as const },
      { title: t(lang, "cmd.user_registration" as any, "User Registration / Management"), titleKey: "cmd.user_registration", category: "Modules" as const, href: "/dashboard/new-entry/users/registration", keywords: "register user employee create edit staff role assignment", icon: UserCheck, tone: "purple" as const },
      { title: t(lang, "cmd.user_journal_log" as any, "User Journal Log Report"), titleKey: "cmd.user_journal_log", category: "Modules" as const, href: "/dashboard/new-entry/users/journal-report", keywords: "user journal log activity report auditing", icon: History, tone: "slate" as const },
      { title: t(lang, "cmd.daily_exchange_rate" as any, "Daily Exchange Rate Manager"), titleKey: "cmd.daily_exchange_rate", category: "Modules" as const, href: "/dashboard/reports/exchange-rate", keywords: "daily exchange rate usd foreign currency update converter settings", icon: Coins, tone: "amber" as const },
      { title: t(lang, "cmd.cash_entry" as any, "Credit & Debit Entries (Cash Entry)"), titleKey: "cmd.cash_entry", category: "Modules" as const, href: "/dashboard/roznamcha/cash-entry", keywords: "cash entry debit credit roznamcha entries post transaction", icon: ArrowLeftRight, tone: "emerald" as const },
      { title: t(lang, "cmd.expenses_bill" as any, "Expenses Bill (Bill Entry)"), titleKey: "cmd.expenses_bill", category: "Modules" as const, href: "/dashboard/roznamcha/expenses-bill", keywords: "expenses bill entry roznamcha tax invoice", icon: Receipt, tone: "rose" as const },
      { title: t(lang, "cmd.money_changer" as any, "Money Changer (Currency Exchange)"), titleKey: "cmd.money_changer", category: "Modules" as const, href: "/dashboard/roznamcha/money-exchange", keywords: "money changer currency exchange buy sell profit loss roznamcha", icon: Repeat, tone: "cyan" as const },
      { title: t(lang, "cmd.roznamcha_all" as any, "Roznamcha All Report Ledger"), titleKey: "cmd.roznamcha_all", category: "Modules" as const, href: "/dashboard/roznamcha/all", keywords: "roznamcha all report transaction logs ledger postings", icon: BookOpen, tone: "indigo" as const },
      { title: t(lang, "cmd.accounts_master" as any, "Accounts Master General Report"), titleKey: "cmd.accounts_master", category: "Modules" as const, href: "/dashboard/accounts", keywords: "accounts master general report setup balance", icon: CreditCard, tone: "blue" as const },
      { title: t(lang, "cmd.create_account" as any, "Create New Account Item"), titleKey: "cmd.create_account", category: "Actions" as const, href: "/dashboard/accounts/setup", keywords: "create add account category chart of accounts asset liability equity", icon: PlusCircle, tone: "emerald" as const },
      { title: t(lang, "cmd.ledger_statement" as any, "Ledger Statement General Report"), titleKey: "cmd.ledger_statement", category: "Modules" as const, href: "/dashboard/ledger/general-report", keywords: "ledger general statement report balance credit debit logs", icon: FileSpreadsheet, tone: "sky" as const },
      { title: t(lang, "cmd.forms_directory" as any, "Master Forms Directory & Audit Report"), titleKey: "cmd.forms_directory" as any, category: "Modules" as const, href: "/dashboard/reports/system-forms-directory", keywords: "forms directory all forms menu catalog report audit timeline pdf download", icon: BookOpen, tone: "indigo" as const },
      { title: t(lang, "cmd.transit_entry" as any, "Transit Entry & Public Report"), titleKey: "cmd.transit_entry", category: "Modules" as const, href: "/dashboard/clearing-agent/transit-entry", keywords: "transit entry public report cargo customs border serial invoice python", icon: Truck, tone: "blue" as const },
      { title: t(lang, "cmd.po_advance_payment" as any, "Purchase Order Advance Payment"), titleKey: "cmd.po_advance_payment", category: "Modules" as const, href: "/dashboard/journal/purchase-order-payment/advance?source=booking", keywords: "purchase order advance payment entries history", icon: BadgePercent, tone: "amber" as const },
      { title: t(lang, "cmd.po_remaining_payment" as any, "Purchase Order Remaining Payment"), titleKey: "cmd.po_remaining_payment", category: "Modules" as const, href: "/dashboard/journal/purchase-order-payment/remaining?source=booking", keywords: "purchase order remaining payment balance entries history", icon: CheckCircle2, tone: "emerald" as const },
      { title: t(lang, "cmd.settings_location" as any, "Settings - Location Nodes Setup"), titleKey: "cmd.settings_location", category: "Settings" as const, href: "/dashboard/settings/location", keywords: "settings location setup country state city area", icon: Compass, tone: "slate" as const },
      { title: t(lang, "cmd.settings_company" as any, "Settings - Enterprise Company Profile"), titleKey: "cmd.settings_company", category: "Settings" as const, href: "/dashboard/settings/company", keywords: "settings company setup legal profile tax registry", icon: Briefcase, tone: "slate" as const }
    ];
  }, [lang]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const isSuperUser = Boolean(roles?.includes("super_admin"));

  // Every page of this login's own menu (Super Admin: all of them; others: what their role allows).
  const menuPages = useMemo(
    () =>
      allowedMenuPages(roles, permissions ?? null, { isShippingScoped, operationalDomains, ledgerVisibility, canViewFinancials }).map((p) => ({
        ...p,
        title: translateHeader(lang, p.label),
        names: pageNames(p.label),
      })),
    [roles, permissions, isShippingScoped, operationalDomains, ledgerVisibility, canViewFinancials, lang]
  );

  const allSearchItems = useMemo(() => {
    const inMenu = new Set(menuPages.map((p) => p.href));
    // the hand-written shortcuts carry extra keywords; offer one only when this login may open its page
    const shortcuts = searchItems.filter(
      (item) =>
        isSuperUser ||
        inMenu.has(item.href) ||
        (!item.href.includes("super-admin") && evaluateRouteAccess({ pathname: item.href, permissions: permissions ?? [], roles, operationalDomains, canViewFinancials }).allowed)
    );
    const listed = new Set(shortcuts.map((item) => item.href));
    const fromMenu = menuPages
      .filter((p) => !listed.has(p.href))
      .map((p) => ({
        title: p.title,
        titleKey: "",
        category: (p.href.startsWith("/dashboard/settings") ? "Settings" : "Modules") as "Navigation" | "Modules" | "Actions" | "Settings",
        href: p.href,
        keywords: `${p.label} ${p.section}`,
        icon: p.href.startsWith("/dashboard/settings") ? Briefcase : BookOpen,
        tone: "slate" as string,
      }));
    return [...shortcuts.map((item) => ({ ...item, tone: item.tone as string })), ...fromMenu];
  }, [menuPages, searchItems, isSuperUser, permissions, roles, operationalDomains, canViewFinancials]);

  const filteredSearchItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allSearchItems;
    // a page is found by its name in any of the five languages (or Roman Urdu); best match first
    const searchable = allSearchItems.map((item) => ({
      href: item.href,
      label: item.title,
      title: item.title,
      section: item.keywords,
      names: [
        ...(menuPages.find((p) => p.href === item.href)?.names ?? []),
        ...(item.titleKey ? SUPPORTED_LANGUAGES_FOR_SEARCH.map((l) => t(l, item.titleKey as any, item.title)) : []),
      ],
    }));
    const rank = new Map(findPages(q, searchable, 30).map((p, i) => [p.href, i] as const));
    return allSearchItems
      .filter((item) => rank.has(item.href) || item.title.toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q))
      .sort((a, b) => (rank.get(a.href) ?? 99) - (rank.get(b.href) ?? 99));
  }, [searchQuery, allSearchItems, menuPages]);

  const categories = ["All", "Navigation", "Modules", "Actions", "Settings"] as const;

  const navigationItems = useMemo(() => filteredSearchItems.filter(i => i.category === "Navigation"), [filteredSearchItems]);
  const moduleItems = useMemo(() => filteredSearchItems.filter(i => i.category === "Modules"), [filteredSearchItems]);
  const actionItems = useMemo(() => filteredSearchItems.filter(i => i.category === "Actions"), [filteredSearchItems]);
  const settingItems = useMemo(() => filteredSearchItems.filter(i => i.category === "Settings"), [filteredSearchItems]);

  const onSelectLink = (href: string) => {
    setSearchOpen(false);
    setSearchQuery("");
    setDbResults([]);
    router.push(href);
  };


  return (
    <ActiveRecordProvider>
      <ScreenTextTranslator lang={lang} />
    <div className="min-h-screen bg-background text-foreground flex">
      {/* Desktop Persistent Sidebar (Collapsible via << Collapse Menu or Menu button) */}
      {!sidebarCollapsed && !topMenu && (
        <aside className="hidden lg:flex h-screen w-[max(275px,18.34rem)] shrink-0 border-e border-slate-200/80 bg-white sticky top-0 z-30 flex-col shadow-xs">
          <DigitalDockPremiumSidebar
            roles={roles ?? null}
            permissions={permissions ?? null}
            isShippingScoped={isShippingScoped}
            operationalDomains={operationalDomains}
            ledgerVisibility={ledgerVisibility}
            canViewFinancials={canViewFinancials}
            brandTitle={brandCompany || "DGT LLC ERP SYSTEM"}
            onToggleCollapse={() => setSidebarCollapsed(true)}
          />
        </aside>
      )}

      {/* Mobile / Tablet Drawer */}
      {(drawerOpen || mobileOpen) && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity duration-300 animate-in fade-in cursor-pointer border-none p-0 outline-none"
            aria-label={t(lang, "nav.close_navigation", "Close navigation")}
            onClick={() => {
              setDrawerOpen(false);
              setMobileOpen(false);
            }}
          />
          <aside className="relative z-50 h-full w-[275px] max-w-[85vw] border-e border-border bg-white shadow-2xl flex flex-col animate-in slide-in-from-left duration-250">
            <button
              type="button"
              onClick={() => { setDrawerOpen(false); setMobileOpen(false); }}
              className="absolute end-3 top-4 z-10 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              aria-label={t(lang, "nav.close_navigation", "Close navigation")}
            >
              <X className="h-4 w-4" />
            </button>
            <DigitalDockPremiumSidebar
              roles={roles ?? null}
              permissions={permissions ?? null}
              isShippingScoped={isShippingScoped}
              operationalDomains={operationalDomains}
              ledgerVisibility={ledgerVisibility}
              canViewFinancials={canViewFinancials}
              brandTitle={brandCompany || "DGT LLC ERP SYSTEM"}
              onNavigate={() => {
                setDrawerOpen(false);
                setMobileOpen(false);
              }}
              onToggleCollapse={() => {
                setDrawerOpen(false);
                setMobileOpen(false);
              }}
            />
          </aside>
        </div>
      )}

      <div className="transition-all duration-300 min-h-screen flex flex-col flex-1 min-w-0">
        <header className="erp-topbar sticky top-0 z-40 border-b border-border/80 bg-background/80 backdrop-blur-md">
          <div className={cn("flex items-center gap-2 sm:gap-4 px-3 sm:px-4 lg:px-6 transition-all duration-200 justify-between", isWizardPath ? "h-16" : "h-14")}>
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="icon"
                className={cn("h-9 w-9 rounded-lg border-border hover:bg-accent hover:text-accent-foreground transition-colors cursor-pointer", topMenu && "lg:hidden")}
                onClick={() => {
                  if (typeof window !== "undefined" && window.innerWidth >= 1024) {
                    setSidebarCollapsed((prev) => !prev);
                  } else {
                    setDrawerOpen((prev) => !prev);
                  }
                }}
                aria-label={t(lang, "nav.open_navigation", "Open navigation")}
              >
                <Menu className="h-4 w-4" aria-hidden />
              </Button>

              <h2 className="text-base font-bold text-foreground hidden sm:block">{sectionTitle}</h2>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 lg:gap-4">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-2 sm:px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted/80 transition-colors cursor-pointer"
                aria-label={t(lang, "nav.search", "Search")}
              >
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="erp-search-label whitespace-nowrap font-semibold text-foreground/80 hidden sm:inline">{t(lang, "nav.search_and_filter", "Search & Filter")}</span>
                <kbd className="erp-search-kbd pointer-events-none hidden h-5 select-none items-center gap-1 rounded border border-border bg-muted px-1.5 font-mono text-[11px] font-medium text-muted-foreground opacity-100 md:flex">
                  <span className="text-xs">⌘</span>K
                </kbd>
              </button>

              <div id={TOPBAR_VIEW_SLOT_ID} className="hidden md:contents" />
              <GlobalCalculator />
              <AiBusinessAssistant pages={menuPages} />

              <div className="relative" ref={notificationsRef}>
                <button
                  type="button"
                  onClick={() => setNotificationsOpen(!notificationsOpen)}
                  aria-label={t(lang, "dashboard.view_notifications", "View notifications")}
                  className="relative p-1.5 rounded-full hover:bg-muted text-muted-foreground transition-colors focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg>
                  <span className="absolute top-1.5 end-1.5 flex h-2 w-2 rounded-full bg-rose-500 ring-2 ring-background" />
                </button>

                {notificationsOpen && (
                  <div className="absolute top-full end-0 mt-2 w-80 rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 z-50">
                    <div className="p-3 border-b border-border flex items-center justify-between bg-muted/40">
                      <span className="font-bold text-xs">{t(lang, "dashboard.system_notifications", "System Notifications")}</span>
                      <span className="text-[11px] bg-primary/10 text-primary font-bold px-2 py-0.5 rounded-full whitespace-nowrap">{t(lang, "dashboard.live", "Live")}</span>
                    </div>
                    <div className="divide-y divide-border/60 max-h-64 overflow-y-auto text-xs">
                      <div className="p-3 hover:bg-muted/50 transition-colors cursor-pointer">
                        <div className="font-semibold text-foreground flex items-center justify-between">
                           <span>{t(lang, "dashboard.roznamcha_cash_active", "Roznamcha Cash Active")}</span>
                           <span className="text-[11px] text-muted-foreground">{t(lang, "dashboard.just_now", "Just now")}</span>
                        </div>
                         <p className="text-[11px] text-muted-foreground mt-0.5">{t(lang, "dashboard.real_time_balances_and_ledger_sync_operational", "Real-time balances and ledger sync operational.")}</p>
                      </div>
                      <div className="p-3 hover:bg-muted/50 transition-colors cursor-pointer">
                        <div className="font-semibold text-foreground flex items-center justify-between">
                           <span>{t(lang, "dashboard.exchange_rates_synced", "Exchange Rates Synced")}</span>
                           <span className="text-[11px] text-muted-foreground">{t(lang, "dashboard.today", "Today")}</span>
                        </div>
                         <p className="text-[11px] text-muted-foreground mt-0.5">{t(lang, "dashboard.intra_day_multi_currency_exchange_tables_updated", "Intra-day multi-currency exchange tables updated.")}</p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="h-8 w-px bg-border hidden sm:block" />

              <div className="flex items-center gap-3 relative" ref={profileMenuRef}>
                <PreferencesControls />
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen(!profileMenuOpen)}
                  className={cn("flex text-start text-xs items-center gap-2 sm:gap-2.5 hover:bg-muted/50 p-1 sm:p-1.5 rounded-lg transition-colors cursor-pointer focus:outline-none")}
                  aria-label={displayUserName}
                >
                  <div className="h-8 w-8 shrink-0 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs shadow-sm">
                    {userName ? userName.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase() : "SA"}
                  </div>
                  {/* name + scope only from xl: with the view toggle in the bar, 640–1279px had no room and the text was cut at the screen edge */}
                  <div className="min-w-0 max-w-[260px] hidden xl:block">
                    <p className="font-bold text-foreground leading-none truncate">{displayUserName}</p>
                    <p className="text-[11px] text-muted-foreground font-medium mt-0.5 truncate" title={fullRoleScopeLabel}>
                      {fullRoleScopeLabel}
                    </p>
                  </div>
                </button>

              {profileMenuOpen && (
                <div className="absolute top-full end-0 mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 z-50">
                  <div className="p-4 border-b border-border bg-muted/30">
                    <p className="font-bold text-sm text-foreground truncate">{userName ? translateScreenText(lang, userName) : t(lang, "common.user", "User")}</p>
                    <p className="text-xs text-muted-foreground mt-0.5 truncate">{userEmail}</p>
                    <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary border border-primary/20 whitespace-nowrap">
                        {roleLabel || t(lang, "nav.administrator", "Administrator")}
                      </span>
                      {activeScopeLocation && (
                        <span className="inline-flex items-center rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          {activeScopeLocation}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="p-4 border-b border-border">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{t(lang, "nav.assigned_permissions", "Assigned Permissions")}</p>
                      {activeScopeLocation && (
                        <span className="text-[11px] font-semibold text-primary truncate max-w-[140px] text-end" title={activeScopeLocation}>{activeScopeLocation}</span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {roles?.map((r, i) => (
                        <span key={i} className="inline-flex items-center rounded bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/50">
                          {t(lang, `role.${r}` as const, r.replace(/_/g, ' '))}
                        </span>
                      ))}
                      {activeScopeLocation && (
                        <span className="inline-flex items-center rounded bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-600 dark:bg-blue-950/30 dark:text-blue-400 border border-blue-100 dark:border-blue-900/50">
                          {activeScopeLocation}
                        </span>
                      )}
                      {(!roles || roles.length === 0) && (
                        <span className="text-xs text-slate-500 italic">{t(lang, "nav.no_role_assigned", "No specific role assigned")}</span>
                      )}
                    </div>
                  </div>

                  <div className="p-2 flex flex-col gap-1">
                    {[
                      ["/dashboard/settings/profile", t(lang, "nav.my_profile", "My Profile"), "bg-blue-50 text-blue-600 dark:bg-blue-950/30 dark:text-blue-400"],
                      ["/dashboard/settings/profile?mode=edit", t(lang, "nav.edit_profile", "Edit Profile"), "bg-cyan-50 text-cyan-600 dark:bg-cyan-950/30 dark:text-cyan-400"],
                      ["/dashboard/settings/profile?panel=password", t(lang, "nav.change_password", "Change Password"), "bg-amber-50 text-amber-600 dark:bg-amber-950/30 dark:text-amber-400"],
                      ["/dashboard/settings/profile?panel=email", t(lang, "nav.change_email", "Change Email"), "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-400"],
                    ].map(([href, label, tone], i) => (
                      <Link
                        key={i}
                        href={href as any}
                        onClick={() => setProfileMenuOpen(false)}
                        className="px-3 py-2 text-xs font-semibold rounded-lg hover:bg-muted text-foreground flex items-center justify-between transition-colors"
                      >
                        <span>{label}</span>
                          <span className={cn("text-[11px] font-bold px-1.5 py-0.5 rounded", tone)}>{t(lang, "dashboard.access", "Access")}</span>
                      </Link>
                    ))}
                  </div>

                  <div className="p-2 border-t border-border bg-muted/10">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        // sessionStorage survives a same-tab navigation, so a live
                        // Support Allow-Once grant would otherwise still read as
                        // "active" for whoever signs into this tab next.
                        try {
                          sessionStorage.removeItem("erp_support_allow_once");
                        } catch {
                          // sessionStorage unavailable — nothing to clear
                        }
                        fetch("/api/erp/auth/logout", { method: "POST" }).then(() => {
                          window.location.href = "/";
                        });
                      }}
                      className="w-full text-left px-3 py-2 text-xs font-semibold rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600 dark:text-red-400 flex items-center gap-3 transition-colors"
                    >
                      {t(lang, "nav.log_out", "Log Out")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
          </div>
          {/* Settings → Menu position = Top: the same menu as a bar with drop-downs (desktop only; phones keep the drawer). */}
          {topMenu ? (
            <div className="hidden lg:block">
              <Suspense fallback={null}>
                <TopMenuBar
                  lang={lang}
                  roles={roles ?? null}
                  permissions={permissions ?? null}
                  isShippingScoped={isShippingScoped}
                  operationalDomains={operationalDomains}
                  ledgerVisibility={ledgerVisibility}
                  canViewFinancials={canViewFinancials}
                />
              </Suspense>
            </div>
          ) : null}
        </header>

        <main data-erp-content className="w-full min-w-0 flex-1 overflow-x-hidden p-3 sm:p-4 lg:p-6 pb-[calc(9rem+env(safe-area-inset-bottom))] lg:pb-6 bg-background">
          <ErpPageActions permissions={permissions} />
          <Suspense fallback={null}><TableCardViewController /></Suspense>
          <FitToScreenGuard />
          <FieldErrorGuard />
          <DashboardContentGate
            pathname={pathname}
            permissions={permissions}
            roles={roles}
            operationalDomains={operationalDomains ?? (isShippingScoped ? ["shipping"] : undefined)}
            canViewFinancials={canViewFinancials}
            lang={lang}
          >
            {children}
          </DashboardContentGate>
        </main>

        {/* Mobile bottom navigation (phones / tablets). Every entry passes the same route policy as the sidebar and the
            server gate, so it never offers a page the login would be refused; Dashboard goes to the login's OWN home. */}
        <nav className="fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-border/80 px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] flex items-center justify-around lg:hidden shadow-lg">
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            if (item.isDrawerTrigger) {
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setMobileOpen((prev) => !prev)}
                  className={cn(
                    "flex min-h-11 min-w-0 flex-1 basis-0 flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors",
                    item.active ? "text-blue-600 dark:text-blue-400" : "text-muted-foreground hover:text-foreground"
                  )}
                  aria-label={item.label}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  <span className="max-w-full truncate px-0.5">{item.label}</span>
                </button>
              );
            }
            return (
              <Link
                key={item.key}
                href={item.href as never}
                className={cn(
                  "flex min-h-11 min-w-0 flex-1 basis-0 flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors",
                  item.active ? "text-blue-600 dark:text-blue-400" : "text-muted-foreground hover:text-foreground"
                )}
                title={item.label}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span className="max-w-full truncate px-0.5">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <CommandDialog open={searchOpen} onOpenChange={setSearchOpen}>
        <CommandInput
          placeholder={t(lang, "nav.type_to_search", "Type to search modules, reports or actions...")}
          value={searchQuery}
          onValueChange={setSearchQuery}
        />
        
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border/70 bg-slate-100/50 dark:bg-slate-900/50 overflow-x-auto text-xs">
          {categories.map((cat) => {
            const count =
              cat === "All"
                ? filteredSearchItems.length + dbResults.length
                : cat === "Navigation"
                ? navigationItems.length
                : cat === "Modules"
                ? moduleItems.length
                : cat === "Actions"
                ? actionItems.length
                : settingItems.length;

            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategoryTab(cat)}
                className={cn(
                  "px-3 py-1.5 rounded-xl font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer shadow-2xs",
                  selectedCategoryTab === cat
                    ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/20"
                    : "bg-white dark:bg-slate-800/80 text-foreground/75 hover:bg-slate-200/80 dark:hover:bg-slate-700 hover:text-foreground border border-slate-200 dark:border-slate-700"
                )}
              >
                <span>{cat === "All" ? t(lang, "common.all_categories", "All Categories") : t(lang, `cmd.cat_${cat.toLowerCase()}` as any, cat)}</span>
                <span className={cn(
                  "px-1.5 py-0.2 rounded-full text-[11px] font-mono",
                  selectedCategoryTab === cat ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-slate-900 text-muted-foreground"
                )}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <CommandList className="max-h-[460px] overflow-y-auto p-2">
          {searchingDb ? (
            <div className="flex items-center justify-center py-12 text-sm text-muted-foreground font-medium">
              <div className="h-5 w-5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin mr-3 shrink-0" />
              {t(lang, "nav.searching_database", "Searching database...")}
            </div>
          ) : (
            <CommandEmpty className="py-12 text-center text-sm text-muted-foreground font-medium">
              {t(lang, "nav.no_matching_results", "No matching modules, actions or records found.")}
            </CommandEmpty>
          )}

          {(selectedCategoryTab === "All" || selectedCategoryTab === "Navigation") && navigationItems.length > 0 && (
            <CommandGroup heading={t(lang, "cmd.cat_navigation", "Navigation")} className="pt-1">
              {navigationItems.map((item, idx) => (
                <CommandItem
                  key={`nav-${idx}`}
                  value={`${searchQuery} ${item.href}`}
                  onSelect={() => onSelectLink(item.href)}
                  className="flex items-center justify-between py-3 px-3.5 cursor-pointer rounded-xl hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 mb-1 transition-all"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-sm shadow-xs",
                      item.tone === "indigo" && "bg-indigo-50 border-indigo-200 text-indigo-600 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-400",
                      item.tone === "emerald" && "bg-emerald-50 border-emerald-200 text-emerald-600 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-400",
                      item.tone === "sky" && "bg-sky-50 border-sky-200 text-sky-600 dark:bg-sky-950/60 dark:border-sky-800 dark:text-sky-400",
                      item.tone === "amber" && "bg-amber-50 border-amber-200 text-amber-600 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-400"
                    )}>
                      <item.icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate text-slate-900 dark:text-slate-100">{item.titleKey ? t(lang, item.titleKey as any, item.title) : item.title}</p>
                      <p className="text-xs text-muted-foreground font-mono truncate">{item.href}</p>
                    </div>
                  </div>
                  <span className="shrink-0 ms-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 px-2 py-0.5 text-[11px] font-extrabold uppercase text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-200 dark:ring-indigo-800 whitespace-nowrap">
                    {t(lang, "dashboard.navigation", "Navigation")}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {(selectedCategoryTab === "All" || selectedCategoryTab === "Modules") && moduleItems.length > 0 && (
            <CommandGroup heading={t(lang, "cmd.cat_modules", "Modules & Reports")} className="pt-1">
              {moduleItems.map((item, idx) => (
                <CommandItem
                  key={`mod-${idx}`}
                  value={`${searchQuery} ${item.href}`}
                  onSelect={() => onSelectLink(item.href)}
                  className="flex items-center justify-between py-3 px-3.5 cursor-pointer rounded-xl hover:bg-sky-50/50 dark:hover:bg-sky-950/20 mb-1 transition-all"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-sm shadow-xs",
                      item.tone === "blue" && "bg-blue-50 border-blue-200 text-blue-600 dark:bg-blue-950/60 dark:border-blue-800 dark:text-blue-400",
                      item.tone === "sky" && "bg-sky-50 border-sky-200 text-sky-600 dark:bg-sky-950/60 dark:border-sky-800 dark:text-sky-400",
                      item.tone === "violet" && "bg-violet-50 border-violet-200 text-violet-600 dark:bg-violet-950/60 dark:border-violet-800 dark:text-violet-400",
                      item.tone === "indigo" && "bg-indigo-50 border-indigo-200 text-indigo-600 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-400",
                      item.tone === "purple" && "bg-purple-50 border-purple-200 text-purple-600 dark:bg-purple-950/60 dark:border-purple-800 dark:text-purple-400",
                      item.tone === "slate" && "bg-slate-100 border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300",
                      item.tone === "amber" && "bg-amber-50 border-amber-200 text-amber-600 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-400",
                      item.tone === "emerald" && "bg-emerald-50 border-emerald-200 text-emerald-600 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-400",
                      item.tone === "rose" && "bg-rose-50 border-rose-200 text-rose-600 dark:bg-rose-950/60 dark:border-rose-800 dark:text-rose-400",
                      item.tone === "cyan" && "bg-cyan-50 border-cyan-200 text-cyan-600 dark:bg-cyan-950/60 dark:border-cyan-800 dark:text-cyan-400"
                    )}>
                      <item.icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate text-slate-900 dark:text-slate-100">{item.titleKey ? t(lang, item.titleKey as any, item.title) : item.title}</p>
                      <p className="text-xs text-muted-foreground font-mono truncate">{item.href}</p>
                    </div>
                  </div>
                  <span className="shrink-0 ms-3 rounded-lg bg-sky-50 dark:bg-sky-950/50 px-2 py-0.5 text-[11px] font-extrabold uppercase text-sky-700 dark:text-sky-300 ring-1 ring-sky-200 dark:ring-sky-800 whitespace-nowrap">
                     {t(lang, "dashboard.module", "Module")}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {(selectedCategoryTab === "All" || selectedCategoryTab === "Actions") && actionItems.length > 0 && (
            <CommandGroup heading={t(lang, "cmd.cat_actions", "Quick Actions")} className="pt-1">
              {actionItems.map((item, idx) => (
                <CommandItem
                  key={`act-${idx}`}
                  value={`${searchQuery} ${item.href}`}
                  onSelect={() => onSelectLink(item.href)}
                  className="flex items-center justify-between py-3 px-3.5 cursor-pointer rounded-xl hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 mb-1 transition-all"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-sm shadow-xs bg-emerald-50 border-emerald-200 text-emerald-600 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-400">
                      <item.icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate text-slate-900 dark:text-slate-100">{item.titleKey ? t(lang, item.titleKey as any, item.title) : item.title}</p>
                      <p className="text-xs text-muted-foreground font-mono truncate">{item.href}</p>
                    </div>
                  </div>
                  <span className="shrink-0 ms-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 text-[11px] font-extrabold uppercase text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200 dark:ring-emerald-800 whitespace-nowrap">
                     {t(lang, "dashboard.action", "Action")}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {(selectedCategoryTab === "All" || selectedCategoryTab === "Settings") && settingItems.length > 0 && (
            <CommandGroup heading={t(lang, "cmd.cat_settings", "Settings & Configuration")} className="pt-1">
              {settingItems.map((item, idx) => (
                <CommandItem
                  key={`set-${idx}`}
                  value={`${searchQuery} ${item.href}`}
                  onSelect={() => onSelectLink(item.href)}
                  className="flex items-center justify-between py-3 px-3.5 cursor-pointer rounded-xl hover:bg-slate-100 dark:hover:bg-slate-900 mb-1 transition-all"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-sm shadow-xs bg-slate-100 border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300">
                      <item.icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate text-slate-900 dark:text-slate-100">{item.titleKey ? t(lang, item.titleKey as any, item.title) : item.title}</p>
                      <p className="text-xs text-muted-foreground font-mono truncate">{item.href}</p>
                    </div>
                  </div>
                  <span className="shrink-0 ms-3 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-extrabold uppercase text-slate-700 dark:text-slate-300 ring-1 ring-slate-200 dark:ring-slate-700 whitespace-nowrap">
                     {t(lang, "dashboard.settings", "Settings")}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {!searchingDb && dbResults.length > 0 && (
            <CommandGroup heading={t(lang, "nav.database_records", "Database Records")} className="pt-1">
              {dbResults.map((item, idx) => (
                <CommandItem
                  key={`db-${idx}`}
                  value={`${searchQuery} ${item.title} ${item.subtitle} ${item.entityId ?? idx}`}
                  onSelect={() => onSelectLink(item.link)}
                  className="flex items-center justify-between py-3 px-3.5 cursor-pointer rounded-xl hover:bg-blue-50/50 dark:hover:bg-blue-950/20 mb-1 transition-all"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-xs font-black bg-blue-50 border-blue-200 text-blue-600 dark:bg-blue-950/60 dark:border-blue-800 dark:text-blue-400 uppercase">
                      {item.entityType.substring(0, 3)}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate text-slate-900 dark:text-slate-100">{item.title}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {item.subtitle} {item.matchedField ? `(${t(lang, "rc.search.matched", "Matched")}: ${translateHeader(lang, item.matchedField)})` : ""}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 ms-3 rounded-lg bg-blue-50 dark:bg-blue-950/50 px-2 py-0.5 text-[11px] font-extrabold uppercase text-blue-700 dark:text-blue-300 ring-1 ring-blue-200 dark:ring-blue-800 whitespace-nowrap">
                    {item.labelKey ? t(lang, item.labelKey, item.entityType) : translateHeader(lang, String(item.entityType).replace(/_/g, " "))}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>

        {/* Global Spotlight Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t border-border/80 bg-slate-50/90 dark:bg-slate-900/90 text-[11px] font-medium text-muted-foreground">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[11px] shadow-2xs">↑</kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[11px] shadow-2xs">↓</kbd>
              <span>{t(lang, "common.navigate", "Navigate")}</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[11px] shadow-2xs">↵</kbd>
              <span>{t(lang, "common.select", "Select")}</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[11px] shadow-2xs">ESC</kbd>
              <span>{t(lang, "common.close", "Close")}</span>
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>{t(lang, "nav.erp_spotlight", "ERP Enterprise Spotlight Search")}</span>
          </div>
        </div>
      </CommandDialog>
    </div>
    </ActiveRecordProvider>
  );
}
