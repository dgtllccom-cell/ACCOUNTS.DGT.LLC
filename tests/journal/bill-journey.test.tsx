import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BillPaymentTable } from "@/features/journal/components/bill-payment-table";
import { FinalPaymentReconciliation } from "@/features/journal/components/final-payment-reconciliation";
import { LocalPaymentRegister } from "@/features/journal/components/local-payment-register";
import { localLoaded, purchaseJourney, salesJourney } from "@/lib/journal/bill-journey";
import { paymentHrefOf } from "@/features/purchases/components/lane-add-expense-bill-modal";
import { destinationRoute } from "@/lib/purchases/lane-rules";

beforeEach(() => { vi.stubGlobal("React", React); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const booking = { id: "p1", purchase_order_no: "AE-001-0007", order_total: 1000, remaining_due: 1000, created_at: "2026-12-01T00:00:00Z", currency_code: "USD",
  form_data: { form: { loadingCountry: "Iran", loadingPort: "Bandar Abbas", loadingDate: "2026-12-20", receivedCountry: "United Arab Emirates", receivedPort: "Jebel Ali", receivedDate: "2027-01-10", currencyType: "USD" }, goodsEntries: [{ goodsName: "Pistachio", qtyNo: 100, totalAmount: 1000 }] } };
const rec = (id: string, more = {}) => ({ id, purchase_order_id: "p1", loading_status: "loaded", loaded_at: "2026-12-22T08:00:00Z", created_at: "2026-12-22T08:00:00Z", loaded_quantity: 50, report_payload: { loadingCountry: "Iran", loadingPort: "Chabahar" }, expected_arrival_date: "2027-01-12", ...more });

describe("where the goods of a booking are", () => {
  it("shows the booking's own plan, marked as a plan, until something is loaded", () => {
    // the loading list adds a made-up line for a booking without a loading: it is not a loading
    const j = purchaseJourney(booking, [rec("synthetic-p1", { loaded_at: "2026-12-01" })]);
    expect(j).toMatchObject({ state: "not_loaded", loadings: 0, loading: { country: "Iran", port: "Bandar Abbas", date: "2026-12-20", planned: true }, receiving: { port: "Jebel Ali", date: "2027-01-10", expected: true } });
  });
  it("reads the real loading and calls the arrival expected until the goods are received", () => {
    expect(purchaseJourney(booking, [rec("l1"), rec("x", { purchase_order_id: "other" })])).toMatchObject({ state: "on_the_way", loading: { port: "Chabahar", date: "2026-12-22", planned: false }, receiving: { date: "2027-01-12", expected: true } });
    expect(purchaseJourney(booking, [rec("l1", { loading_status: "received", received_at: "2027-01-02T10:00:00Z" })])).toMatchObject({ state: "arrived", receiving: { date: "2027-01-02", expected: false } });
    expect(purchaseJourney(booking, [rec("l1", { loading_status: "received", received_at: "2027-01-02" }), rec("l2", { loaded_at: "2026-12-28" })])).toMatchObject({ state: "on_the_way", loadings: 2, arrived: 1, loading: { date: "2026-12-28" } });
    expect(purchaseJourney(booking, [rec("l1"), rec("l2", { loaded_at: "2026-12-28" })], "l1").loading.date).toBe("2026-12-22");
  });
  it("never presents the bill's own date as a loading date, and leaves unsaved values empty", () => {
    const j = purchaseJourney({ id: "p2", created_at: "2026-12-01", purchase_date: "2026-12-01", form_data: {} });
    expect(j.loading).toEqual({ country: "", port: "", date: "", planned: true });
    expect(purchaseJourney(booking, [rec("l1", { loaded_at: null })]).loading.date).toBe("");
  });
  it("falls back to the bill's own counters when the loading records cannot be read", () => {
    expect(purchaseJourney({ ...booking, loading_quantities: [50, 50], received_loading_count: 2 }).state).toBe("arrived");
    expect(purchaseJourney({ ...booking, loading_quantities: [50], received_loading_count: 0 })).toMatchObject({ state: "on_the_way", loading: { planned: true } });
  });
  it("does the same for a Sales Booking", () => {
    const load = { id: "a", entry_no: 1, sales_order_id: "p1", loading_date: "2026-12-25", received_date: null, details: { loadingCountry: "UAE", loadingPort: "Jebel Ali", receivedCountry: "Kenya", receivedPort: "Mombasa" }, goods: [] } as any;
    expect(salesJourney(booking, [], "2027-01-01").state).toBe("not_loaded");
    expect(salesJourney(booking, [load], "2027-01-01")).toMatchObject({ state: "on_the_way", loading: { port: "Jebel Ali", date: "2026-12-25" }, receiving: { country: "Kenya", date: "2027-01-10", expected: true } });
    expect(salesJourney(booking, [{ ...load, received_date: "2026-12-30" }], "2027-01-01")).toMatchObject({ state: "arrived", receiving: { date: "2026-12-30", expected: false } });
    expect(salesJourney(booking, [{ ...load, received_date: "2027-02-01" }], "2027-01-01")).toMatchObject({ state: "on_the_way", receiving: { date: "2027-02-01", expected: true } });
  });
});

describe("the payment lists", () => {
  it("the booking list has a Loading and a Receiving cell with country, port and date", () => {
    render(<BillPaymentTable rows={[booking]} loadingRecords={[rec("l1")]} lang="en" onPay={() => {}} onView={() => {}} />);
    expect(screen.getByTestId("journey-loading").textContent).toMatch(/On the way.*Iran.*Chabahar.*22\/12\/2026/);
    expect(screen.getByTestId("journey-receiving").textContent).toMatch(/Jebel Ali.*Expected 12\/01\/2027/);
  });
  it("the final list has the same two cells", () => {
    render(<FinalPaymentReconciliation rows={[booking]} dueBills={[]} loadingRecords={[rec("l1")]} ready sourceFilter="purchase_booking" sourceLocked onSourceChange={() => {}} lang="en" onOpenFullBill={() => {}} onPrintStatement={() => {}} />);
    expect(screen.getByTestId("journey-loading").textContent).toContain("Chabahar");
    expect(screen.getByTestId("journey-receiving").textContent).toContain("Jebel Ali");
  });
  it("a local purchase says loaded yes, partly or not yet, with its loading date and place", () => {
    const lp = (entries: any[]) => ({ id: "x", order_type: "local_purchase", numbers: 100, order_total: 100, remaining_due: 100, loading_details: { entries } });
    expect(localLoaded(lp([]), "purchase").state).toBe("no");
    expect(localLoaded(lp([{ loadedQuantity: 40 }]), "purchase")).toMatchObject({ state: "part", loaded: 40, booked: 100 });
    const full = lp([{ loadedQuantity: 100, loadingDate: "2026-12-29", fromWarehouse: "Ras Al Khor" }]);
    const props = { side: "purchase" as const, lang: "en", level: "super" as const, mode: "credit", branchOf: () => ({}), onOpen: () => {}, onPay: () => null, actions: () => null };
    const { rerender } = render(<LocalPaymentRegister rows={[full]} {...props} />);
    expect(screen.getByTestId("local-loading").textContent).toMatch(/Loaded: yes.*Ras Al Khor.*29\/12\/2026/);
    rerender(<LocalPaymentRegister rows={[lp([])]} {...props} />);
    expect(screen.getByTestId("local-loading").textContent).toBe("Loaded: not yet——");
  });
});

describe("every link into the payment pages names its bill kind", () => {
  it("lane and expense links", () => {
    expect(paymentHrefOf({ source_type: "purchase_booking" } as any)).toContain("source=booking");
    expect(destinationRoute("remaining_payment", "local_purchase", "LP-1")).toContain("source=local");
    expect(destinationRoute("remaining_payment", "local_sales", "SO-1", "l", "o")).toContain("source=local");
    expect(destinationRoute("remaining_payment", "sales_booking", "SO-1", "l", "o")).toContain("source=booking");
  });
  it("no page or module writes a bare payment link", () => {
    const files: string[] = [];
    const walk = (dir: string) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = `${dir}/${e.name}`; if (e.isDirectory()) walk(p); else if (/\.tsx?$/.test(e.name)) files.push(p); } };
    ["app", "features", "components"].forEach(walk);
    // the page's own tabs and the two Final links go through withPaymentSource; a sales receipt correction does not know its kind;
    // the two index pages keep the page's switch, the old names pass their query on
    const allowed = /payment-module-approved-header|withPaymentSource|order-payment\/page\.tsx|charges\/page\.tsx|advance-nil\/page\.tsx|cash-entry-form/;
    const bare = files.flatMap((f) => fs.readFileSync(f, "utf8").split("\n").map((l) => `${f}: ${l}`))
      .filter((l) => /["'`]\/dashboard\/journal\/(sales|purchase)-order-payment\/\w[\w-]*["'`?]/.test(l) && !l.includes("source=") && !allowed.test(l) && !/crm-payables-receivables-view/.test(l));
    expect(bare).toEqual([]);
  });
});
