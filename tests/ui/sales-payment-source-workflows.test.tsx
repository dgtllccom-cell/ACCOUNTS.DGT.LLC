// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AdvancePage from "@/app/dashboard/journal/sales-order-payment/advance/page";
import CreditPage from "@/app/dashboard/journal/sales-order-payment/credit/page";
import RemainingPage from "@/app/dashboard/journal/sales-order-payment/remaining/page";
import FinalPage from "@/app/dashboard/journal/sales-order-payment/final/page";
import { reconcilePostedBill, type AuditVoucher, type PostedBill } from "@/lib/journal/posted-payment-summary";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/lib/hooks/use-erp-scope", () => ({ useErpScope: () => ({ isSuperAdmin: true, canViewFinancials: true }) }));
vi.mock("@/lib/purchase-ui/use-usd-rates", () => ({ useUsdRates: () => ({}) }));

const { ledgerRows } = vi.hoisted(() => ({ ledgerRows: [
  { ledgerId: "9b091cfb-4514-493f-9ad1-4b153d5656aa", ledgerCode: "CASH-1", ledgerName: "QA Cash", ledgerCurrency: "AED", accountKind: "asset", currentBalance: 0 },
  { ledgerId: "ae2c732c-2dea-4e4e-b5a4-475702ce88a0", ledgerCode: "CUS-1", ledgerName: "QA Customer", ledgerCurrency: "AED", accountKind: "asset", currentBalance: 0 },
] }));
vi.mock("@/features/reports/ledger-report/ledger-report-api", () => ({ listLedgerReportLedgers: async () => ({ ledgers: ledgerRows }) }));

const order = (source: "SB" | "LS", tag: string, method: string, advancePercent: number, paid: number) => ({
  id: `${source}-${tag}`, sales_order_no: `${source}-${tag}`, ledger_posting_status: "posted",
  payment_status: paid >= 100 ? "completed" : paid > 0 ? "partially_paid" : "pending",
  paid_amount: paid, remaining_amount: 100 - paid, order_total: 367, currency_code: "AED", exchange_rate: 3.67,
  form_data: { form: { saleSource: source === "LS" ? "local" : "stock", saleMode: "local", paymentType: method, advancePercent, customerAccountNo: "CUS-1" },
    transferTrace: { settlement: { finalCurrency: "AED", originalCurrency: "USD", originalAmount: 100, finalAmount: 367, exchangeRate: 3.67, operator: "*" } } },
});
const tags = ["AD", "CR", "RE", "CL"] as const;
const rows = (["SB", "LS"] as const).flatMap(source => [
  order(source, "AD", "Advance", 30, 0),
  order(source, "CR", "Credit", 0, 0),
  order(source, "RE", "Advance", 30, 30),
  order(source, "CL", "Credit", 0, 100),
]);

const { printCopies, moduleHeader } = vi.hoisted(() => ({ printCopies: vi.fn(), moduleHeader: vi.fn() }));
vi.mock("@/features/journal/components/payment-module-approved-header", async importOriginal => {
  const actual = await importOriginal<typeof import("@/features/journal/components/payment-module-approved-header")>();
  return {
    ...actual,
    PaymentModuleHeader: (props: React.ComponentProps<typeof actual.PaymentModuleHeader>) => {
      moduleHeader(props.rows);
      return <actual.PaymentModuleHeader {...props} />;
    },
  };
});
vi.mock("@/lib/reports/sales-payment-receipt", () => ({
  printSalesReceiptCopies: printCopies, printSalesPaymentReceipt: vi.fn(),
}));
const fetchMock = vi.fn();
const body = (data: unknown) => Promise.resolve({ ok: true, json: async () => ({ ok: true, data }) } as Response);

