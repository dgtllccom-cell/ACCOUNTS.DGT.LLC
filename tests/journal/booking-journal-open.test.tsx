import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.setConfig({ testTimeout: 20000 }); // full-suite load: these register tests need more than the 5s default (same as the 20000 used on individual tests)
import { act, cleanup, configure, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/dashboard/journal/purchase-order-payment/remaining", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/lib/hooks/use-erp-scope", () => ({ useErpScope: () => ({ loading: false, isSuperAdmin: true, canViewFinancials: true, countryIds: [], countryBranchIds: [], cityBranchIds: [], permissions: [], roles: [] }) }));
vi.mock("@/lib/purchase-ui/use-usd-rates", () => ({ useUsdRates: () => ({}) }));
vi.mock("@/features/journal/components/payment-module-approved-header", () => ({ PaymentModuleHeader: ({ toolbar }: any) => toolbar, useModulePayments: () => [] }));
vi.mock("@/features/journal/components/payment-journal-v2-header", () => ({ PaymentJournalV2Header: () => null }));
vi.mock("@/features/journal/components/payment-journal-v2-filter-modal", () => ({ PaymentJournalV2FilterModal: () => null }));
import { PurchaseOrderPaymentJournal } from "@/features/journal/components/purchase-order-payment-journal";
const openNewEntry = (scope: any) => {
  fireEvent.click(scope.getByRole("button", { name: /action/i }));
  fireEvent.click(scope.getByRole("menuitem", { name: /journal/i }));
};
const order = {
  id: "11111111-1111-4111-8111-111111111111", purchase_order_no: "AE-001-0007", currency_code: "USD", exchange_rate: 3.67,
  loaded_loading_count: 1, order_total: 4252612.5, total_goods_original: 1158750, advance_paid: 115875, remaining_paid: 0, remaining_due: 1042875, status: "posted", ledger_posting_status: "posted", created_at: "2026-11-01",
  form_data: { form: { paymentType: "Advance", advancePercent: 10, supplierName: "Supplier", branchCountry: "United Arab Emirates", purchaseAccountNo: "DR-1", salesAccountNo: "CR-1" }, goodsEntries: [{ goodsName: "Walnuts", qtyNo: 22500, qtyName: "Cartons", totalAmount: 1158750, netWeight: 225000 }] }
};
const loading = { id: "22222222-2222-4222-8222-222222222222", purchase_order_id: order.id, loading_record_no: "LOAD-1", loaded_quantity: 2250, net_weight: 22500, gross_weight: 22725, loading_status: "loaded" };
const due = { id: order.id, billNo: order.purchase_order_no, currency: "USD", exchangeRate: 3.67, loadings: [{ id: loading.id, loadingNo: "LOAD-1", quantity: 2250, netWeightKg: 22500, grossWeightKg: 22725, value: 115875, advanceAllocated: 11587.5, paid: 0, outstanding: 104287.5 }] };
let fixtureOrder = order;
let localRecords: any[] = [];
let dueFailure = false;
let batches = due.loadings;
let postedPayload: Record<string, any> | null = null;
let permitFixturePayment = false;
let savedPayments: any[] = [];
const ledgers = [
  { id: "ae2c732c-2dea-4e4e-b5a4-475702ce88a0", name: "Payable Supplier", code: "CR-1", currency: "USD", account_type: "liability" },
  { id: "9b091cfb-4514-493f-9ad1-4b153d5656aa", name: "Cash AED", code: "CASH-1", currency: "AED", account_type: "asset" },
];
beforeEach(() => {
  configure({ asyncUtilTimeout: 10000 });
  window.history.replaceState({}, "", "/dashboard/journal/purchase-order-payment/remaining");
  fixtureOrder = order; localRecords = []; dueFailure = false; batches = due.loadings; postedPayload = null; permitFixturePayment = false; savedPayments = [];
  vi.stubGlobal("React", React);
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (input: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      if (!permitFixturePayment || !input.includes("/payments")) throw new Error("No writes expected");
      postedPayload = JSON.parse(String((options.body as FormData).get("payload")));
      return { ok: false, json: async () => ({ ok: false, error: { message: "Fixture captured without posting." } }) };
    }
    let data: any = {};
    if (input.includes("remaining-due")) {
      if (dueFailure && input.includes("orderNo=")) return { ok: false, json: async () => ({ ok: false, error: { message: "Verified loading service unavailable" } }) };
      data = { bills: [{ ...due, loadings: batches }] };
    }
    else if (input.includes("loading-records")) data = { records: [loading] };
    else if (input.includes("local-purchase")) data = { purchases: localRecords };
    else if (input.includes("/payments")) data = { payments: savedPayments };
    else if (input.includes("orders?")) data = { orders: [fixtureOrder] };
    else if (input.includes("auth/session")) data = { id: "user", isSuperAdmin: true, scopes: { isSuperAdmin: true } };
    else if (input.includes("countries")) data = { countries: [] };
    else if (input.includes("ledgers")) data = { ledgers: permitFixturePayment ? ledgers : [] };
    return { ok: true, json: async () => ({ ok: true, data }) };
  }));
});
afterEach(() => { window.history.replaceState({}, "", "/"); cleanup(); vi.unstubAllGlobals(); });
it("opens the booking Remaining entry from the actual Journal button", async () => {
  render(<PurchaseOrderPaymentJournal mode="remaining" paymentPage />);
  const billCell = await screen.findByText("AE-001-0007");
  const row = billCell.closest("tr")!;
  openNewEntry(within(row));
  expect(await screen.findByTestId("payment-entry-shell")).toBeTruthy();
  expect(await screen.findByRole("heading", { name: /Remaining payment · AE-001-0007/ })).toBeTruthy();
  const panel = screen.getByTestId("payment-entry-shell");
  await waitFor(() => expect(document.activeElement).toBe(panel));
  expect(panel.id).toBe("ledger-cash-entry-section");
  expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalled();
  expect(screen.getByTestId("ppe-selected-loading-summary").textContent).toContain("2,250");
});

