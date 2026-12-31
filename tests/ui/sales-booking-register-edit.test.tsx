// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SalesBookingGlobalRegisterView } from "@/features/sales/components/sales-booking-global-register-view";

const { apiGet, apiFetch, push } = vi.hoisted(() => ({ apiGet: vi.fn(), apiFetch: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(""), useRouter: () => ({ push }) }));
vi.mock("@/lib/api/client", () => ({ apiGet, apiFetch }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/components/invoices/invoice-document-view", () => ({ InvoiceDocumentView: () => null }));
vi.mock("@/features/document-intelligence/components/entry-method-selector", () => ({ EntryMethodSelector: () => null }));
vi.mock("@/features/sales/components/sales-order-wizard.jsx", () => ({ SalesOrderWizard: () => null }));

const openId = "8ed6b806-de27-41c2-949a-0a8d45578973";
const postedId = "a237f271-2948-4e45-b9a4-4a08bc9764c9";
const form = { saleSource: "lot", saleMode: "export", salesCurrency: "USD", secondaryCurrency: "AED", paymentType: "Credit" };
const rows = [
  { id: openId, salesBookingOrderNumber: "SO-00000002", status: "pending", form_data: { form } },
  { id: postedId, salesBookingOrderNumber: "SO-00000001", status: "transferred", form_data: { form, workflow: { transferStatus: "transferred" } } },
];

beforeEach(() => {
  vi.stubGlobal("React", React);
  push.mockReset();
  apiGet.mockReset().mockImplementation(async (url: string) => (url.includes("booking-journal") ? { reports: rows, nextCursor: null } : {}));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("offers Edit in a Sales Booking row menu, opens the order in the wizard, and locks a transferred booking", async () => {
  render(<SalesBookingGlobalRegisterView session={{ isSuperAdmin: true, canViewFinancials: true, permissions: ["*:*"] }} lang="en" />);
  fireEvent.click(await screen.findByRole("button", { name: "Actions SO-00000002" }));
  fireEvent.click(screen.getByTestId(`sales-row-edit-${openId}`));
  expect(push).toHaveBeenCalledWith(`/dashboard/sales/new-sales-booking-order?salesOrderId=${openId}`);

  // Edit switched the page to the form; a fresh register shows the transferred row's Edit locked
  cleanup();
  render(<SalesBookingGlobalRegisterView session={{ isSuperAdmin: true, canViewFinancials: true, permissions: ["*:*"] }} lang="en" />);
  fireEvent.click(await screen.findByRole("button", { name: "Actions SO-00000001" }));
  // an admin may correct a transferred booking
  expect((screen.getByTestId(`sales-row-edit-${postedId}`) as HTMLButtonElement).disabled).toBe(false);

  // a user without an admin role still sees it locked
  cleanup();
  render(<SalesBookingGlobalRegisterView session={{ isSuperAdmin: false, canViewFinancials: true, permissions: ["sales:read"], roles: ["sales"] } as any} lang="en" />);
  fireEvent.click(await screen.findByRole("button", { name: "Actions SO-00000001" }));
  expect((screen.getByTestId(`sales-row-edit-${postedId}`) as HTMLButtonElement).disabled).toBe(true);
});

it("a draft Local Sale shows its Transfer disabled with the reason and an Open / Edit button in the report", async () => {
  const localForm = { saleSource: "local", saleMode: "local", customerAccountName: "C", salesAccountName: "S", salesCurrency: "AED", secondaryCurrency: "AED" };
  const draftOrder = { id: openId, sales_order_no: "SO-00000002", sales_status: "draft", form_data: { form: localForm, goodsEntries: [{ goodsName: "Walnut", qtyNo: 1, totalAmount: 10, finalAmount: 10 }] } };
  apiGet.mockImplementation(async (url: string) => url.includes("booking-journal")
    ? { reports: [{ id: openId, salesBookingOrderNumber: "SO-00000002", status: "pending", form_data: draftOrder.form_data }], nextCursor: null }
    : { order: draftOrder });
  render(<SalesBookingGlobalRegisterView session={{ isSuperAdmin: true, canViewFinancials: true, permissions: ["*:*"] }} lang="en" initialSource="local" />);
  fireEvent.click(await screen.findByRole("button", { name: "Actions SO-00000002" }));
  fireEvent.click(screen.getByRole("button", { name: "Transfer" }));
  expect((await screen.findByTestId("sbtr-post-blocked")).textContent).toMatch(/draft/i);
  fireEvent.click(await screen.findByTestId("sbtr-edit"));
  expect(push).toHaveBeenCalledWith(expect.stringContaining(`salesOrderId=${openId}`));
});

it("shows how many times a bill was edited and edits straight into a chosen step", async () => {
  apiGet.mockImplementation(async (url: string) => (url.includes("booking-journal")
    ? { reports: [{ ...rows[0], editCount: 2 }, rows[1]], nextCursor: null } : {}));
  render(<SalesBookingGlobalRegisterView session={{ isSuperAdmin: true, canViewFinancials: true, permissions: ["*:*"] }} lang="en" />);
  expect((await screen.findByTestId("sbr-edit-count")).textContent).toBe("✎ +2");
  fireEvent.click(await screen.findByRole("button", { name: "Actions SO-00000002" }));
  fireEvent.click(screen.getByTestId("sales-row-edit-step-3"));
  expect(push).toHaveBeenCalledWith(`/dashboard/sales/new-sales-booking-order?salesOrderId=${openId}&step=3`);
});