// The source list is an order cache, not the ledger. Model the new reporting
// endpoint independently with balanced, posted vouchers, including a verified zero.
function postedSale(record: ReturnType<typeof order>, actualPaid: number): PostedBill {
  const settlement = record.form_data.transferTrace.settlement;
  const voucher = (role: "bill" | "payment", amount: number): AuditVoucher => ({
    id: record.id + "-" + role, journalId: record.id + "-journal-" + role,
    role, kind: role === "bill" ? "booking" : "credit", date: "2026-11-25",
    postedAt: "2026-11-25T12:00:00Z", currency: settlement.finalCurrency,
    debit: amount, credit: amount, rate: 3.67, rateId: "qa-rate",
    rateEffectiveFrom: "2026-11-25T00:00:00Z", savedRate: null, savedUsd: null,
    debitRate: 3.67, creditRate: 3.67, voucherNo: record.id + "-" + role,
    appliedOriginal: null, paymentAmount: role === "payment" ? amount : null,
    paymentCurrency: settlement.finalCurrency, verified: true,
  });
  return reconcilePostedBill({
    id: record.id, source: record.id.startsWith("LS-") ? "local" : "booking",
    area: "sales", billNo: record.sales_order_no, countryId: "AE",
    country: "United Arab Emirates", branch: "Dubai", currency: settlement.finalCurrency,
    originalCurrency: settlement.originalCurrency, originalTotal: settlement.originalAmount,
    posted: true, endorsement: false,
    vouchers: [voucher("bill", settlement.finalAmount), ...(actualPaid > 0 ? [voucher("payment", actualPaid)] : [])],
  }, true);
}
const baselineRegister = rows.map(r => postedSale(r, r.id.endsWith("-CL") ? 367 : r.id.endsWith("-RE") ? 110.1 : 0));
function registerBody(url: string, reportRows: PostedBill[]) {
  const source = new URLSearchParams(url.split("?")[1]).get("source");
  return body({ rows: reportRows.filter(r => !source || source === "all" || r.source === source), showUsd: true, scopeCard: "countries" });
}
const isRegister = (url: string) => url.startsWith("/api/erp/journal/posted-payment-register?");

beforeEach(() => {
  printCopies.mockClear();
  moduleHeader.mockClear();
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })));
  window.history.replaceState({}, "", "/");
  fetchMock.mockReset().mockImplementation((url: string) =>
    url.startsWith("/api/erp/sales/orders?") ? body({ salesOrders: rows, nextCursor: null }) : isRegister(url) ? registerBody(url, baselineRegister) : body([]));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/** A page opened without a source starts on the bookings; this turns the mixed list on. */
const showAll = async () => { fireEvent.click(await screen.findByRole("button", { name: /^All Sources/ })); };

describe("Four Sales payment journal entrypoints with both source types", () => {
  it.each([
    ["Advance", () => AdvancePage({ searchParams: Promise.resolve({}) }), ["AD"]],
    ["Credit", () => CreditPage({ searchParams: Promise.resolve({}) }), ["CR"]],
    ["Remaining", () => RemainingPage({ searchParams: Promise.resolve({}) }), ["RE"]],
    ["Final", () => FinalPage({ searchParams: Promise.resolve({}) }), [...tags]],
  ] as const)("%s displays eligible Sales Booking and Local Sales rows and filters each source", async (_label, page, included) => {
    render(await page());
    await screen.findByText(`S#SB-${included[0]}`);
    // without a source the page starts on the bookings; the mixed list is only one click away
    expect(screen.queryByText(`S#LS-${included[0]}`)).toBeNull();
    await showAll();
    expect(screen.getByText(`S#LS-${included[0]}`)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Sales Booking \(/i }));
    await waitFor(() => expect(screen.queryByText(`S#LS-${included[0]}`)).toBeNull());
    await waitFor(() => { for (const tag of tags) expect(Boolean(screen.queryByText(`S#SB-${tag}`))).toBe((included as readonly string[]).includes(tag)); });
    fireEvent.click(screen.getByRole("button", { name: /^Local Sales \(/i }));
    await waitFor(() => expect(screen.queryByText(`S#SB-${included[0]}`)).toBeNull());
    await waitFor(() => { for (const tag of tags) expect(Boolean(screen.queryByText(`S#LS-${tag}`))).toBe((included as readonly string[]).includes(tag)); });
  });
});


