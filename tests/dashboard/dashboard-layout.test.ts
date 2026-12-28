import { describe, expect, it } from "vitest";
import {
  DASHBOARD_CATALOGUE, DASHBOARD_ROLES, dashboardRolesForSession, defaultLayout, mergeLayout, visibleWidgets, widgetSize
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

  it("lets each login read only its own role dashboards; Super Admin reads all", () => {
    expect(dashboardRolesForSession({ isSuperAdmin: true, roles: [] })).toEqual([...DASHBOARD_ROLES]);
    expect(dashboardRolesForSession({ isSuperAdmin: false, roles: ["country_admin"] })).toEqual(["country_admin"]);
    expect(dashboardRolesForSession({ isSuperAdmin: false, roles: ["city_branch_admin"] })).toEqual(["branch"]);
    expect(dashboardRolesForSession({ isSuperAdmin: false, roles: ["shipping_line_admin"] })).toEqual(["shipping_line"]);
  });
});
