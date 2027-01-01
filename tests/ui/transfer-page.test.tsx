// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TransferWindow } from "@/components/bill-check/transfer-window";
import type { BillCheck } from "@/lib/bill-check/model";
import { documentsOf, renderDocument, freshConfig, TEMPLATES, columnKey } from "@/lib/bill-check/documents";
import { renderReceipt, renderTransferPaper, receiptSwitches, transferSwitches } from "@/lib/bill-check/transfer";
import { sayIn } from "@/lib/bill-check/say";

vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
const ID = "11111111-2222-4333-8444-555555555555";
const party = (name: string, code: string) => ({ name, code, company: "", country: "United Arab Emirates", currency: "AED", taxNo: "", person: "", contact: "", address: "" });
const q = { qty: 100, unit: "Bags", gross: 5100, net: 5000 };
export const bill = (posted: boolean): BillCheck => ({
  notify: "", company: "Test Company", dr: party("Purchases", "PS-1"), cr: party("Supplier <b>", "C-1"),
  row: { id: ID, kind: "purchase_booking", bookingNo: "T-1", billNo: "T-1", superSerial: "G-1", countrySerial: "C-1", branchSerial: "B-1", date: "2026-12-01", countryId: "", countryName: "United Arab Emirates", branchId: "", branchName: "Test Branch", userId: "", userName: "Owner", purchaseAccount: { name: "Purchases", code: "PS-1" }, salesAccount: { name: "Supplier", code: "C-1" }, goodsName: "Walnut", unit: "Bags", qty: 100, grossKg: 5100, netKg: 5000, transport: null, bill: { currency: "USD", total: 1000, advance: 0, paid: 0, remaining: 1000 }, goods: { stage: "pending", eta: "", billQty: 100, entered: 0, goneOut: 0, balance: 0, pending: 100 }, payments: [], editHref: "/x", route: { fromCountry: "India", fromPort: "Mundra", fromDate: "2026-12-02", toCountry: "UAE", toPort: "Jebel Ali", toDate: "2026-12-20" } },
  goods: [{ name: "Walnut", brand: "", size: "", hs: "0802", origin: "India", lot: "", q, price: 0.2, perUnit: false, currency: "USD", amount: 1000, final: { currency: "AED", amount: 3675 }, rate: "× 3.675", loaded: null, sold: null }],
  loads: [], payments: [], sales: null, soldTotal: null,
  entries: (["CR", "DR"] as const).map((type) => ({ type, serial: posted ? `S-${type}` : "", account: { name: "A", code: "A" }, details: "", amount: posted ? 3675 : 1000, currency: posted ? "AED" : "USD", date: "2026-12-01" })),
  transfers: [{ key: "roznamcha", done: posted, no: posted ? "RZ-1" : "", date: "" }],
});
let now: BillCheck | null;
beforeEach(() => { vi.stubGlobal("React", React); window.localStorage.clear(); vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }); vi.stubGlobal("fetch", vi.fn(async () => ({ ok: Boolean(now), json: async () => (now ? { ok: true, data: { check: now } } : { ok: false }) }))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const press = vi.fn();
const show = () => render(<TransferWindow lang="en" bill={{ kind: "purchase_booking", id: ID }} formKey="x" testId="tw" onClose={vi.fn()} view={{ title: "Old window", no: "T-1", status: "Pending", sections: [{ key: "final", title: "Final contract report", text: "My own words" }] }}
  side={{ title: "Roznamcha", say: "Check", rows: [["Group", "G-9"]], entries: [{ tag: "DR", name: "Purchases", amount: "1" }, { tag: "CR", name: "Supplier", amount: "1" }] }} action={<button data-testid="go" onClick={press}>Transfer</button>} />);

it("before the transfer the page shows what will be written, no posted entry, and the screen's own button is kept", async () => {
  now = bill(false); show();
  const sheet = await screen.findByTestId("transfer-sheet");
  expect(sheet.textContent).not.toContain("Transferred: DR and CR"); expect(sheet.textContent).toContain("What will be written"); expect(screen.queryByTestId("transfer-locked")).toBeNull(); expect(sheet.textContent).toContain("My own words"); expect(sheet.querySelector("b b")).toBeNull();
  fireEvent.click(screen.getByTestId("go")); expect(press).toHaveBeenCalledTimes(1);
});
it("after the transfer DR and CR open their receipt, and the earlier print is still offered", async () => {
  now = bill(true); show();
  const sheet = await screen.findByTestId("transfer-sheet");
  expect(screen.getByTestId("transfer-locked")).toBeTruthy(); expect(screen.getByTestId("transfer-side").textContent).toContain("cannot be transferred again");
  fireEvent.click(sheet.querySelector('[data-rc="CR"]')!);
  expect(((await screen.findByTestId("jbc-doc-type")) as HTMLSelectElement).value).toBe("receipt_cr");
  expect(screen.getByTestId("transfer-old-print")).toBeTruthy();
});
it("the three-dots menu opens each paper, and Print view falls back to the transfer paper when the record cannot be read", async () => {
  now = bill(true); show(); await screen.findByTestId("transfer-sheet");
  fireEvent.click(screen.getByTestId("transfer-menu")); fireEvent.click(screen.getByTestId("transfer-menu-receipt_dr"));
  expect(((await screen.findByTestId("jbc-doc-type")) as HTMLSelectElement).value).toBe("receipt_dr");
  cleanup(); show(); await screen.findByTestId("transfer-sheet");
  fireEvent.click(screen.getByTestId("transfer-menu")); fireEvent.click(screen.getByTestId("transfer-menu-print_view"));
  expect(((await screen.findByTestId("jbc-doc-type")) as HTMLSelectElement).value).toBe("transfer");
});
it("a bill that cannot be read keeps the earlier window with its button", async () => {
  now = null; show();
  await waitFor(() => expect(screen.getByTestId("tw").textContent).toContain("Old window"));
  expect(screen.getAllByTestId("go").length).toBeGreaterThan(0);
});
it("every part of the papers can be switched off, and no goods table has a Total row", () => {
  const c = bill(true), say = sayIn("en"), opt = { landscape: false };
  for (const x of transferSwitches(c, say, true)) expect(renderTransferPaper(c, say, (s) => s.key !== x.key, opt).length, x.key).toBeLessThan(renderTransferPaper(c, say, () => true, opt).length);
  for (const x of receiptSwitches(say)) expect(renderReceipt(c, "DR", say, (s) => s.key !== x.key, opt).length, x.key).toBeLessThan(renderReceipt(c, "DR", say, () => true, opt).length);
  expect(documentsOf(c, true).slice(0, 3)).toEqual(["transfer", "receipt_dr", "receipt_cr"]); expect(documentsOf(c)[0]).toBe("proforma");
  const plain = renderDocument(c, "contract", say, freshConfig("contract"), {});
  expect(plain).not.toContain('class="tot"'); expect(plain).toContain("3,675.00"); expect(plain).toContain("Supplier &lt;b&gt;");
  expect(renderDocument(c, "contract", say, { ...freshConfig("contract"), on: { [columnKey(false, "hs")]: false } }, {})).not.toContain("0802");
  for (const t of TEMPLATES) expect(renderDocument(c, "contract", say, { ...freshConfig("contract"), tpl: t.id }, {})).toContain(`t-${t.id} `);
});
it("the proforma of a bill is the owner's form, with a switch for each part; a chosen template draws it in that template", async () => {
  now = bill(true); show();
  fireEvent.click((await screen.findByTestId("transfer-sheet")).querySelector('[data-rc="CR"]')!);
  fireEvent.change(await screen.findByTestId("jbc-doc-type"), { target: { value: "proforma" } });
  for (const k of ["f_party", "f_refs", "f_route", "f_words", "f_bank", "f_taxbox", "f_terms", "f_sign", "f_hs", "f_total"]) expect(await screen.findByTestId(`jbc-sw-${k}`), k).toBeTruthy();
  const c = bill(true), say = sayIn("en"), own = renderDocument(c, "proforma", say, freshConfig("proforma"), {});
  expect(own).toContain("Proforma No."); expect(own).toContain("Supplier &lt;b&gt;"); expect(own).toContain("USD 1,000.00");
  expect(renderDocument(c, "proforma", say, { ...freshConfig("proforma"), on: { f_hs: false } }, {})).not.toContain("0802");
  expect(renderDocument(c, "proforma", say, { ...freshConfig("proforma"), tpl: TEMPLATES[0].id }, {})).toContain(`t-${TEMPLATES[0].id} `);
});
it("a bill that does not come back in time opens the earlier window with its button, and a late answer does not replace it", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    let answer: (v: unknown) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise((r) => { answer = r; })));
    show();
    expect(screen.getByTestId("transfer-loading").textContent).toContain("please wait");
    await vi.advanceTimersByTimeAsync(8100);
    await waitFor(() => expect(screen.getByTestId("tw").textContent).toContain("Old window"));
    expect(screen.getAllByTestId("go").length).toBeGreaterThan(0);
    answer({ ok: true, json: async () => ({ ok: true, data: { check: bill(false) } }) });
    await vi.advanceTimersByTimeAsync(50);
    expect(screen.queryByTestId("transfer-sheet")).toBeNull();
  } finally { vi.useRealTimers(); }
});