it.each(["SB", "LS"] as const)("reprints the same persisted %s receipt twice via history without a POST", async source => {
  const receipt = {
    orderId: `${source}-CL`, number: `VR-${source}-301`, bill: `${source}-CL`, date: "2026-11-25",
    customer: "Test buyer", local: source === "LS", amount: 367, currency: "AED", method: "cash", reference: "A-301",
  };
  fetchMock.mockImplementation((url: string) => {
    if (url.startsWith("/api/erp/sales/orders?")) return body({ salesOrders: rows, nextCursor: null });
    if (url.startsWith(`/api/erp/sales/orders/${source}-CL/payments`)) return body({ payments: [{
      id: "existing-receipt", kind: "credit", entry_date: "2026-11-25", amount: 367, currency_code: "AED",
      status: "posted", receipt, roznamcha_entries: { status: "posted", voucher_no: receipt.number },
    }] });
    return body([]);
  });
  render(await FinalPage({ searchParams: Promise.resolve({}) }));
  await showAll();
  const bill = await screen.findByRole("button", { name: `S#${source}-CL` });
  fireEvent.click(bill.closest("tr")!);
  const actions = await screen.findByLabelText("Payment actions");
  const menu = actions.closest("details")!;
  menu.open = true;
  fireEvent.click(within(menu).getByRole("button", { name: "Print Receipt" }));
  menu.open = true;
  fireEvent.click(within(menu).getByRole("button", { name: "Print Receipt" }));
  expect(printCopies).toHaveBeenCalledTimes(2);
  expect(printCopies).toHaveBeenNthCalledWith(1, receipt, "en");
  expect(printCopies).toHaveBeenNthCalledWith(2, receipt, "en");
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
});

it.each([
  ["AED", false, "Entry: 20.00 USD", "Entry: 73.40 AED"],
  ["AED", true, "Entry: 73.40 AED", "Entry: 73.40 AED"],
  ["KWD", false, "Entry: 73.40 KWD", "Entry: —"],
] as const)("keeps history in verified bill currencies for %s settlement (no verified inverse = %s)", async (currency, missingRate, expectedOriginal, expectedBase) => {
  const record = order("LS", "RE", "Advance", 30, 30);
  if (missingRate) Object.assign(record.form_data.transferTrace.settlement, { exchangeRate: 0 });
  fetchMock.mockImplementation((url: string) => url.startsWith("/api/erp/sales/orders?")
    ? body({ salesOrders: [record], nextCursor: null })
    : url.includes("/LS-RE/payments") ? body({ payments: [{
      id: "persisted-fx", kind: "remaining", entry_date: "2026-11-25", amount: 73.4,
      currency_code: currency, exchange_rate: 1, status: "posted", reference_no: "QA-73",
    }] }) : body([]));
  render(await FinalPage({ searchParams: Promise.resolve({}) }));
  await showAll();
  fireEvent.click((await screen.findByRole("button", { name: "S#LS-RE" })).closest("tr")!);
  const paymentRow = (await screen.findByText("Ref: QA-73")).closest("tr")!;
  expect(paymentRow.textContent).toContain(expectedOriginal);
  expect(paymentRow.textContent).toContain(expectedBase);
  expect(paymentRow.textContent).not.toContain("Entry: 73.40 USD");
});


const cents = (source: "SB" | "LS", tag: string, method: string, open = true) => {
  const record = order(source, tag, method, method === "Advance" ? 30 : 0, 100);
  const fx = source === "LS";
  const due = open ? (fx ? 0.0027 : 0.01) : 0;
  return {
    ...record, payment_status: "partially_paid", paid_amount: 100 - due, remaining_amount: due,
    form_data: { ...record.form_data, transferTrace: { settlement: {
      ...record.form_data.transferTrace.settlement,
      originalCurrency: fx ? "USD" : "AED", finalAmount: fx ? 367 : 100, exchangeRate: fx ? 3.67 : 1,
    } } },
  };
};

