/**
 * Dashboard layout engine — ONE shared contract for the four role dashboards (owner design, 28 Dec 2026).
 *
 *   Roles ............ "super_admin" | "country_admin" | "branch" | "shipping_line"   (DashboardRole)
 *   Storage .......... table public.dashboard_layouts (migration 20261304_dashboard_layouts.sql): one row per role,
 *                      column `config` jsonb = DashboardLayoutConfig { order, hidden, sizes, theme, updated_at, updated_by, updated_by_name }.
 *                      theme = { color: "#rrggbb", hero: "grad"|"solid"|"light", cards: "fill"|"line"|"mono" } — "Design & colour"
 *                      of that role's dashboard (owner-approved demo 29 Dec 2026); missing / invalid → the role's own colour, grad, fill.
 *                      Server read/write: lib/dashboard/layout-store.ts (direct Postgres, never the client).
 *   API .............. GET  /api/erp/admin/dashboard-settings/layout?role=<role>  → { role, config, catalogue }
 *                           (Super Admin: any role; everyone else: only the role(s) their own login belongs to)
 *                      PUT  /api/erp/admin/dashboard-settings/layout  body { role, order, hidden, sizes, theme }   (Super Admin only)
 *   Client hook ...... useDashboardLayout(role, initial?)  — lib/dashboard/use-dashboard-layout.ts
 *   Renderer ......... <DashboardGrid role config renderers={{ id: (size) => node }} />  — components/dashboard/dashboard-grid.tsx
 *                      3 columns → 2 (≤1100px) → 1 (≤700px). Size 1 = one column, 2 = two columns, 3 = full row.
 *   Settings forms ... /dashboard/settings/dashboard-{super-admin|country-admin|branch|shipping-line}
 *                      (one component: features/dashboard/components/dashboard-layout-settings.tsx)
 *
 * HOW TO ADD A WIDGET (Country / Branch / Shipping Line developers):
 *   1. Add (or keep) its entry in DASHBOARD_CATALOGUE[role] below: { id, titleKey, title, descKey, desc, defaultSize }.
 *      Keys live in lib/i18n/ui.ts under "dashk.w.<role>.<id>.title" / ".desc" in ALL FIVE languages.
 *   2. In the role's dashboard view, pass a renderer for that id to <DashboardGrid renderers={{ myId: (size) => <section…/> }} />.
 *      Wrap the body in <DashCard size={size} title=… sub=…> (components/dashboard/dashboard-kit.tsx) so the width class is applied.
 *   3. Nothing else: the settings page, order, hide/show and width come from the catalogue automatically. A saved layout that does not
 *      know a new id puts it at the end (shown, default size); ids removed from the catalogue are dropped when read (mergeLayout).
 *   Real data only: when a figure has no source in the ERP, render 0 / "—", never a sample number.
 */

export const DASHBOARD_ROLES = ["super_admin", "country_admin", "branch", "shipping_line"] as const;
export type DashboardRole = (typeof DASHBOARD_ROLES)[number];
export type WidgetSize = 1 | 2 | 3;

export type DashboardWidgetDef = {
  id: string;
  /** central i18n key of the block title (lib/i18n/ui.ts) */
  titleKey: string;
  /** English fallback of the title */
  title: string;
  descKey: string;
  desc: string;
  defaultSize: WidgetSize;
};

export const DASHBOARD_HERO_STYLES = ["grad", "solid", "light"] as const;
export const DASHBOARD_CARD_STYLES = ["fill", "line", "mono"] as const;
export type DashboardHeroStyle = (typeof DASHBOARD_HERO_STYLES)[number];
export type DashboardCardStyle = (typeof DASHBOARD_CARD_STYLES)[number];
/** "Design & colour" of one role dashboard: main colour (top band, buttons, highlights), top band style, number card style. */
export type DashboardTheme = { color: string; hero: DashboardHeroStyle; cards: DashboardCardStyle };

