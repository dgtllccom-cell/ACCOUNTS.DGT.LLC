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
const ledgers = [
  { id: "ae2c732c-2dea-4e4e-b5a4-475702ce88a0", name: "Payable Supplier", code: "CR-1", currency: "USD", account_type: "liability" },
  { id: "9b091cfb-4514-493f-9ad1-4b153d5656aa", name: "Cash AED", code: "CASH-1", currency: "AED", account_type: "asset" },
];
beforeEach(() => {
  configure({ asyncUtilTimeout: 10000 });
  window.history.replaceState({}, "", "/dashboard/journal/purchase-order-payment/remaining");
  fixtureOrder = order; localRecords = []; dueFailure = false; batches = due.loadings; postedPayload = null; permitFixturePayment = false;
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
    else if (input.includes("/payments")) data = { payments: [] };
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
  expect(await screen.findByText(/P#AE-001-0007/)).toBeTruthy();
  const panel = screen.getByTestId("payment-entry-shell");
  await waitFor(() => expect(document.activeElement).toBe(panel));
  expect(panel.id).toBe("ledger-cash-entry-section");
  expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalled();
  expect(screen.getByTestId("ppe-selected-loading-summary").textContent).toContain("2,250");
});

it("shows multiple payable loadings and opens the entry form after a delayed batch choice", async () => {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", vi.fn(callback => { frames.push(callback); return frames.length; }));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  batches = [...due.loadings, { ...due.loadings[0], id: "33333333-3333-4333-8333-333333333333", loadingNo: "LOAD-2", quantity: 1000, value: 50000, outstanding: 45000 }];
  window.history.replaceState({}, "", `/dashboard/journal/purchase-order-payment/remaining?purchaseOrderNo=${order.purchase_order_no}`);
  render(<PurchaseOrderPaymentJournal mode="remaining" paymentPage />);
  const choices = await screen.findAllByTestId("remaining-payable-loading");
  expect(choices).toHaveLength(2);
  expect(screen.queryByTestId("payment-entry-document")).toBeNull();
  act(() => { for (let i = 0; i < 125; i++) frames.shift()?.(i * 16); });
  fireEvent.click(choices[1]);
  const summary = await screen.findByTestId("ppe-selected-loading-summary");
  expect(summary.textContent).toContain("LOAD-2");
  expect(summary.textContent).toContain("1,000");
  fireEvent.click(screen.getByTestId("ppe-new-payment"));
  await waitFor(() => expect(screen.getByTestId("ppe-entry-slot").childElementCount).toBeGreaterThan(0));
  expect(vi.mocked(fetch).mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
});

it("opens the Sales-style Roznamcha dialog for a payable Purchase loading and switches Cash/Bank without posting", async () => {
  permitFixturePayment = true;
  render(<PurchaseOrderPaymentJournal mode="remaining" paymentPage />);
  openNewEntry(within((await screen.findByText(order.purchase_order_no)).closest("tr")!));
  fireEvent.click(await screen.findByTestId("ppe-new-payment"));
  const dialog = await screen.findByRole("dialog", { name: "New Roznamcha Entry" });
  expect(dialog.textContent).toContain(order.purchase_order_no);
  expect(dialog.textContent).toContain("Remaining Payment");
  const controls = within(dialog).getAllByRole("combobox");
  const book = controls.find(node => node instanceof HTMLSelectElement && Array.from(node.options).some(o => o.value === "Cash Book No.")) as HTMLSelectElement;
  const channel = controls.find(node => node instanceof HTMLSelectElement && Array.from(node.options).some(o => o.value === "business")) as HTMLSelectElement;
  expect(book).toBeTruthy();
  expect(channel).toBeTruthy();
  await waitFor(() => expect(channel.value).toBe("cash"));
  fireEvent.change(channel, { target: { value: "bank" } });
  expect(book.value).toBe("Bank Book No.");
  expect(channel.value).toBe("bank");
  fireEvent.change(book, { target: { value: "Cash Book No." } });
  expect(channel.value).toBe("cash");
  expect(within(dialog).getByText("Reference", { exact: true })).toBeTruthy();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog", { name: "New Roznamcha Entry" })).toBeNull();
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
  expect(await screen.findByTestId("payment-entry-document")).toBeTruthy();
  expect(vi.mocked(fetch).mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
});

it("keeps Local Purchase entry working and can return to a Booking entry", async () => {
  localRecords = [{ id: "44444444-4444-4444-8444-444444444444", manual_bill_no: "LP-12", payment_mode: "Advance", advance_percentage: 40, advance_amount: 40, remaining_balance: 60, final_cost: 100, quantity_kgs: 10, numbers: 10, goods_name: "Almonds", status: "posted", purchase_currency: "AED", exchange_rate: 1 }];
  render(<PurchaseOrderPaymentJournal mode="remaining" paymentPage />);
  const row = (await screen.findByText("LP-12")).closest("tr")!;
  openNewEntry(within(row));
  expect(await screen.findByTestId("payment-entry-document")).toBeTruthy();
  fireEvent.click(screen.getByTestId("ppe-new-payment"));
  await waitFor(() => expect(screen.getByTestId("ppe-entry-slot").childElementCount).toBeGreaterThan(0));
  fireEvent.click(screen.getByTestId("ppe-back"));
  const booking = (await screen.findByText("AE-001-0007")).closest("tr")!;
  openNewEntry(within(booking));
  expect(await screen.findByTestId("ppe-selected-loading-summary")).toBeTruthy();
  expect(screen.getAllByTestId("ppe-entry-slot")).toHaveLength(1);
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
  expect(await screen.findByRole("columnheader", { name: "BILL NO., DATE" })).toBeTruthy();
  expect(screen.queryByTestId("remaining-select-loading")).toBeNull();
  expect(screen.queryByTestId("payment-entry-shell")).toBeNull();
  expect(window.location.search).toBe("?lang=ur");
  await act(async () => { fireEvent.click(screen.getByTitle("Refresh")); });
  await waitFor(() => expect(screen.queryByTestId("payment-entry-shell")).toBeNull());
  expect(vi.mocked(fetch).mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
}, 20000); // the redesigned remaining register renders heavier than the 5s default in jsdom


it("keeps the typed original allocation and separately submits divided local tender from the real Remaining entry", async () => {
  permitFixturePayment = true;
  render(<PurchaseOrderPaymentJournal mode="remaining" paymentPage />);
  openNewEntry(within((await screen.findByText("AE-001-0007")).closest("tr")!));
  expect(await screen.findByTestId("ppe-selected-loading-summary")).toBeTruthy();
  await waitFor(() => expect((screen.getByLabelText(/purchase amount.*USD/i) as HTMLInputElement).value).toBe("104287.5000"));
  const rateInput = () => screen.getByLabelText(/exchange rate.*manual/i) as HTMLInputElement;
  expect(rateInput().value).toBe("");
  fireEvent.click(screen.getByTestId("ppe-save"));
  expect(postedPayload).toBeNull();
  fireEvent.change(screen.getByLabelText(/purchase amount.*USD/i), { target: { value: "123.4567" } });
  fireEvent.change(rateInput(), { target: { value: "0.25" } });
  fireEvent.change(screen.getByLabelText("Operation"), { target: { value: "div" } });
  await waitFor(() => expect((screen.getByLabelText(/final local amount.*AED/i) as HTMLInputElement).value).toBe("493.8268"));
  fireEvent.click(screen.getByTestId("ppe-save"));
  await waitFor(() => expect(postedPayload).toMatchObject({
    purchaseAppliedAmount: 123.4567, amount: 493.8268, amountLocal: 493.8268,
    currencyCode: "AED", exchangeRate: 4, kind: "remaining", typeDetails: { loadingRecordId: loading.id },
  }));
});

it.each([["credit", "Credit", "Credit Payment"], ["endorsement", "Endorsement", "Endorsement Payment"], ["advance", "Cash", "Advance Payment"]] as const)(
  "opens the Purchase Roznamcha entry for %s without posting",
  async (mode, source, label) => {
    fixtureOrder = { ...order, advance_paid: 0, form_data: { ...order.form_data, form: { ...order.form_data.form, paymentType: source, advancePercent: source === "Endorsement" ? 10 : 0 } } };
    window.history.replaceState({}, "", `/dashboard/journal/purchase-order-payment/${mode}?purchaseOrderNo=${order.purchase_order_no}${source === "Cash" ? "&paymentType=cash" : ""}`);
    render(<PurchaseOrderPaymentJournal mode={mode} paymentPage />);
    const trigger = mode === "credit" ? await screen.findByRole("button", { name: "Add Payment Entry" }) : await screen.findByTestId("ppe-new-payment");
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "New Roznamcha Entry" });
    expect(dialog.textContent).toContain(label);
    expect(dialog.textContent).toContain(order.purchase_order_no);
    expect(vi.mocked(fetch).mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
  }
);
