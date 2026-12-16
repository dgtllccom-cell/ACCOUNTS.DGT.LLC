import { describe, expect, it } from "vitest";
import { bookingMoney, bookingStages, goodsPlace, purchaseTotal, type BookingTransferHistory } from "@/lib/purchases/booking-position";
import { resolvePurchaseBookingPaymentEntryDestination } from "@/lib/services/purchase-booking-transfer-routing";

const history = (o: Partial<BookingTransferHistory> = {}): BookingTransferHistory => ({ evidence: "verified", createdAt: null, createdBy: null, editedAfterTransfer: false, posting: null, lastAdvanceOn: null, lastPaymentOn: null, loadings: [], payments: [], billSerials: { superAdmin: null, country: null, branch: null }, accounts: { debit: null, credit: null }, expenseBills: 0, ...o });
const load = (received: boolean) => ({ no: "L", container: null, on: null, quantity: 5, received, receivedOn: null });
const order = (form: Record<string, unknown>, o: Record<string, unknown> = {}) => ({ purchaseAmount: 193375, exchange_rate: 3.675, advance_paid: 0, remaining_paid: 0, credit_amount: 0, remaining_due: 193375, form_data: { form }, ...o });
const states = (o: any, transferred = true, h = history()) => Object.fromEntries(bookingStages({ order: o, transferred, money: bookingMoney(o, 193375), history: h }).map((s) => [s.key, s.state]));

describe("booking money, in the purchase currency", () => {
  it("advance bill: agreed advance, paid, remaining", () => {
    expect(bookingMoney(order({ paymentType: "Advance", advancePercent: "10" }, { advance_paid: 19337 }), 193375)).toEqual({ condition: "advance", advancePercent: 10, total: 193375, advanceAgreed: 19337.5, paid: 19337, remaining: 174038 });
  });
  it("credit bill has no advance even when a percentage was left on the form; a paid credit counts as paid", () => {
    const m = bookingMoney(order({ paymentType: "Credit", advancePercent: 10 }, { credit_amount: 193375 }), 193375);
    expect([m.condition, m.advancePercent, m.paid, m.remaining]).toEqual(["credit", 0, 193375, 0]);
  });
});

describe("where is the bill", () => {
  it("not transferred: the bill is at Transfer and nowhere else", () => {
    const s = states(order({ paymentType: "Advance", advancePercent: 10 }), false);
    expect(Object.entries(s).filter(([, v]) => v === "here").map(([k]) => k)).toEqual(["transfer"]);
  });
  it("advance unpaid, then paid, then settled", () => {
    const f = { paymentType: "Advance", advancePercent: 10 };
    expect(states(order(f))).toMatchObject({ advance: "here", remaining: "waiting", final: "waiting" });
    expect(states(order(f, { advance_paid: 19337 }))).toMatchObject({ advance: "done", remaining: "here" });
    expect(states(order(f, { advance_paid: 193375, payment_status: "paid" }))).toMatchObject({ advance: "done", remaining: "done", final: "done" });
  });
  it("credit bill: advance not needed, the remaining page is where it is", () => {
    const o = order({ paymentType: "Credit" });
    expect(states(o)).toMatchObject({ advance: "not_needed", remaining: "here" });
    expect(resolvePurchaseBookingPaymentEntryDestination(o).flow).toBe("credit");
  });
  it("loading and expenses come from the records, never from a guess", () => {
    expect(states(order({ paymentType: "Credit" }), true, history({ loadings: [load(true), load(false)], expenseBills: 3 }))).toMatchObject({ loading: "in_progress", expenses: "recorded" });
    expect(states(order({ paymentType: "Credit" }), true, history({ loadings: [load(true), load(true)] }))).toMatchObject({ loading: "done", expenses: "waiting" });
    expect(states(order({ paymentType: "Credit" }), true, null as never)).toMatchObject({ loading: "waiting" });
  });
});

describe("where the goods are", () => {
  const at = (o: object) => goodsPlace({ ordered: 100, loaded: 0, loadings: 0, received: 0, settled: false, ...o });
  it("follows the loading records", () => {
    expect(at({})).toBe("process");
    expect(at({ loadings: 1, loaded: 40 })).toBe("part_loaded");
    expect(at({ loadings: 2, loaded: 100 })).toBe("loaded");
    expect(at({ loadings: 2, loaded: 100, received: 1 })).toBe("part_received");
    expect(at({ loadings: 1, loaded: 40, received: 1 })).toBe("part_received");
    expect(at({ loadings: 2, loaded: 100, received: 2 })).toBe("received");
    expect(at({ loadings: 2, loaded: 100, received: 2, settled: true })).toBe("final");
    expect(at({ settled: true })).toBe("process");
  });
});

it("the purchase total is never the final-currency order_total", () => {
  expect(purchaseTotal({ order_total: 135000, form_data: { goodsEntries: [{ totalAmount: "10,597,500" }] } })).toBe(10597500);
});