it.each([
  ["Cash", "cash"],
  ["Account Transfer", "account-transfer"],
  ["Advance", "remaining"],
  ["Credit", "credit"],
] as const)("%s keeps a payable final cent on both Sales sources and removes zero", async (method, lane) => {
  const fixtureOrders = (["SB", "LS"] as const).flatMap(source => [cents(source, "CENT", method), cents(source, "ZERO", method, false)]);
  const fixtureRegister = fixtureOrders.map(r => postedSale(r, r.form_data.transferTrace.settlement.finalAmount - (r.id.endsWith("-CENT") ? 0.01 : 0)));
  fetchMock.mockImplementation((url: string) => url.startsWith("/api/erp/sales/orders?")
    ? body({ salesOrders: fixtureOrders, nextCursor: null }) : isRegister(url) ? registerBody(url, fixtureRegister) : body([]));
  render(lane === "remaining" ? await RemainingPage({ searchParams: Promise.resolve({}) }) :
    lane === "credit" ? await CreditPage({ searchParams: Promise.resolve({}) }) : await AdvancePage({ searchParams: Promise.resolve({ payment: lane }) }));
  await screen.findByRole("button", { name: "S#SB-CENT" });
  await showAll();
  for (const source of ["SB", "LS"]) {
    await waitFor(() => expect(screen.queryByRole("button", { name: `S#${source}-ZERO` })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: `Payment Entry ${source}-CENT` }));
    const bill = await screen.findByTestId("bill-payment-screen");
    expect(within(bill).getByRole("heading", { level: 1 }).textContent).toContain(`${source}-CENT`);
    expect(bill.textContent).toContain("0.01 AED");
    await waitFor(() => expect((within(bill).getByTestId("bpe-new") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(within(bill).getByTestId("bpe-new"));
    const form = within(await screen.findByRole("dialog", { name: "New receipt entry" }));
    const category = form.getByTestId("bpe-category") as HTMLSelectElement;
    // a Cash / Account Transfer bill can only be received that way; the others may choose
    expect([...category.options].map((option) => option.value)).toEqual(lane === "cash" ? ["cash"] : lane === "account-transfer" ? ["bank"] : ["bank", "cash", "business"]);
    expect(form.getByTestId("bpe-currency").textContent).toBe(source === "LS" ? "USD" : "AED");
    expect(Boolean(form.queryByTestId("bpe-receiverName"))).toBe(lane === "cash");
    expect(Boolean(form.queryByTestId("bpe-transferType"))).toBe(lane !== "cash");
    fireEvent.click(form.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByTestId("bpe-back"));
    await screen.findByRole("button", { name: "S#SB-CENT" });
  }
  expect(moduleHeader.mock.calls.at(-1)?.[0]).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "LS-CENT", due: 0.01, paid: 366.99, total: 367, currency: "AED", settled: false }),
    expect.objectContaining({ id: "SB-CENT", due: 0.01, settled: false }),
    expect.objectContaining({ id: "LS-ZERO", due: 0, settled: true }),
    expect.objectContaining({ id: "SB-ZERO", due: 0, settled: true }),
  ]));
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
});

it("reconciles a false cached paid flag and excludes only a verified fully paid credit bill", async () => {
  const stale = order("SB", "STALE", "Credit", 0, 100); // cache claims paid, no actual receipt
  const paid = order("LS", "REALPAID", "Credit", 0, 0); // cache claims unpaid, actual receipt exists
  const unknown = order("SB", "UNKNOWN", "Credit", 0, 100); // no verified financial proof
  const records = [stale, paid, unknown];
  const report = [postedSale(stale, 0), postedSale(paid, 367)];
  fetchMock.mockImplementation((url: string) => url.startsWith("/api/erp/sales/orders?")
    ? body({ salesOrders: records, nextCursor: null }) : isRegister(url) ? registerBody(url, report) : body([]));
  render(await CreditPage({ searchParams: Promise.resolve({}) }));
  const staleRow = (await screen.findByRole("button", { name: "S#SB-STALE" })).closest("tr")!;
  expect(await within(staleRow).findByText("AED 0.00")).toBeTruthy();
  expect(within(staleRow).getByText("Unpaid")).toBeTruthy();
  const unknownRow = (await screen.findByRole("button", { name: "S#SB-UNKNOWN" })).closest("tr")!;
  expect(within(unknownRow).getAllByText("Requires review").length).toBeGreaterThan(0);
  await waitFor(() => expect(screen.queryByRole("button", { name: "S#LS-REALPAID" })).toBeNull());
  // Reconciliation is read-only; it must not mutate cached balances or create receipts.
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
});

