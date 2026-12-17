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
it("only known parts are kept, and leaving all of them out keeps goods, parties and totals", () => {
  expect(cleanFormDesign({ hideParts: ["qr", "totals", "goods"] })?.hideParts).toEqual(["qr"]);
  const doc: any = { kind: "x", company: { name: "Co", logoUrl: "l", address: "a", taxNumber: "t" }, parties: [1], rows: [2], totals: [3], notes: { label: "n", text: "n" }, bank: [4], qrSvg: "q" };
  const out: any = leaveOutParts(doc, [...PRINT_PARTS]);
  expect([out.company.name, out.company.logoUrl, out.company.address, out.parties, out.rows, out.totals, out.notes, out.bank, out.qrSvg]).toEqual(["Co", null, null, [1], [2], [3], null, [], null]);
  expect(doc.company.logoUrl).toBe("l");
});
