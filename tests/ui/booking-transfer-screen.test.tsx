// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BookingLedgerTransferDialog } from "@/features/purchases/components/booking-ledger-transfer-dialog";
import { printStore } from "@/lib/store/print-store";
import { isMarkedBill, markFirst } from "@/features/journal/components/marked-bill";

vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/lib/reports/resolve-document-branding", () => ({ resolveDocumentBranding: async () => ({ legalName: "Test Company" }) }));

const order = { id: "o1", purchaseBookingOrderNumber: "AE-001-0004", purchaseAmount: 193375, exchange_rate: 3.675, advance_paid: 19337, form_data: { form: { paymentType: "Advance", advancePercent: 10 }, goodsEntries: [{ goodsName: "Cashew", qtyNo: 1300, totalAmount: 193375 }] } };
const history = { evidence: "none", createdAt: "2026-12-08T08:00:00Z", createdBy: "Owner", editedAfterTransfer: false, posting: null, lastAdvanceOn: null, lastPaymentOn: null, loadings: [{ no: "LD-1", container: "MSKU1", on: "2026-12-12", quantity: 500, received: false, receivedOn: null }], payments: [{ id: "p1", on: "2026-12-10", kind: "advance", serial: "DXB-9", amount: 71063.47, currency: "AED", applied: 19337, base: 71063.47 }], billSerials: { superAdmin: "GBL-77", country: "UAE-66", branch: "DXB-55" }, accounts: { debit: { number: "ACC-44", phone: "+971 4 000" }, credit: { number: "C-013", phone: "+971 5 111", address: "Deira" } }, expenseBills: 0 };
const preview = { billNo: "AE-001-0004", paymentType: "Advance", currency: "USD", operator: "*", rate: 3.675, originalAmount: 193375, baseAmount: 710653.13, savedBase: null, debit: { id: "d", code: "ACC-44", name: "Purchases" }, credit: { id: "c", code: "C-013", name: "Yaaqoub" }, alreadyPosted: false, postedEntryId: null, canPost: true, blockers: [], history };
const postedPreview = { ...preview, alreadyPosted: true, canPost: false, blockers: ["This booking is already posted to the ledger. It cannot be posted again."], history: { ...history, evidence: "verified", posting: { postedAt: "2026-12-16T10:00:00Z", postedBy: "Owner", superAdminSerial: "GBL-1", countrySerial: "AE-2", branchSerial: "DXB-3" } } };