it("does not offer a new receipt in Final when the authoritative register proves the credit is fully paid", async () => {
  const stale = order("LS", "REALPAID", "Credit", 0, 0);
  fetchMock.mockImplementation((url: string) => url.startsWith("/api/erp/sales/orders?")
    ? body({ salesOrders: [stale], nextCursor: null }) : isRegister(url) ? registerBody(url, [postedSale(stale, 367)]) : body([]));
  render(await FinalPage({ searchParams: Promise.resolve({}) }));
  await showAll();
  const row = (await screen.findByRole("button", { name: "S#LS-REALPAID" })).closest("tr")!;
  expect(await within(row).findByText("Fully Paid")).toBeTruthy();
  expect(within(row).queryByRole("button", { name: "Payment Entry LS-REALPAID" })).toBeNull();
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
});

const shortcutInvoiceId = "d3c6b091-4f48-42cc-9bea-c42ab19cb934";
const shortcutOrderId = "5edac6a2-4013-4a24-bd70-58176dd90d8d";
async function invoiceShortcut(source: "SB" | "LS", billState: "ready" | "zero" | "draft" | "missing-review", invoiceState: string) {
  let record = { ...cents(source, "INV", "Invoice", billState !== "zero"), id: shortcutOrderId };
  if (billState === "draft") record.ledger_posting_status = "draft";
  if (billState === "missing-review") record = { ...record, form_data: { ...record.form_data, transferTrace: {} } } as typeof record;
  fetchMock.mockImplementation((url: string) => {
    if (url.startsWith(`/api/erp/sales/orders/${shortcutOrderId}?transfer=1`)) return body({ order: record });
    if (url.startsWith(`/api/erp/business-edit-invoices/${shortcutInvoiceId}`)) return body({ invoice: {
      id: shortcutInvoiceId, sourceId: record.id, sourceTable: "sales_orders", txnKind: "sales",
      sourceModule: source === "LS" ? "local_sales" : "sales_booking", status: invoiceState, docType: "commercial_invoice",
    } });
    return body([]);
  });
  render(await RemainingPage({ searchParams: Promise.resolve({ orderId: record.id, invoiceId: shortcutInvoiceId }) }));
}

it.each(["SB", "LS"] as const)("opens the %s finalized invoice shortcut only for its reviewed payable cent", async source => {
  await invoiceShortcut(source, "ready", "finalized");
  expect((await screen.findByTestId("bill-payment-screen")).textContent).toContain(`${source}-INV`);
  await waitFor(() => expect((screen.getByTestId("bpe-new") as HTMLButtonElement).disabled).toBe(false));
  expect(fetchMock.mock.calls.some(([url]) => url.includes(shortcutInvoiceId))).toBe(true);
});

it.each(["zero", "draft", "missing-review"] as const)("does not open or offer an invoice receipt for a %s bill", async state => {
  await invoiceShortcut("LS", state, "finalized");
  await screen.findByText("Receipt is not available for this sales bill and payment stage.");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByTestId("bill-payment-screen")).toBeNull();
  expect(fetchMock.mock.calls.some(([url]) => url.includes(shortcutInvoiceId))).toBe(false);
});

it("does not open a draft invoice shortcut even if the original bill itself has one payable cent", async () => {
  await invoiceShortcut("SB", "ready", "draft");
  await screen.findByText("A finalized invoice linked to the original sales bill is required.");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByTestId("bill-payment-screen")).toBeNull();
});