/** The 8 preset colours of the Design & colour card (owner-approved demo, variable TH of dash5.js). Names: dashk.th.c.<id>. */
export const DASHBOARD_THEME_PRESETS: ReadonlyArray<{ id: string; name: string; color: string }> = [
  { id: "royal_blue", name: "Royal blue", color: "#1d4ed8" },
  { id: "teal", name: "Teal", color: "#0e7490" },
  { id: "purple", name: "Purple", color: "#7c3aed" },
  { id: "green", name: "Green", color: "#15803d" },
  { id: "maroon", name: "Maroon", color: "#9f1239" },
  { id: "gold", name: "Gold", color: "#b45309" },
  { id: "slate", name: "Slate", color: "#334155" },
  { id: "navy", name: "Navy", color: "#1e3a8a" }
];

export type DashboardLayoutConfig = {
  order: string[];
  hidden: string[];
  sizes: Record<string, WidgetSize>;
  theme: DashboardTheme;
  updated_at: string | null;
  updated_by: string | null;
  updated_by_name?: string | null;
};

type Row = [id: string, title: string, desc: string, size: WidgetSize];
const def = (role: DashboardRole, [id, title, desc, defaultSize]: Row): DashboardWidgetDef => ({
  id,
  titleKey: `dashk.w.${role}.${id}.title`,
  title,
  descKey: `dashk.w.${role}.${id}.desc`,
  desc,
  defaultSize
});

/** The blocks of each role dashboard, in their default order (exactly the owner-approved demo, variable W of dash5.js). */
export const DASHBOARD_CATALOGUE: Record<DashboardRole, DashboardWidgetDef[]> = {
  super_admin: ([
    ["hero", "Welcome band", "Role, date, total position in USD", 3],
    ["kpi", "Key business indicators", "Countries, branches, users, customers, suppliers, purchases", 3],
    ["fin", "Financial overview", "Sales, purchase, receivable, payable, cash & bank", 3],
    ["svp", "Sales vs Purchase (12 months)", "Monthly bars, USD", 2],
    ["share", "Country share of sales", "Which country sells most", 1],
    ["ctab", "Country performance", "One row per country, click to open", 3],
    ["stock", "Stock pipeline", "Booked → loaded → on the way → in warehouse → sold", 2],
    ["appr", "Pending approvals", "Edits, deletes, new accounts waiting", 1],
    ["roz", "Today’s Roznamcha", "Latest cash, bank and journal entries", 2],
    ["fx", "Exchange rates", "Today’s USD rates", 1],
    ["live", "Live users", "Who is working now", 1],
    ["quick", "Quick actions", "Shortcuts to the most used forms", 2]
  ] as Row[]).map((r) => def("super_admin", r)),
  country_admin: ([
    ["hero", "Welcome band", "Country, date, position in own currency", 3],
    ["kpi", "Country indicators", "Branches, users, customers, suppliers, purchases", 3],
    ["fin", "Financial overview", "Sales, purchase, receivable, payable, cash & bank", 3],
    ["svp", "Sales vs Purchase (12 months)", "Monthly bars, own currency", 2],
    ["share", "Branch share of sales", "Which branch sells most", 1],
    ["btab", "Branch performance", "One row per branch, click to open", 3],
    ["stock", "Stock pipeline", "Booked → loaded → on the way → in warehouse → sold", 2],
    ["appr", "Pending approvals", "From this country’s branches", 1],
    ["roz", "Today’s Roznamcha", "Latest entries in this country", 2],
    ["fx", "Exchange rates", "Today’s rates", 1],
    ["live", "Live users", "Users working now", 1],
    ["quick", "Quick actions", "Shortcuts", 2]
  ] as Row[]).map((r) => def("country_admin", r)),
  branch: ([
    ["hero", "Welcome band", "Branch, date, today’s cash position", 3],
    ["today", "Today at the branch", "Cash in, cash out, bank, entries", 3],
    ["fin", "Branch balances", "Receivable, payable, cash, bank", 3],
    ["roz", "Today’s Roznamcha", "Every entry of today", 2],
    ["wh", "Warehouse stock", "Balance per warehouse", 1],
    ["load", "Loadings & receiving", "Pending loadings and arrivals", 2],
    ["appr", "My pending approvals", "Entries waiting for approval", 1],
    ["svp", "Sales vs Purchase (12 months)", "Monthly bars", 2],
    ["live", "Users online", "Branch users working now", 1],
    ["quick", "Quick actions", "Cash entry, purchase, sales, loading", 3]
  ] as Row[]).map((r) => def("branch", r)),
  shipping_line: ([
    ["hero", "Welcome band", "Network, date, containers moving", 3],
    ["skpi", "Shipment indicators", "In transit, at port, customs, arrived, delayed", 3],
    ["ship", "Live shipments", "Container, goods, route, mode, status, ETA", 3],
    ["mode", "By transport mode", "Sea, road, rail, air", 1],
    ["route", "Busiest routes", "Top routes this month", 1],
    ["cus", "Customs & clearing", "Waiting clearance and duty", 1],
    ["orders", "Customer orders", "Open orders by stage", 2],
    ["bills", "Transport & clearing bills", "Unpaid bills to carriers and agents", 1],
    ["ctry", "Country hubs", "Shipments per country", 2],
    ["quick", "Quick actions", "New order, tracking, bills", 1]
  ] as Row[]).map((r) => def("shipping_line", r))
};

