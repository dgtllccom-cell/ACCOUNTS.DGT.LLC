import React from "react";
import { NextRequest } from "next/server";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ query: vi.fn(), preview: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requireErpSession: async () => ({ userId: "u", roles: ["country_user"] }), ErpAuthError: class extends Error {} }));
vi.mock("@/lib/api/scope-middleware", () => ({ authorizeApiScope: vi.fn(), sessionSqlScope: () => ({}), sqlScopeCondition: (sql: any) => sql`true` }));
vi.mock("@/lib/services/lane-settlement-preview", () => ({ laneSettlementPreview: mocks.preview }));
vi.mock("@/lib/db/local-postgres", () => {
  type Fragment = { text: string; values: unknown[] };
  const fragment = (input: unknown): input is Fragment => !!input && typeof input === "object" && "text" in input && "values" in input;
  const sql = (parts: TemplateStringsArray, ...args: unknown[]) => {
    const text = parts.reduce((s, part, i) => (!i ? part : s + (fragment(args[i - 1]) ? (args[i - 1] as Fragment).text : "?") + part), "");
    return /^\s*select l\.id/i.test(text) ? mocks.query(text) : { text, values: [] };
  };
  return { withReadPg: (fn: (conn: typeof sql) => unknown) => fn(sql) };
});
import { GET } from "@/app/api/erp/sales/loading/[id]/payable/route";
import { LoadingPayableBanner, readLoadingPaymentParams } from "@/features/sales/components/loading-payable-banner";

const id = "278555ce-e7fc-4ad2-81be-61871064b7cf";
const row = { id, entry_no: 2, container_number: "MSKU1234567", goods: [{ line: 0, quantity: 2 }], order_id: "o1", sales_order_no: "SO-1",
  form_data: { transferTrace: { settlement: { finalCurrency: "AED", originalAmount: 1000, finalAmount: 3670 } } }, lane_id: "lane-1", transfer_destination: "remaining_payment" };
const get = () => GET(new NextRequest(`http://t/api/erp/sales/loading/${id}/payable`), { params: Promise.resolve({ id }) });
beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal("React", React); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("10 containers, 2 loaded and transferred: payable = this loading's value minus its advance share and payments, in the approved currency", async () => {
  mocks.query.mockResolvedValueOnce([row]);
  // booking currency: value 200 (2 of 10 × 1,000), advance share 20, paid 0 → outstanding 180 → AED at 3.67
  mocks.preview.mockResolvedValueOnce({ totalQuantity: 10, loadings: [{ id, value: 200, advanceAllocated: 20, paid: 20, outstanding: 180, complete: false }] });
  const body = (await (await get()).json()).data;
  expect(body).toMatchObject({ loadingNo: "LE-000002", quantity: 2, contractQuantity: 10, currency: "AED", value: 734, payable: 660.6, salesOrderNo: "SO-1" });
});

it("an untransferred loading has no payable yet", async () => {
  mocks.query.mockResolvedValueOnce([{ ...row, lane_id: null, transfer_destination: null }]);
  const body = (await (await get()).json()).data;
  expect(body.payable).toBeNull();
  expect(body.reason).toBe("NOT_TRANSFERRED");
  expect(mocks.preview).not.toHaveBeenCalled();
});

it("the Remaining Payment banner reads ?fromLoading=true&loadingRecordId=… and fills the receipt with exactly that amount", async () => {
  expect(readLoadingPaymentParams(`?fromLoading=true&loadingRecordId=${id}`)).toBe(id);
  expect(readLoadingPaymentParams(`?loadingRecordId=${id}`)).toBe("");
  window.history.replaceState({}, "", `/dashboard/journal/sales-order-payment/remaining?salesOrderNo=SO-1&fromLoading=true&loadingRecordId=${id}`);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, data: { recordId: id, salesOrderNo: "SO-1", loadingNo: "LE-000002", container: "MSKU1234567", quantity: 2, contractQuantity: 10, currency: "AED", value: 734, advanceAllocated: 73.4, paid: 0, payable: 660.6 } }))));
  const onUse = vi.fn();
  render(<LoadingPayableBanner salesOrderNo="SO-1" lang="en" onUse={onUse} />);
  expect(await screen.findByText(/Payment for loading LE-000002/)).toBeTruthy();
  fireEvent.click(screen.getByTestId("loading-payable-use"));
  expect(onUse).toHaveBeenCalledWith(660.6, "AED");
  cleanup();
  // another bill selected in the journal: the banner stays hidden
  render(<LoadingPayableBanner salesOrderNo="SO-2" lang="en" onUse={onUse} />);
  await new Promise((r) => setTimeout(r, 0));
  expect(screen.queryByTestId("loading-payable-banner")).toBeNull();
});