it("does not let a bare bill-number URL bypass the selected payment stage", async () => {
  window.history.replaceState({}, "", "/?salesOrderNo=LS-CR");
  render(await RemainingPage({ searchParams: Promise.resolve({}) }));
  await showAll();
  expect(await screen.findByRole("button", { name: "S#LS-RE" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "S#LS-CR" })).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByTestId("bill-payment-screen")).toBeNull();
});


it("keeps a zero-balance bill visible for Final reconciliation without a payment shortcut", async () => {
  const record = cents("LS", "ZERO", "Cash", false);
  fetchMock.mockImplementation((url: string) => url.startsWith("/api/erp/sales/orders?")
    ? body({ salesOrders: [record], nextCursor: null }) : body({ payments: [] }));
  render(await FinalPage({ searchParams: Promise.resolve({}) }));
  await showAll();
  fireEvent.click((await screen.findByRole("button", { name: "S#LS-ZERO" })).closest("tr")!);
  expect(await screen.findByText(/No payment transactions posted yet/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /payment entry/i })).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByTestId("bill-payment-screen")).toBeNull();
});

it.each(["SB", "LS"] as const)("opens the matching fields for each category and sends the receipt in the bill's currency for %s", async source => {
  const posted: any[] = [];
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (init?.method === "POST") { posted.push(JSON.parse(String(init.body))); return Promise.resolve({ ok: false, json: async () => ({ ok: false, error: { message: "Fixture captured without posting." } }) } as Response); }
    return url.startsWith("/api/erp/sales/orders?") ? body({ salesOrders: rows, nextCursor: null }) : body({ payments: [] });
  });
  render(await AdvancePage({ searchParams: Promise.resolve({}) }));
  await showAll();
  fireEvent.click(await screen.findByRole("button", { name: `Payment Entry ${source}-AD` }));
  await waitFor(() => expect((screen.getByTestId("bpe-new") as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByTestId("bpe-new"));
  const form = within(await screen.findByRole("dialog", { name: "New receipt entry" }));
  fireEvent.change(form.getByTestId("bpe-category"), { target: { value: "cash" } });
  expect(form.queryByTestId("bpe-transferType")).toBeNull();
  fireEvent.change(form.getByTestId("bpe-receiverName"), { target: { value: "QA Payer" } });
  fireEvent.change(form.getByTestId("bpe-receiverMobile"), { target: { value: "0500000000" } });
  fireEvent.click(form.getByTestId("bpe-account"));
  fireEvent.keyDown(form.getByTestId("bpe-account-search"), { key: "Enter" });
  fireEvent.change(form.getByTestId("bpe-amount"), { target: { value: "31" } });
  fireEvent.click(form.getByTestId("bpe-review"));
  expect(form.getByRole("alert").textContent).toContain("30.00 USD"); // only the agreed 30% advance
  expect((form.getByTestId("bpe-save") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(form.getByTestId("bpe-edit"));
  expect(posted).toHaveLength(0);
  fireEvent.change(form.getByTestId("bpe-amount"), { target: { value: "30" } });
  expect(form.getByTestId("bpe-final").textContent).toBe("110.10");
  fireEvent.click(form.getByTestId("bpe-review"));
  expect(posted).toHaveLength(0); // the entry is looked at first
  fireEvent.click(form.getByTestId("bpe-save"));
  await waitFor(() => expect(posted[0]).toMatchObject({
    kind: "advance", linkedBalanceReceipt: true, receiptInput: { currency: "USD", amount: 30 }, currencyCode: "AED", amount: 110.1, debitLedgerId: ledgerRows[0].ledgerId, creditLedgerId: ledgerRows[1].ledgerId,
    receiptDetails: { channel: "cash", partyName: "QA Payer", mobile: "0500000000" }, entry: { category: "cash", receiverName: "QA Payer" },
  }));
  expect(await form.findByText("Fixture captured without posting.")).toBeTruthy();
});

it.each([
  ["SB", "stock"],
  ["SB", "endorse"],
  ["LS", "local"],
] as const)("a bill without a booking settlement opens the same window and posts as those bills always did: %s / %s", async (source, saleSource) => {
  const payType = saleSource === "endorse" ? "Endorsement" : "Advance";
  const { transferTrace: _unused, ...legacyData } = order(source, "LEGACY", payType, 30, 0).form_data;
  const record = { ...order(source, "LEGACY", payType, 30, 0), form_data: { ...legacyData, form: { ...legacyData.form, saleSource, saleType: saleSource } } };
  const posted: Array<{ url: string; payload: any }> = [];
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (init?.method === "POST") { posted.push({ url, payload: JSON.parse(String(init.body)) }); return Promise.resolve({ ok: false, json: async () => ({ ok: false, error: { message: "Fixture captured without posting." } }) } as Response); }
    return url.startsWith("/api/erp/sales/orders?") ? body({ salesOrders: [record], nextCursor: null }) : body({ payments: [] });
  });
  render(await AdvancePage({ searchParams: Promise.resolve({}) }));
  await showAll();
  const bill = await screen.findByRole("button", { name: `S#${source}-LEGACY` });
  fireEvent.click(within(bill.closest("tr")!).getByRole("button", { name: "Row actions" }));
  fireEvent.click(await screen.findByRole("button", { name: /^Payment Entry$/ }));
  await screen.findByTestId("bill-payment-screen");
  await waitFor(() => expect((screen.getByTestId("bpe-new") as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByTestId("bpe-new"));
  const form = within(await screen.findByRole("dialog", { name: "New receipt entry" }));
  const currency = form.getByTestId("bpe-currency").textContent!;
  fireEvent.change(form.getByTestId("bpe-category"), { target: { value: "cash" } });
  fireEvent.change(form.getByTestId("bpe-receiverName"), { target: { value: "QA Payer" } });
  fireEvent.change(form.getByTestId("bpe-receiverMobile"), { target: { value: "0500000000" } });
  fireEvent.click(form.getByTestId("bpe-account"));
  fireEvent.keyDown(form.getByTestId("bpe-account-search"), { key: "Enter" });
  fireEvent.change(form.getByTestId("bpe-amount"), { target: { value: "10" } });
  if (form.queryByTestId("bpe-rate")) fireEvent.change(form.getByTestId("bpe-rate"), { target: { value: "3.67" } });
  fireEvent.click(form.getByTestId("bpe-review"));
  expect(posted).toHaveLength(0);
  fireEvent.click(form.getByTestId("bpe-save"));
  await waitFor(() => expect(posted).toHaveLength(1));
  expect(posted[0].url).toBe("/api/erp/daily-payments/post");
  expect(posted[0].payload).toMatchObject({ targetType: source === "LS" ? "local_sales" : "sales_booking", direction: "sales_payment", condition: "advance", method: "cash", amount: 10, currencyCode: currency,
    creditLedgerId: ledgerRows[1].ledgerId, methodDetails: { cashPartyName: "QA Payer", cashMobile: "0500000000" }, entry: { category: "cash", receiverName: "QA Payer" } });
  expect(await form.findByText("Fixture captured without posting.")).toBeTruthy(); // the reason stays in the window, nothing is lost
});

describe.each(["SB", "LS"] as const)("existing %s payment routes", source => {
  it.each([
    ["Credit Payment", "Credit", 0, 0, () => CreditPage({ searchParams: Promise.resolve({}) })],
    ["Remaining Payment", "Advance", 30, 30, () => RemainingPage({ searchParams: Promise.resolve({}) })],
    ["Final Payment", "Credit", 0, 0, () => FinalPage({ searchParams: Promise.resolve({}) })],
  ] as const)("keeps the %s stage when opening the classic form", async (stage, method, advance, paid, page) => {
    const original = order(source, "OLD", method, advance, paid);
    // Classic balances are already expressed in the order total's currency.
    if (stage === "Remaining Payment") Object.assign(original, { paid_amount: 115, remaining_amount: 252 });
    const { transferTrace: _unused, ...oldData } = original.form_data;
    fetchMock.mockImplementation((url: string) => url.startsWith("/api/erp/sales/orders?")
      ? body({ salesOrders: [{ ...original, form_data: oldData }], nextCursor: null }) :
        url.startsWith("/api/erp/sales/loading-records?") ? body({ records: [{
          id: "test-loading", loading_status: "loaded", loading_record_no: "QA-01",
          report_payload: { loadedQuantity: 1, netWeight: 20, grossWeight: 21, priceRateC1: 100 }
        }] }) : body({ payments: [] }));
    render(await page());
    await showAll();
    const bill = await screen.findByRole("button", { name: `S#${source}-OLD` });
    fireEvent.click(within(bill.closest("tr")!).getByRole("button", { name: "Row actions" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Payment Entry$/ }));
    // Local Sales bills have no booking settlement: Payment Entry opens the payment form directly.
    if (source === "SB") fireEvent.click(await screen.findByRole("button", { name: "Open Existing Payment Form" }));
    else {
      await screen.findByTestId("bill-payment-screen");
      expect(screen.queryByRole("button", { name: "Open Existing Payment Form" })).toBeNull();
      await waitFor(() => expect((screen.getByTestId("bpe-new") as HTMLButtonElement).disabled).toBe(false));
      fireEvent.click(screen.getByTestId("bpe-new"));
      expect((await screen.findByRole("dialog", { name: "New receipt entry" })).textContent).toContain(`Local Sales ${stage.replace(" Payment", "")}`);
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
      return;
    }
    if (stage === "Remaining Payment") fireEvent.click(await screen.findByRole("button", { name: /Container #QA-01/ }));
    const channel = await screen.findByLabelText("Payment Type / Channel") as HTMLSelectElement;
    fireEvent.change(channel, { target: { value: "bank_transfer" } });
    expect((screen.getByLabelText("Payment Condition") as HTMLInputElement).value).toBe(stage);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });
});

describe("Daily Payment Entry options fix the source (no All / Booking / Local pills)", () => {
  it.each([["local", "LS", "SB"], ["booking", "SB", "LS"]] as const)("?source=%s shows only its own bills", async (source, shown, hidden) => {
    render(await CreditPage({ searchParams: Promise.resolve({ source }) }));
    await screen.findByText(`S#${shown}-CR`);
    expect(screen.queryByText(`S#${hidden}-CR`)).toBeNull();
    expect(screen.queryByRole("button", { name: /^All Sources \(/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Local Sales \(/i })).toBeNull();
  });
});

// View of a local sale opens the new bill page, not the earlier window with eight cards, also when nothing can be paid any more
it.each([["CR", () => CreditPage({ searchParams: Promise.resolve({ source: "local" }) })], ["CL", () => FinalPage({ searchParams: Promise.resolve({ source: "local" }) })]] as const)("the bill number of a local sale (%s) opens the bill page", async (tag, page) => {
  render(await page());
  fireEvent.click(await screen.findByRole("button", { name: `S#LS-${tag}` }));
  const bill = await screen.findByTestId("bill-payment-screen");
  expect(bill.textContent).toContain(`LS-${tag}`);
  expect(bill.textContent).toContain("Credit receipt");
  if (tag === "CL") expect((screen.getByTestId("bpe-new") as HTMLButtonElement).disabled).toBe(true);
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
});

it.each([["CR", () => CreditPage({ searchParams: Promise.resolve({ source: "booking" }) })], ["CL", () => FinalPage({ searchParams: Promise.resolve({ source: "booking" }) })]] as const)("the bill number of a sales booking (%s) opens the bill page", async (tag, page) => {
  render(await page());
  fireEvent.click(await screen.findByRole("button", { name: `S#SB-${tag}` }));
  const bill = await screen.findByTestId("bill-payment-screen");
  expect(bill.textContent).toContain(`SB-${tag}`);
  if (tag === "CL") expect((screen.getByTestId("bpe-new") as HTMLButtonElement).disabled).toBe(true);
  expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
});
