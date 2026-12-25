import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
import { InvoiceDocumentView } from "@/components/invoices/invoice-document-view";
import { cleanFormDesign, leaveOutParts, PRINT_PARTS } from "@/lib/print-templates/form-design";

const record = { id: "p", purchase_order_no: "AE-1", currency_code: "USD", created_at: "2026-12-02", form_data: { form: {}, goodsEntries: [{ goodsName: "Almond", brand: "B1", hsCode: "0802", qtyNo: 10, qtyName: "Bags", coursePrice: 10, totalAmount: 100, finalAmount: 100 }] } };
const scope = {};
beforeEach(() => { localStorage.clear(); vi.stubGlobal("React", React); Object.defineProperty(window, "innerWidth", { value: 1400, configurable: true }); vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, data: {} }) }))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const frame = () => screen.getByTestId("invoice-document-frame").getAttribute("srcdoc")!;
const open = () => render(<InvoiceDocumentView isOpen onClose={vi.fn()} title="Bill" source="purchase_order" record={record} scope={scope} />);

it("the side panel names the document, leaves out a column or a part and brings it back, and stays as it was left", async () => {
  const view = open();
  await screen.findByTestId("invoice-document-frame");
  await act(async () => { fireEvent.click(screen.getByTestId("name-proforma_invoice")); });
  // invoices open in the DGT layout (owner 25-Dec-2026); this test checks the Office layout's own column / part choices
  await act(async () => { fireEvent.click(screen.getByTestId("bar-layout-office")); });
  await waitFor(() => expect(frame()).toContain('<h1 class="ti">Proforma Invoice</h1>'));
  expect(frame()).toContain("Declaration"); expect(frame()).toContain("0802");
  const brand = Array.from(screen.getByTestId("sec-columns").querySelectorAll("label")).find((l) => /brand/i.test(l.textContent!))!.querySelector("input")!;
  fireEvent.click(brand); fireEvent.click(screen.getByTestId("part-notes"));
  expect(frame()).not.toMatch(/<th[^>]*>Brand/i); expect(frame()).not.toContain("Declaration"); expect(frame()).toContain("Almond");
  fireEvent.click(brand); fireEvent.click(screen.getByTestId("part-notes"));
  expect(frame()).toContain("Declaration"); expect(frame()).toContain("B1");
  fireEvent.click(screen.getByTestId("toggle-panel")); expect(screen.queryByTestId("print-side-panel")).toBeNull();
  view.unmount(); open();
  await screen.findByTestId("invoice-document-frame"); expect(screen.queryByTestId("print-side-panel")).toBeNull();
});
it("only known parts are kept, and only what was chosen is left out", () => {
  expect(cleanFormDesign({ hideParts: ["qr", "company", "x"] })?.hideParts).toEqual(["qr"]);
  const doc: any = { kind: "x", company: { name: "Co", logoUrl: "l", address: "a", taxNumber: "t" }, parties: [1], rows: [2], totals: [3], notes: { label: "n", text: "n" }, bank: [4], qrSvg: "q" };
  const out: any = leaveOutParts(doc, { hideParts: [...PRINT_PARTS].filter((p) => !/^(party|goods|totals)/.test(p)) });
  expect([out.company.name, out.company.logoUrl, out.company.address, out.parties, out.rows, out.totals, out.notes, out.bank, out.qrSvg]).toEqual(["Co", null, null, [1], [2], [3], null, [], null]);
  expect(doc.company.logoUrl).toBe("l");
});

it("the buttons open one drop-down at a time; importer, bill number, goods and a single line can be left out, and a line added", async () => {
  const road = { ...record, form_data: { ...record.form_data, form: { transportMode: "By Road", loadingPort: "Chaman", salesAccountName: "Sup Co" } } };
  render(<InvoiceDocumentView isOpen onClose={vi.fn()} title="Bill" source="purchase_order" record={road} scope={scope} docType="truck_receipt" loading={{ loadingNo: "1", quantity: 5, blNumber: "BT-1", parties: { importer: { name: "Importer Co" }, exporter: { name: "Exporter Co" }, notifyParty: { name: "Notify Co" } } }} />);
  await screen.findByTestId("invoice-document-frame");
  const open = (id: string) => screen.getByTestId(id).querySelector("button[aria-expanded]")!.getAttribute("aria-expanded");
  expect([open("document-names"), open("sec-design"), open("sec-parts")]).toEqual(["false", "false", "false"]);
  fireEvent.click(screen.getByTestId("show-design")); expect([open("sec-design"), open("sec-parts")]).toEqual(["true", "false"]);
  fireEvent.click(screen.getByTestId("show-parts")); expect([open("sec-design"), open("sec-parts")]).toEqual(["false", "true"]);
  // the papers of this loading's own transport come first
  const files = Array.from(screen.getByTestId("document-names").querySelectorAll("[data-testid^='names-']"), (e) => e.getAttribute("data-testid"));
  expect(files).toEqual(["names-bill", "names-road", "names-sea", "names-air", "names-other"]);
  // only what this paper has is offered: a truck receipt has no totals and no bank
  expect(screen.queryByTestId("part-totals")).toBeNull(); expect(screen.queryByTestId("part-bank")).toBeNull();
  expect(frame()).toContain("Importer Co"); expect(frame()).toContain("Bilty No."); expect(frame()).toContain("Chaman"); expect(frame()).toContain("Almond");
  expect(frame()).not.toContain("B/L No.");
  for (const p of ["party_2", "number", "goods"]) fireEvent.click(screen.getByTestId(`part-${p}`));
  expect(frame()).not.toContain("Importer Co"); expect(frame()).toContain("Exporter Co"); expect(frame()).not.toContain("Almond"); expect(frame()).not.toContain("<div>No. ");
  const port = Array.from(screen.getByTestId("parts-lines").querySelectorAll("label")).find((l) => l.textContent === "Port of Loading")!.querySelector("input")!;
  fireEvent.click(port); expect(frame()).not.toContain("Chaman</span>");
  fireEvent.change(screen.getByTestId("line-label"), { target: { value: "Gate pass" } }); fireEvent.change(screen.getByTestId("line-value"), { target: { value: "GP-7" } });
  fireEvent.click(screen.getByTestId("line-add")); expect(frame()).toContain("GP-7");
  fireEvent.click(screen.getByTestId("show-all"));
  for (const x of ["Importer Co", "Chaman", "Almond", "GP-7"]) expect(frame()).toContain(x);
  await act(async () => { fireEvent.click(screen.getByTestId("name-air_waybill")); });
  await waitFor(() => expect(frame()).toContain('<h1 class="ti">Air Waybill Receipt</h1>'));
});
it("a line left out in one language stays out when the paper is printed in another", () => {
  const doc: any = { kind: "x", company: { name: "Co" }, fields: [{ label: "لوڈنگ کی بندرگاہ", value: "A" }, { label: "کرنسی", value: "USD" }] };
  expect(leaveOutParts(doc, { hideLines: ["Port of Loading"] }).fields!.map((f) => f.value)).toEqual(["USD"]);
});
