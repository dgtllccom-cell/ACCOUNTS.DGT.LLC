import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n/ui";
import { PAGE_COLOURS, PRINT_DESIGNS, findDesign, textOn } from "@/lib/print-templates/designs";
import { cleanFormDesign } from "@/lib/print-templates/form-design";
import { invoiceFormKey, OFFICE_TEMPLATE_ID } from "@/lib/reports/invoice-templates/office";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";
import { DEFAULT_TEMPLATE_FLAGS } from "@/lib/reports/invoice-templates/types";
import { listDocumentCopies } from "@/lib/reports/trade-documents/document-copies";
import { applyDocumentEdits } from "@/lib/reports/trade-documents/document-edits";
import { LOADING_NAMES, PURCHASE_NAMES, SALES_NAMES } from "@/lib/reports/trade-documents/document-names";

const base = { docType: "commercial_invoice", txnKind: "purchase", tradeScope: "international", lang: "en", branding: { legalName: "Own Co", address: "Own Street 1" }, docNo: "L-1", currency: "USD",
  seller: { name: "Seller Co", accountCode: "ACC-9", address: "Seller Road" }, buyer: { name: "Buyer Co" }, goods: [{ description: "Almond", quantity: 5, unitPrice: 2, amount: 10 }], totals: { subTotal: 10, grandTotal: 10 } } as any;
const html = (input: any, design: any = null) => renderInvoiceHtml(input, OFFICE_TEMPLATE_ID, { ...DEFAULT_TEMPLATE_FLAGS, design, finalColumns: true });

describe("document names", () => {
  it("every name has its own heading in five languages, and its own design", () => {
    const all = [...PURCHASE_NAMES, ...SALES_NAMES, ...LOADING_NAMES];
    for (const list of [PURCHASE_NAMES, SALES_NAMES, LOADING_NAMES]) expect(new Set(list.map((d) => t("en", d.titleKey as never))).size).toBe(list.length);
    for (const d of all) for (const lang of ["en", "ur", "ar", "fa", "ps"] as const) expect(html({ ...base, lang, docType: d.docType, nameId: d.id })).toContain(`<h1 class="ti">${t(lang, d.titleKey as never).replace("&", "&amp;")}</h1>`);
    expect(invoiceFormKey("commercial_invoice", "import_invoice")).toBe("invoice|import_invoice");
    expect(invoiceFormKey("commercial_invoice")).toBe("invoice|commercial_invoice");
  });
  it("changes words only; another company's name drops the old company's account and address, and ours never fills in", () => {
    const out = applyDocumentEdits(base, { title: "My <b>heading</b>", seller: { name: "New Exporter" }, notifyParty: { name: "Notify Co", phone: "+971 1" }, notes: "Handle with care" });
    const page = html(out);
    expect(page).toContain("My &lt;b&gt;heading&lt;/b&gt;"); expect(page).toContain("New Exporter"); expect(page).toContain("Notify Co"); expect(page).toContain("Handle with care");
    expect(page).not.toContain("ACC-9"); expect(page).not.toContain("Seller Road");
    expect(page.split("Own Street 1").length - 1).toBe(1); // only in our own heading
    expect(out.goods).toBe(base.goods); expect(out.totals).toBe(base.totals);
    expect(base.seller.name).toBe("Seller Co");
  });
});

describe("colours", () => {
  it("ten and more looks; text on every sheet colour stays readable; only known sheet colours are kept", () => {
    expect(PRINT_DESIGNS.length).toBeGreaterThanOrEqual(16);
    for (const c of PAGE_COLOURS) expect(textOn(c)).toBe("#000000");
    for (const d of PRINT_DESIGNS) if (d.page) expect(PAGE_COLOURS).toContain(d.page);
    expect(cleanFormDesign({ design: "royal", pageColour: "#f3fbf7" })?.pageColour).toBe("#f3fbf7");
    expect(cleanFormDesign({ design: "royal", pageColour: "red;}" })?.pageColour).toBeUndefined();
    expect(html(base, cleanFormDesign({ design: "royal" }))).toContain(`background-color:${findDesign("royal").page}`);
    expect(html(base, cleanFormDesign({ design: "royal", pageColour: "#ffffff" }))).not.toContain(findDesign("royal").page);
  });
});

it("a person sees only their own copies; a Super Admin all; ordinary prints are not listed", async () => {
  const db = new PGlite();
  await db.exec(`create table public_document_links (token text primary key, doc_no text, snapshot jsonb, created_by text, created_at timestamptz default now());
    insert into public_document_links values ('1','L-1','{"copyName":"A"}','u1',now()),('2','L-1','{"copyName":"B"}','u2',now()),('3','L-1','{}','u1',now()),('4','L-2','{"copyName":"C"}','u1',now());`);
  const sql = async (p: TemplateStringsArray, ...v: unknown[]) => (await db.query(p.reduce((q, s, i) => q + s + (i < v.length ? `$${i + 1}` : ""), ""), v)).rows;
  expect((await listDocumentCopies(sql, { docNo: "L-1", userId: "u1", everyone: false })).map((c) => c.name)).toEqual(["A"]);
  expect((await listDocumentCopies(sql, { docNo: "L-1", userId: "u9", everyone: true })).map((c) => c.name).sort()).toEqual(["A", "B"]);
});