it("shows multiple payable loadings and opens the entry form after a delayed batch choice", async () => {
  permitFixturePayment = true;
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", vi.fn(callback => { frames.push(callback); return frames.length; }));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  batches = [...due.loadings, { ...due.loadings[0], id: "33333333-3333-4333-8333-333333333333", loadingNo: "LOAD-2", quantity: 1000, value: 50000, outstanding: 45000 }];
  window.history.replaceState({}, "", `/dashboard/journal/purchase-order-payment/remaining?purchaseOrderNo=${order.purchase_order_no}`);
  render(<PurchaseOrderPaymentJournal mode="remaining" paymentPage />);
  const choices = await screen.findAllByTestId("remaining-payable-loading");
  expect(choices).toHaveLength(2);
  expect(screen.queryByTestId("bill-payment-screen")).toBeNull();
  act(() => { for (let i = 0; i < 125; i++) frames.shift()?.(i * 16); });
  fireEvent.click(choices[1]);
  const summary = await screen.findByTestId("ppe-selected-loading-summary");
  expect(summary.textContent).toContain("LOAD-2");
  expect(summary.textContent).toContain("1,000");
  await waitFor(() => expect((screen.getByTestId("bpe-new") as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByTestId("bpe-new"));
  expect(await screen.findByTestId("bpe-dialog")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(vi.mocked(fetch).mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
});

it("opens the New payment entry window for a payable loading: bill currency locked, party account locked, details change with the category", async () => {
  permitFixturePayment = true;
  render(<PurchaseOrderPaymentJournal mode="remaining" paymentPage />);
  openNewEntry(within((await screen.findByText(order.purchase_order_no)).closest("tr")!));
  await waitFor(() => expect((screen.getByTestId("bpe-new") as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByTestId("bpe-new"));
  const dialog = await screen.findByRole("dialog", { name: "New payment entry" });
  expect(dialog.textContent).toContain(order.purchase_order_no);
  expect(dialog.textContent).toContain("Purchase Booking Remaining");
  expect(within(dialog).getByTestId("bpe-currency").textContent).toBe("USD");
  expect(within(dialog).getByTestId("bpe-currency").tagName).not.toBe("SELECT");
  expect(dialog.textContent).toContain("Payable Supplier");
  expect(within(dialog).getByTestId("bpe-transferType")).toBeTruthy();
  fireEvent.change(within(dialog).getByTestId("bpe-category"), { target: { value: "cash" } });
  expect(within(dialog).queryByTestId("bpe-transferType")).toBeNull();
  for (const field of ["receiverName", "receiverMobile", "idType", "idNumber", "file-id"]) expect(within(dialog).getByTestId(`bpe-${field}`)).toBeTruthy();
  // Exchange is no longer offered for a new entry (owner, 24 Dec); Business asks the invoice name and number
  expect([...(within(dialog).getByTestId("bpe-category") as HTMLSelectElement).options].map((o) => o.value)).not.toContain("exchange");
  fireEvent.change(within(dialog).getByTestId("bpe-category"), { target: { value: "business" } });
  for (const field of ["customerName", "number"]) expect(within(dialog).getByTestId(`bpe-${field}`)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog", { name: "New payment entry" })).toBeNull();
  expect(screen.getByTestId("ppe-selected-loading-summary")).toBeTruthy();
  expect(vi.mocked(fetch).mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
});

it("shows a failed per-order loading request and retries without posting", async () => {
  dueFailure = true;
  render(<PurchaseOrderPaymentJournal mode="remaining" paymentPage />);
  const row = (await screen.findByText("AE-001-0007")).closest("tr")!;
  openNewEntry(within(row));
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("Verified loading service unavailable");
  dueFailure = false;
  fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
  expect(await screen.findByTestId("bill-payment-screen")).toBeTruthy();
  expect(vi.mocked(fetch).mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
});

it("keeps Local Purchase entry working and can return to a Booking entry", async () => {
  permitFixturePayment = true;
  localRecords = [{ id: "44444444-4444-4444-8444-444444444444", manual_bill_no: "LP-12", payment_mode: "Advance", advance_percentage: 40, advance_amount: 40, remaining_balance: 60, final_cost: 100, quantity_kgs: 10, numbers: 10, goods_name: "Almonds", sales_account_no: "CR-1", status: "posted", purchase_currency: "AED", exchange_rate: 1 }];
  render(<PurchaseOrderPaymentJournal mode="remaining" paymentPage />);
  // the page starts on the bookings (owner, 1-Jan-2027); the switch brings the local bills in
  expect(await screen.findByText("AE-001-0007")).toBeTruthy();
  expect(screen.queryByText("LP-12")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^All( Sources)? \(/ }));
  const row = (await screen.findByText("LP-12")).closest("tr")!;
  openNewEntry(within(row));
  expect(await screen.findByTestId("bill-payment-screen")).toBeTruthy();
  await waitFor(() => expect((screen.getByTestId("bpe-new") as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByTestId("bpe-new"));
  expect(await screen.findByTestId("bpe-dialog")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(screen.getByTestId("bpe-back"));
  const booking = (await screen.findByText("AE-001-0007")).closest("tr")!;
  openNewEntry(within(booking));
  expect(await screen.findByTestId("ppe-selected-loading-summary")).toBeTruthy();
  expect(vi.mocked(fetch).mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
});

it("returns a settled loading to the Remaining register and clears stale entry URL hints", async () => {
  window.history.replaceState({}, "", `/dashboard/journal/purchase-order-payment/remaining?purchaseOrderNo=${order.purchase_order_no}&fromLoading=true&loadingRecordId=${loading.id}&lang=ur`);
  batches = [{ ...due.loadings[0], paid: 104287.5, outstanding: 0, complete: true } as any];
  render(<PurchaseOrderPaymentJournal mode="remaining" paymentPage />);
  expect(await screen.findByTestId("remaining-select-loading")).toBeTruthy();
  expect(await screen.findByText(/Loading History .{1,4}Paid in full/)).toBeTruthy();
  expect(screen.queryByText(/No verified loaded quantity/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Back to Register" }));
  expect(await screen.findByRole("columnheader", { name: /Purchase booking no./ })).toBeTruthy();
  expect(screen.queryByTestId("remaining-select-loading")).toBeNull();
  expect(screen.queryByTestId("payment-entry-shell")).toBeNull();
  expect(window.location.search).toBe("?lang=ur");
  await act(async () => { fireEvent.click(screen.getByTitle("Refresh")); });
  await waitFor(() => expect(screen.queryByTestId("payment-entry-shell")).toBeNull());
  expect(vi.mocked(fetch).mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
}, 20000); // the redesigned remaining register renders heavier than the 5s default in jsdom


const fillBank = (dialog: HTMLElement) => {
  fireEvent.change(within(dialog).getByTestId("bpe-bank"), { target: { value: "other" } });
  fireEvent.change(within(dialog).getByTestId("bpe-bankName"), { target: { value: "Fixture Bank" } });
  fireEvent.change(within(dialog).getByTestId("bpe-transferType"), { target: { value: "cheque" } });
  fireEvent.change(within(dialog).getByTestId("bpe-number"), { target: { value: "CHQ-77" } });
  fireEvent.click(within(dialog).getByTestId("bpe-account"));
  fireEvent.change(within(dialog).getByTestId("bpe-account-search"), { target: { value: "CASH-1" } });
  fireEvent.keyDown(within(dialog).getByTestId("bpe-account-search"), { key: "Enter" });
};

it("marks the missing boxes, then submits the typed bill amount, rate and details for the chosen loading", async () => {
  permitFixturePayment = true;
  render(<PurchaseOrderPaymentJournal mode="remaining" paymentPage />);
  openNewEntry(within((await screen.findByText("AE-001-0007")).closest("tr")!));
  await waitFor(() => expect((screen.getByTestId("bpe-new") as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByTestId("bpe-new"));
  const dialog = await screen.findByRole("dialog", { name: "New payment entry" });
  fireEvent.click(within(dialog).getByTestId("bpe-review"));
  expect(postedPayload).toBeNull();
  // View names what is still empty and Save stays shut
  expect((within(dialog).getByTestId("bpe-save") as HTMLButtonElement).disabled).toBe(true);
  expect(within(dialog).getByRole("alert").textContent).toBe("Please fill: CR account, Bank name, Transfer type, Transfer number, Amount");
  fireEvent.click(within(dialog).getByTestId("bpe-edit"));
  fillBank(dialog);
  fireEvent.change(within(dialog).getByTestId("bpe-rate"), { target: { value: "4" } });
  fireEvent.change(within(dialog).getByTestId("bpe-amount"), { target: { value: "104288" } });
  fireEvent.click(within(dialog).getByTestId("bpe-review"));
  expect(postedPayload).toBeNull(); // more than this loading still owes
  expect(within(dialog).getByRole("alert").textContent).toContain("104,287.50 USD");
  expect((within(dialog).getByTestId("bpe-save") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(within(dialog).getByTestId("bpe-edit"));
  fireEvent.change(within(dialog).getByTestId("bpe-date"), { target: { value: "2026-11-21" } });
  fireEvent.change(within(dialog).getByTestId("bpe-amount"), { target: { value: "123.4567" } });
  expect(within(dialog).getByTestId("bpe-final").textContent).toBe("493.83");
  fireEvent.click(within(dialog).getByTestId("bpe-review"));
  const check = within(dialog).getByTestId("bpe-check").textContent;
  for (const shown of ["Fixture Bank", "CHQ-77", "493.83 AED", "× 4", "21/11/2026"]) expect(check).toContain(shown);
  expect(postedPayload).toBeNull(); // looking posts nothing
  fireEvent.click(within(dialog).getByTestId("bpe-save"));
  await waitFor(() => expect(postedPayload).toMatchObject({
    purchaseAppliedAmount: 123.4567, amount: 493.8268, amountLocal: 493.8268, currencyCode: "AED", exchangeRate: 4, kind: "remaining", entryDate: "2026-11-21",
    debitLedgerId: ledgers[0].id, creditLedgerId: ledgers[1].id, referenceNo: "CHQ-77", typeDetails: { loadingRecordId: loading.id },
    entry: { category: "bank", bankName: "Fixture Bank", transferType: "cheque", number: "CHQ-77" },
  }));
  expect(await within(dialog).findByText("Fixture captured without posting.")).toBeTruthy(); // the real reason stays visible in the window
});

it("edits a saved entry: the window opens filled and sends which payment it replaces", async () => {
  permitFixturePayment = true;
  savedPayments = [{ id: "77777777-7777-4777-8777-777777777777", kind: "remaining", loading_record_id: loading.id, entry_date: "2026-11-20", amount: 3670, currency_code: "AED", exchange_rate: 3.67, base_currency_amount: 3670,
    applied_purchase_amount: 1000, debit_ledger_id: ledgers[0].id, credit_ledger_id: ledgers[1].id, status: "posted",
    entry: { category: "cash", receiverName: "Old Receiver", files: [] } }];
  render(<PurchaseOrderPaymentJournal mode="remaining" paymentPage />);
  openNewEntry(within((await screen.findByText("AE-001-0007")).closest("tr")!));
  const row = await screen.findByTestId("bpe-entry-row");
  expect(row.textContent).toContain("Old Receiver");
  fireEvent.click(within(row).getByTestId("bpe-row-menu"));
  for (const item of ["view", "edit", "print"]) expect(screen.getByTestId(`bpe-menu-${item}`)).toBeTruthy();
  // a click on the payment opens its own print, for the supplier's DR account, with the papers and sizes at the side
  fireEvent.click(within(row).getByTestId("bpe-open-receipt"));
  const print = await screen.findByTestId("bpe-print-viewer");
  expect(within(print).getByTestId("bpe-print-tab-entry").getAttribute("aria-pressed")).toBe("true");
  expect(within(print).getByTestId("bpe-print-side-dr").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(within(print).getByTestId("bpe-print-size-roll"));
  expect(within(print).getByTestId("bpe-print-template-slip").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(within(print).getByTestId("bpe-print-close"));
  fireEvent.click(within(row).getByTestId("bpe-row-menu"));
  fireEvent.click(screen.getByTestId("bpe-menu-edit"));
  const dialog = await screen.findByRole("dialog", { name: "Edit payment entry" });
  expect((within(dialog).getByTestId("bpe-amount") as HTMLInputElement).value).toBe("1000");
  expect((within(dialog).getByTestId("bpe-receiverName") as HTMLInputElement).value).toBe("Old Receiver");
  fireEvent.change(within(dialog).getByTestId("bpe-amount"), { target: { value: "900" } });
  fireEvent.click(within(dialog).getByTestId("bpe-review"));
  fireEvent.click(within(dialog).getByTestId("bpe-save"));
  await waitFor(() => expect(postedPayload).toMatchObject({ replacePaymentId: savedPayments[0].id, purchaseAppliedAmount: 900, entryDate: "2026-11-20", entry: { category: "cash", receiverName: "Old Receiver" } }));
});

it.each([["credit", "Credit", "Purchase Booking Credit"], ["endorsement", "Endorsement", "Purchase Booking Endorsement"], ["advance", "Cash", "Purchase Booking Advance"]] as const)(
  "opens the bill payment screen and the New window for %s without posting",
  async (mode, sourceType, label) => {
    permitFixturePayment = true;
    fixtureOrder = { ...order, advance_paid: 0, form_data: { ...order.form_data, form: { ...order.form_data.form, paymentType: sourceType, advancePercent: sourceType === "Endorsement" ? 10 : 0 } } };
    window.history.replaceState({}, "", `/dashboard/journal/purchase-order-payment/${mode}?purchaseOrderNo=${order.purchase_order_no}${sourceType === "Cash" ? "&paymentType=cash" : ""}`);
    render(<PurchaseOrderPaymentJournal mode={mode} paymentPage />);
    await waitFor(() => expect((screen.getByTestId("bpe-new") as HTMLButtonElement).disabled).toBe(false), { timeout: 10000 });
    fireEvent.click(screen.getByTestId("bpe-new"));
    const dialog = await screen.findByRole("dialog", { name: "New payment entry" });
    expect(dialog.textContent).toContain(label);
    expect(dialog.textContent).toContain(order.purchase_order_no);
    expect(vi.mocked(fetch).mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
  }
);

it("View of a local purchase opens the new bill page from Credit and from Final, and Final takes no payment", async () => {
  localRecords = [{ id: "44444444-4444-4444-8444-444444444444", journal_serial_no: "LP-JRN-TEST-1", status: "posted", posting_status: "posted", final_cost: 1000, purchase_cost: 1000, purchase_currency: "AED", payment_mode: "Credit", goods_name: "Walnuts", origin_country_name: "China", loading_date: "2026-12-31", country_name: "United Arab Emirates", sales_account_no: "CR-1", purchase_account_no: "DR-1", resolved_cr_account_name: "Payable Supplier",
    line_items: [{ goodsName: "Walnuts", brand: "DGT", size: "34-36", hsCode: "080232", origin: "China", quantityCount: 20, quantityName: "Boxes", totalGrossWeight: 205, netWeight: 200, finalCost: 1000 }] }];
  for (const mode of ["credit", "final"] as const) {
    render(<PurchaseOrderPaymentJournal mode={mode} source="local" paymentPage />);
    fireEvent.click(await screen.findByRole("button", { name: "LP-JRN-TEST-1" }));
    const bill = await screen.findByTestId("bill-payment-screen");
    for (const text of ["Local Purchase, Credit payment", "Payable Supplier", "34-36", "080232", "China · 31/12/2026"]) expect(bill.textContent).toContain(text);
    if (mode === "final") expect((screen.getByTestId("bpe-new") as HTMLButtonElement).disabled).toBe(true);
    cleanup();
  }
});

// View of a booking opens the same new bill page from every list, not the earlier window with eight cards (owner, 1-Jan-2027)
it.each(["advance", "credit", "final"] as const)("the bill number of a purchase booking opens the bill page (%s)", async (mode) => {
  permitFixturePayment = true;
  if (mode === "advance") fixtureOrder = { ...order, advance_paid: 0, remaining_due: 1158750 };
  if (mode === "credit") fixtureOrder = { ...order, form_data: { ...order.form_data, form: { ...order.form_data.form, paymentType: "Credit" } } } as any;
  render(<PurchaseOrderPaymentJournal mode={mode} paymentPage />);
  const row = (await screen.findAllByText(new RegExp(order.purchase_order_no)))[0].closest("tr")!;
  const number = within(row).queryByRole("button", { name: new RegExp(order.purchase_order_no) });
  if (number && mode !== "advance") fireEvent.click(number);
  else {
    fireEvent.click(within(row).queryByRole("button", { name: /action/i }) ?? within(row).getAllByRole("button")[0]);
    fireEvent.click(screen.getByRole("menuitem", { name: /^(full )?view/i }));
  }
  const bill = await screen.findByTestId("bill-payment-screen");
  expect(bill.textContent).toContain(order.purchase_order_no);
  expect(bill.textContent).toContain("Walnut");
  if (mode === "final") expect((screen.getByTestId("bpe-new") as HTMLButtonElement).disabled).toBe(true);
  expect(postedPayload).toBeNull();
});

it.each([[false, /Remaining payment/, false], [true, /Purchase Booking, Advance payment/, true]] as const)("View on Remaining (loading settled: %s) opens the bill page", async (settled, heading, locked) => {
  permitFixturePayment = true;
  if (settled) batches = [{ ...due.loadings[0], paid: 104287.5, outstanding: 0, complete: true } as any, { ...due.loadings[0], id: "33333333-3333-4333-8333-333333333333", loadingNo: "LOAD-2" }];
  render(<PurchaseOrderPaymentJournal mode="remaining" paymentPage />);
  const row = (await screen.findAllByText(order.purchase_order_no))[0].closest("tr")!;
  fireEvent.click(within(row).getByRole("button", { name: /action/i }));
  fireEvent.click(screen.getByRole("menuitem", { name: /^view/i }));
  const bill = await screen.findByTestId("bill-payment-screen");
  if (locked) { expect(bill.textContent).toMatch(heading); expect((screen.getByTestId("bpe-new") as HTMLButtonElement).disabled).toBe(true); }
  else expect(await screen.findByTestId("ppe-selected-loading-summary")).toBeTruthy();
  expect(postedPayload).toBeNull();
});
