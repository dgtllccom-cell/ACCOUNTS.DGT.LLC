import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ row: null as null | { id: string; setting_value: string }, superAdmin: true }));
vi.mock("@/lib/auth/session", () => ({ requireErpSession: async () => ({ userId: "u1", isSuperAdmin: db.superAdmin }) }));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.row, error: null }) }) }),
      insert: async (v: { setting_value: string }) => { db.row = { id: "1", setting_value: v.setting_value }; return { error: null }; },
      update: (v: { setting_value: string }) => ({ eq: async () => { db.row!.setting_value = v.setting_value; return { error: null }; } }),
    }),
  }),
}));

import { GET, PUT } from "@/app/api/erp/settings/print-designs/route";
import { englishTitle } from "@/lib/i18n/print-documents";
import { t } from "@/lib/i18n/ui";
import { DEFAULT_FORM_DESIGN, applyFormDesign, canChangeDesign, cleanFormDesign, designMargin, formKeyOf, formSheetMm, isRedesigned } from "@/lib/print-templates/form-design";
import { paginateDocument, paperSizeMm } from "@/lib/reports/print-paginate";
import { printDomFragmentViaModal, printScreen } from "@/lib/reports/print-dom-fragment";
import { printStore } from "@/lib/store/print-store";

const html = '<!doctype html><html dir="rtl"><head><style>@page{size:A4}</style></head><body><h1>Bill</h1><table><thead><tr><th>Amount</th></tr></thead><tbody><tr><td>1,250.00</td></tr></tbody></table></body></html>';
const put = (body: unknown) => PUT({ json: async () => body } as never);

describe("form design", () => {
  it("leaves the document exactly as it is until a design is chosen", () => {
    expect(applyFormDesign(html, DEFAULT_FORM_DESIGN)).toBe(html);
    expect(isRedesigned({ ...DEFAULT_FORM_DESIGN, orientation: "landscape" })).toBe(false);
  });

  it("adds only a stylesheet and the page mark", () => {
    const out = applyFormDesign(html, { ...DEFAULT_FORM_DESIGN, design: "modern" });
    expect(out.replace(/<style data-erp-form-design[\s\S]*?<\/style>/, "").replace(' data-erp-paginate="true"', "")).toBe(html);
  });

  it("never changes documents whose pages are fixed by rule", () => {
    for (const mark of ['data-erp-fixed-a4-pages="2"', 'data-erp-linked-payment-statement="true"', 'data-voucher-portrait="true"']) {
      const fixed = html.replace("<html", `<html ${mark}`);
      expect(canChangeDesign(fixed)).toBe(false);
      expect(applyFormDesign(fixed, { ...DEFAULT_FORM_DESIGN, design: "modern" })).toBe(fixed);
    }
  });

  it("keeps unsafe settings out of the page", () => {
    const d = cleanFormDesign({ design: "x", paper: "y", accent: "red;}", textSize: 9999, marginMm: -4, orientation: "up", watermark: '</style><script>"x' })!;
    expect(d).toMatchObject({ design: "original", paper: "a4", textSize: 140, marginMm: 3 });
    expect(d.accent).toBeUndefined();
    expect(applyFormDesign(html, d)).not.toContain("<script>");
    expect(cleanFormDesign("x")).toBeNull();
  });

  it("gives the same form one key for every bill, and different forms different keys", () => {
    const key = (title: string, pathname = "/dashboard/sales/booking") => formKeyOf({ pathname, title });
    expect(key("Sales Invoice - SB-1042")).toBe(key("Sales Invoice - SB-2001", "/dashboard/sales/8f0c1/booking"));
    expect(key("Sales Invoice - 1")).not.toBe(key("Packing List - 1"));
  });

  it.each(["ur", "ar", "fa", "ps"])("recognises a form title written in %s", (lang) => {
    expect(englishTitle(t(lang, "purchase.header_order_title"))).toBe("Purchase Booking Order");
  });

  it("uses the chosen paper, turned the chosen way", () => {
    const d = { ...DEFAULT_FORM_DESIGN, paper: "a5" };
    expect(paperSizeMm("landscape", formSheetMm(d, "landscape"))).toEqual({ w: 210, h: 148 });
    expect(designMargin({ ...d, design: "strip", marginMm: 3 })).toBe(8);
  });

  it("starts each page of a many-page document on its own sheet", () => {
    const doc = new DOMParser().parseFromString('<body><div class="page">one</div><div class="page p2">two</div></body>', "text/html");
    const run = (releaseHeights: boolean) => paginateDocument(doc.cloneNode(true) as Document, { orientation: "portrait", rtl: false, pageLabel: String, releaseHeights, measureHeight: () => 10, measureWidth: () => 10, stacksVertically: () => true }).pageCount;
    expect(run(true)).toBe(2);
    expect(run(false)).toBe(1);
  });
});

describe("designs kept for everyone", () => {
  beforeEach(() => { db.row = null; db.superAdmin = true; });

  it("lets only Super Admin change them", async () => {
    db.superAdmin = false;
    expect((await put({ key: "a|b", design: { design: "modern" } })).status).toBe(403);
    expect(db.row).toBeNull();
    expect((await (await GET()).json()).data).toEqual({ designs: {}, canShare: false });
  });

  it("keeps each form apart and removes one without the others", async () => {
    await put({ key: "a|bill", design: { design: "modern" } });
    await put({ key: "a|ledger", design: { design: "boxed", paper: "a5" } });
    expect((await (await GET()).json()).data.designs).toMatchObject({ "a|bill": { design: "modern" }, "a|ledger": { design: "boxed", paper: "a5" } });
    await put({ key: "a|bill", design: null });
    expect(Object.keys((await (await GET()).json()).data.designs)).toEqual(["a|ledger"]);
  });

  it("refuses a missing name or design", async () => {
    expect((await put({ key: "", design: null })).status).toBe(400);
    expect((await put({ key: "a|b", design: "x" })).status).toBe(400);
    expect((await put({ key: "__proto__", design: {} })).status).toBe(400);
  });
});

describe("printing the screen", () => {
  it("prints what was typed in a form, but no password or search text", () => {
    document.body.innerHTML = '<main><input value="findme"><form><label>Name <input id="n"></label><input type="password" value="secret"><p>x</p></form><div class="print:hidden">screen</div><div class="hidden print:block">paper</div></main>';
    (document.getElementById("n") as HTMLInputElement).value = "Al Noor";
    printScreen("Account");
    const out = printStore.getState().htmlContent;
    expect(out).toContain("Al Noor");
    expect(out).toContain('class="print:block">paper');
    for (const hidden of ["secret", "findme", ">screen<"]) expect(out).not.toContain(hidden);
    expect(printDomFragmentViaModal("missing", "x")).toBe(false);
  });
});