/** Per-role labels, colours and routes (settings tab names follow the owner's wording). */
export const DASHBOARD_ROLE_META: Record<
  DashboardRole,
  { labelKey: string; label: string; settingKey: string; setting: string; scopeKey: string; scope: string; color: string; settingsHref: string; dashboardHref: string }
> = {
  super_admin: {
    labelKey: "dashk.role.super_admin", label: "Super Admin",
    settingKey: "dashk.setting.super_admin", setting: "Dashboard Super Admin Setting",
    scopeKey: "dashk.scope.super_admin", scope: "All countries",
    color: "#1d4ed8", settingsHref: "/dashboard/settings/dashboard-super-admin", dashboardHref: "/dashboard/super-admin"
  },
  country_admin: {
    labelKey: "dashk.role.country_admin", label: "Country Admin",
    settingKey: "dashk.setting.country_admin", setting: "Dashboard Country Admin Setting",
    scopeKey: "dashk.scope.country_admin", scope: "Own country",
    color: "#0e7490", settingsHref: "/dashboard/settings/dashboard-country-admin", dashboardHref: "/dashboard/country"
  },
  branch: {
    labelKey: "dashk.role.branch", label: "Branch Admin",
    settingKey: "dashk.setting.branch", setting: "Dashboard Branch Setting",
    scopeKey: "dashk.scope.branch", scope: "Own branch",
    color: "#7c3aed", settingsHref: "/dashboard/settings/dashboard-branch", dashboardHref: "/dashboard/city"
  },
  shipping_line: {
    labelKey: "dashk.role.shipping_line", label: "Shipping Line",
    settingKey: "dashk.setting.shipping_line", setting: "Dashboard Shipping Line Setting",
    scopeKey: "dashk.scope.shipping_line", scope: "Global shipping network",
    color: "#0f766e", settingsHref: "/dashboard/settings/dashboard-shipping-line", dashboardHref: "/dashboard/super-admin/shipping-line"
  }
};

export function isDashboardRole(value: unknown): value is DashboardRole {
  return typeof value === "string" && (DASHBOARD_ROLES as readonly string[]).includes(value);
}

export function defaultTheme(role: DashboardRole): DashboardTheme {
  return { color: DASHBOARD_ROLE_META[role].color, hero: "grad", cards: "fill" };
}

