import { describe, expect, it } from "vitest";
import { asksWhereOrHow, findPages } from "@/lib/search/page-finder";
import { allowedMenuPages } from "@/components/layout/digital-dock-premium-sidebar";

const page = (href: string, label: string, section = "") => ({ href, label, title: label, section });
const pages = [
  page("/c", "Cash Entry", "Roznamcha"),
  page("/e", "Expenses Bill", "Roznamcha"),
  page("/a", "New Account Setup", "New Entry Accounts & Ledger Setup"),
  page("/u", "User Registration", "New Entry User Accounts"),
  page("/s", "Sales Order", "Sales"),
];

describe("findPages", () => {
  it.each([
    ["Where is the cash entry form?", "/c"],
    ["کیش انٹری کیسے کریں", "/c"],
    ["kharcha ki entry kahan hai", "/e"],
    ["نیا کھاتہ کیسے بنائیں", "/a"],
    ["how to add a user", "/u"],
    ["فروخت", "/s"],
  ])("finds the page for %s", (question, href) => {
    expect(findPages(question, pages)[0]?.href).toBe(href);
  });

  it("returns nothing for words no page carries", () => {
    expect(findPages("zzzz qqqq", pages)).toEqual([]);
  });

  it("only treats where/how/form questions as page questions", () => {
    expect(asksWhereOrHow("کیش انٹری کیسے کریں")).toBe(true);
    expect(asksWhereOrHow("What is our cash position?")).toBe(false);
  });
});

describe("allowedMenuPages", () => {
  it("gives the Super Admin pages a branch admin does not get", () => {
    const superPages = allowedMenuPages(["super_admin"], ["*:*"]).map((p) => p.href);
    const branchPages = allowedMenuPages(["city_branch_admin"], ["accounts:read"]).map((p) => p.href);
    expect(superPages).toContain("/dashboard/new-entry/branches/super-admin");
    expect(branchPages).not.toContain("/dashboard/new-entry/branches/super-admin");
    expect(superPages.length).toBeGreaterThan(branchPages.length);
    expect(new Set(superPages).size).toBe(superPages.length);
  });
});
