import { describe, expect, it } from "vitest";
import {
  DASHBOARD_CATALOGUE, DASHBOARD_ROLE_META, DASHBOARD_ROLES, DASHBOARD_THEME_PRESETS, dashboardRolesForSession, defaultLayout, mergeLayout, visibleWidgets, widgetSize
} from "@/lib/dashboard/layout";
import { t } from "@/lib/i18n/ui";

describe("dashboard layout engine", () => {
  it("has the owner-approved catalogue for all four roles", () => {
    expect(DASHBOARD_CATALOGUE.super_admin.map((w) => w.id)).toEqual(["hero", "kpi", "fin", "svp", "share", "ctab", "stock", "appr", "roz", "fx", "live", "quick"]);
    expect(DASHBOARD_CATALOGUE.country_admin.map((w) => w.id)).toContain("btab");
    expect(DASHBOARD_CATALOGUE.branch.map((w) => w.id)).toEqual(["hero", "today", "fin", "roz", "wh", "load", "appr", "svp", "live", "quick"]);
    expect(DASHBOARD_CATALOGUE.shipping_line).toHaveLength(10);
  });

  it("every block title and description is in the central dictionary in five languages", () => {
    for (const role of DASHBOARD_ROLES) {
      for (const w of DASHBOARD_CATALOGUE[role]) {
        for (const lang of ["ur", "ar", "fa", "ps"] as const) {
          expect(t(lang, w.titleKey, "")).not.toBe("");
          expect(t(lang, w.titleKey, "")).not.toBe(w.title);
          expect(t(lang, w.descKey, "")).not.toBe(w.desc);
        }
      }
    }
  });

  it("merges a saved value with the catalogue (unknown ids dropped, new ids appended, sizes 1|2|3)", () => {
    const c = mergeLayout("super_admin", { order: ["roz", "ghost", "hero", "roz"], hidden: ["fx", "ghost"], sizes: { roz: 3, hero: 9, kpi: "1" } });
    expect(c.order.slice(0, 2)).toEqual(["roz", "hero"]);
    expect(c.order).toHaveLength(12);
    expect(c.hidden).toEqual(["fx"]);
    expect(c.sizes).toEqual({ roz: 3, kpi: 1 });
    expect(widgetSize("super_admin", c, "svp")).toBe(2);
    expect(visibleWidgets("super_admin", c).map((w) => w.def.id)).not.toContain("fx");
    expect(mergeLayout("branch", null)).toEqual(defaultLayout("branch"));
  });

  it("cleans the saved Design & colour (hex only, known styles, role colour by default)", () => {
    expect(defaultLayout("country_admin").theme).toEqual({ color: DASHBOARD_ROLE_META.country_admin.color, hero: "grad", cards: "fill" });
    expect(mergeLayout("super_admin", { theme: { color: "#9F1239", hero: "solid", cards: "line" } }).theme).toEqual({ color: "#9f1239", hero: "solid", cards: "line" });
    expect(mergeLayout("branch", { theme: { color: "#abc", hero: "light", cards: "mono" } }).theme).toEqual({ color: "#aabbcc", hero: "light", cards: "mono" });
    expect(mergeLayout("shipping_line", { theme: { color: "red;background:url(x)", hero: "neon", cards: 3 } }).theme).toEqual(defaultLayout("shipping_line").theme);
    expect(mergeLayout("super_admin", { order: ["hero"] }).theme.color).toBe("#1d4ed8");
    expect(DASHBOARD_THEME_PRESETS.map((p) => p.color)).toEqual(["#1d4ed8", "#0e7490", "#7c3aed", "#15803d", "#9f1239", "#b45309", "#334155", "#1e3a8a"]);
  });

  it("lets each login read only its own role dashboards; Super Admin reads all", () => {
    expect(dashboardRolesForSession({ isSuperAdmin: true, roles: [] })).toEqual([...DASHBOARD_ROLES]);
    expect(dashboardRolesForSession({ isSuperAdmin: false, roles: ["country_admin"] })).toEqual(["country_admin"]);
    expect(dashboardRolesForSession({ isSuperAdmin: false, roles: ["city_branch_admin"] })).toEqual(["branch"]);
    expect(dashboardRolesForSession({ isSuperAdmin: false, roles: ["shipping_line_admin"] })).toEqual(["shipping_line"]);
  });
});