/** Clean a stored / posted theme: colour must be a #rgb / #rrggbb hex (returned as lower-case #rrggbb); unknown styles → defaults. */
export function mergeTheme(role: DashboardRole, raw: unknown): DashboardTheme {
  const base = defaultTheme(role);
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, unknown>;
  let color = base.color;
  if (typeof r.color === "string") {
    const v = r.color.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(v)) color = v;
    else if (/^#[0-9a-f]{3}$/.test(v)) color = `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  }
  const hero = (DASHBOARD_HERO_STYLES as readonly unknown[]).includes(r.hero) ? (r.hero as DashboardHeroStyle) : base.hero;
  const cards = (DASHBOARD_CARD_STYLES as readonly unknown[]).includes(r.cards) ? (r.cards as DashboardCardStyle) : base.cards;
  return { color, hero, cards };
}

export function defaultLayout(role: DashboardRole): DashboardLayoutConfig {
  return { order: DASHBOARD_CATALOGUE[role].map((w) => w.id), hidden: [], sizes: {}, theme: defaultTheme(role), updated_at: null, updated_by: null, updated_by_name: null };
}

const isSize = (v: unknown): v is WidgetSize => v === 1 || v === 2 || v === 3;

/**
 * Clean any stored / posted value against the role's catalogue: unknown ids dropped, duplicates removed,
 * new catalogue ids appended (shown, default size), sizes limited to 1|2|3. Never throws.
 */
export function mergeLayout(role: DashboardRole, raw: unknown): DashboardLayoutConfig {
  const base = defaultLayout(role);
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<Record<keyof DashboardLayoutConfig, unknown>>;
  const known = new Set(base.order);
  const order: string[] = [];
  if (Array.isArray(r.order)) for (const id of r.order) if (typeof id === "string" && known.has(id) && !order.includes(id)) order.push(id);
  for (const id of base.order) if (!order.includes(id)) order.push(id);
  const hidden = Array.isArray(r.hidden) ? [...new Set(r.hidden.filter((id): id is string => typeof id === "string" && known.has(id)))] : [];
  const sizes: Record<string, WidgetSize> = {};
  if (r.sizes && typeof r.sizes === "object") {
    for (const [id, v] of Object.entries(r.sizes as Record<string, unknown>)) {
      const n = typeof v === "string" ? Number(v) : v;
      if (known.has(id) && isSize(n)) sizes[id] = n;
    }
  }
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  return { order, hidden, sizes, theme: mergeTheme(role, r.theme), updated_at: str(r.updated_at), updated_by: str(r.updated_by), updated_by_name: str(r.updated_by_name) };
}

export function widgetSize(role: DashboardRole, config: DashboardLayoutConfig, id: string): WidgetSize {
  return config.sizes[id] ?? DASHBOARD_CATALOGUE[role].find((w) => w.id === id)?.defaultSize ?? 1;
}

/** The blocks to draw, in saved order, with their width. */
export function visibleWidgets(role: DashboardRole, config: DashboardLayoutConfig): Array<{ def: DashboardWidgetDef; size: WidgetSize }> {
  const byId = new Map(DASHBOARD_CATALOGUE[role].map((w) => [w.id, w]));
  return config.order
    .filter((id) => !config.hidden.includes(id) && byId.has(id))
    .map((id) => ({ def: byId.get(id)!, size: widgetSize(role, config, id) }));
}

const COUNTRY_ROLES = ["country_admin", "country_user", "business_super_admin", "country_operations_admin"];
const SHIPPING_ROLES = ["shipping_super_admin", "global_operations_admin", "city_operations_admin", "shipping_line_admin", "shipping_line_user", "agent_user"];

/** Which dashboard layouts a login may read (GET). Super Admin reads all. */
export function dashboardRolesForSession(session: { isSuperAdmin: boolean; roles: readonly string[] }): DashboardRole[] {
  if (session.isSuperAdmin) return [...DASHBOARD_ROLES];
  const out = new Set<DashboardRole>();
  for (const r of session.roles) {
    if (r === "super_admin") out.add("super_admin");
    else if (COUNTRY_ROLES.includes(r)) out.add("country_admin");
    else if (SHIPPING_ROLES.includes(r)) out.add("shipping_line");
    else out.add("branch");
  }
  return [...out];
}
