import { describe, it, expect } from "vitest";
import { canSeeWhatsAppRow, limitToViewer, type WhatsAppViewer } from "@/lib/whatsapp/visibility";

const viewer = (over: Partial<WhatsAppViewer>): WhatsAppViewer => ({
  isSuperAdmin: false, roles: [], countryIds: [], countryBranchIds: [], cityBranchIds: [], ...over,
});
const companyWide = { country_id: null, country_branch_id: null, city_branch_id: null };
const dubai = { country_id: "ae", country_branch_id: "ae-main", city_branch_id: "dxb" };
const quetta = { country_id: "pk", country_branch_id: "pk-main", city_branch_id: "uet" };

describe("who may see a WhatsApp row", () => {
  it("shows the Super Admin every row, the company-wide one included", () => {
    const sa = viewer({ isSuperAdmin: true });
    for (const row of [companyWide, dubai, quetta]) expect(canSeeWhatsAppRow(sa, row)).toBe(true);
  });

  it("keeps a branch user to their own branch", () => {
    const user = viewer({ countryIds: ["ae"], cityBranchIds: ["dxb"] });
    expect(canSeeWhatsAppRow(user, dubai)).toBe(true);
    expect(canSeeWhatsAppRow(user, { ...dubai, city_branch_id: "other" })).toBe(false);
    expect(canSeeWhatsAppRow(user, quetta)).toBe(false);
    expect(canSeeWhatsAppRow(user, companyWide)).toBe(false);
  });

  it("gives a Country Admin the whole country and nothing beyond it", () => {
    const admin = viewer({ roles: ["country_admin"], countryIds: ["pk"] });
    expect(canSeeWhatsAppRow(admin, quetta)).toBe(true);
    expect(canSeeWhatsAppRow(admin, dubai)).toBe(false);
    expect(canSeeWhatsAppRow(admin, companyWide)).toBe(false);
  });

  it("matches nothing for a viewer without any branch or country grant", () => {
    const calls: string[] = [];
    const query = { or(filter: string) { calls.push(filter); return this; } };
    limitToViewer(query, viewer({ countryIds: ["ae"] }));
    expect(calls).toEqual(["id.is.null"]);
  });
});