let current: any, posts: RequestInit[], postReply: any;
const props = { orderId: "o1", order, finalCurrency: "AED", open: true, lang: "en", onClose: vi.fn(), onPosted: vi.fn(), onOpenPayment: vi.fn() };
beforeEach(() => {
  vi.stubGlobal("React", React);
  current = preview; posts = []; postReply = { ok: true, data: {} };
  Object.values(props).forEach((p) => typeof p === "function" && (p as any).mockReset());
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
    if (init?.method === "POST") { posts.push(init); if (postReply.ok) current = postedPreview; return { ok: postReply.ok, json: async () => postReply }; }
    return { ok: true, json: async () => ({ ok: true, data: current }) };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("opening writes nothing; one press posts once and the screen turns to Transferred with the serials", async () => {
  render(<BookingLedgerTransferDialog {...props} />);
  const button = await screen.findByTestId("transfer-confirm");
  expect(posts).toHaveLength(0);
  fireEvent.click(button); fireEvent.click(button);
  expect((await screen.findByTestId("transfer-done")).textContent).toContain("Transferred");
  expect(posts).toHaveLength(1);
  expect(JSON.parse(String(posts[0].body))).toEqual({ paymentType: "Advance" });
  expect(props.onPosted).toHaveBeenCalledTimes(1);
  expect(props.onClose).not.toHaveBeenCalled();
  expect(screen.queryByTestId("transfer-confirm")).toBeNull();
  expect(screen.getByTestId("transfer-history").textContent).toContain("DXB-3");
});

it("shows both currencies and marks the remaining stage", async () => {
  current = postedPreview;
  render(<BookingLedgerTransferDialog {...props} />);
  const pay = (await screen.findByTestId("transfer-payment")).textContent!;
  for (const x of ["× 3.675", "193,375.00", "710,653.13", "19,337.50", "71,065.31", "174,038.00"]) expect(pay).toContain(x);
  expect(document.querySelector("[data-stage=remaining]")?.getAttribute("data-state")).toBe("here");
  fireEvent.click(screen.getByTestId("transfer-open-payment"));
  expect(props.onOpenPayment).toHaveBeenCalledWith(order);
});

it("the screen is an app view (cards, DR | CR, goods, loadings) and the formal bill goes only to Print / PDF", async () => {
  render(<BookingLedgerTransferDialog {...props} />);
  await screen.findByTestId("transfer-cards");
  expect(screen.queryByTestId("transfer-frame")).toBeNull();
  expect(screen.queryByTestId("transfer-sheet")).toBeNull();
  expect(screen.getByTestId("transfer-status").textContent).toBe("Pending");
  expect(screen.getByTestId("transfer-title").getAttribute("title")).toBe("AE-001-0004 · GBL-77 · UAE-66 · DXB-55");
  expect(screen.getByTestId("transfer-card-amounts").textContent).toContain("710,653.13");
  expect(screen.getByTestId("transfer-debit").textContent).toContain("+971 4 000");
  expect(screen.getByTestId("transfer-credit").textContent).toContain("Deira");
  const goods = screen.getByTestId("transfer-goods");
  expect(goods.textContent).toContain("Cashew");
  expect(goods.querySelector("tfoot")).toBeNull();
  expect(screen.getByTestId("transfer-loading").textContent).toContain("MSKU1");
  fireEvent.click(screen.getByTestId("transfer-menu"));
  expect(screen.getByTestId("transfer-open-bill").getAttribute("href")).toContain("new-purchase-booking-order?id=o1");
  expect(screen.getByTestId("transfer-open-ledger").getAttribute("href")).toContain("ledgerId=d");
  fireEvent.click(screen.getByTestId("transfer-print"));
  const page = printStore.getState().htmlContent;
  for (const x of ["+971 4 000", "Deira", "GBL-77", "UAE-66", "DXB-55", "193,375.00", "710,653.13", "19,337.00", "174,038.00", "DXB-9", "LD-1", "MSKU1", "Loading is going on", "Arial Narrow"]) expect(page).toContain(x);
  expect(screen.getByTestId("transfer-place").textContent).toContain("500 / 1,300");
});

it("a blocked bill cannot be posted and a failed post says so", async () => {
  current = { ...preview, canPost: false, blockers: ["The exchange rate is missing or zero."] };
  const { unmount } = render(<BookingLedgerTransferDialog {...props} />);
  expect(((await screen.findByTestId("transfer-confirm")) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByTestId("transfer-blockers").textContent).toContain("exchange rate");
  unmount();
  current = preview; postReply = { ok: false, error: { message: "Stopped" } };
  render(<BookingLedgerTransferDialog {...props} />);
  fireEvent.click(await screen.findByTestId("transfer-confirm"));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Stopped"));
  expect(screen.getByTestId("transfer-confirm")).toBeTruthy();
  expect(props.onPosted).not.toHaveBeenCalled();
});

it("a posted entry that does not check out is never shown as plain Transferred", async () => {
  current = { ...postedPreview, history: { ...postedPreview.history, evidence: "unverified" } };
  render(<BookingLedgerTransferDialog {...props} />);
  expect((await screen.findByTestId("transfer-done")).textContent).toContain("needs checking");
});

it("the marked bill comes first and only an exact number is marked", () => {
  const rows = [{ purchase_order_no: "AE-001-00041" }, { purchase_order_no: "AE-001-0004" }];
  expect(markFirst(rows, "AE-001-0004")[0]).toBe(rows[1]);
  expect(isMarkedBill(rows[0], "AE-001-0004")).toBe(false);
  expect(markFirst(rows, "")).toBe(rows);
});
