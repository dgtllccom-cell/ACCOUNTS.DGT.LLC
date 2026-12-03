import { describe, expect, it } from "vitest";
import { buildPaymentStatement, nextPaymentKind, type StatementPaymentInput } from "@/lib/purchases/local-purchase-payment-statement";

const pay = (id: string, amount: number, date: string, extra: Partial<StatementPaymentInput> = {}): StatementPaymentInput => ({
  id, kind: "remaining", status: "posted", entryDate: date, createdAt: `${date}T10:00:00Z`, amount, currency: "AED", verified: true, ...extra,
});

describe("buildPaymentStatement", () => {
  it("opens with the bill as a credit row and runs the balance down by each verified payment", () => {
    const s = buildPaymentStatement({
      billNo: "LP-JRN-1", billDate: "2026-12-01", total: 50000, currency: "AED",
      payments: [pay("b", 10000, "2026-12-03"), pay("a", 10000, "2026-12-02")],
    });
    expect(s.rows.map((r) => [r.kind, r.debit, r.credit, r.balance])).toEqual([
      ["bill", 0, 50000, 50000],
      ["payment", 10000, 0, 40000],
      ["payment", 10000, 0, 30000],
    ]);
    expect(s.rows[1].key).toBe("a"); // oldest first
    expect(s).toMatchObject({ total: 50000, paid: 20000, balance: 30000, settled: false, progress: 40 });
  });

  it("is settled only when the balance reaches zero", () => {
    const s = buildPaymentStatement({ billNo: "X", billDate: null, total: 1250, currency: "AED", payments: [pay("a", 1000, "2026-12-02"), pay("b", 250, "2026-12-03")] });
    expect(s.settled).toBe(true);
    expect(s.balance).toBe(0);
    expect(s.progress).toBe(100);
  });

  it("lists unverified and other-currency payments without reducing the balance", () => {
    const s = buildPaymentStatement({
      billNo: "X", billDate: null, total: 1000, currency: "AED",
      payments: [pay("a", 400, "2026-12-02", { verified: false, status: "pending" }), pay("b", 300, "2026-12-02", { currency: "USD" }), pay("c", 100, "2026-12-04")],
    });
    expect(s.paid).toBe(100);
    expect(s.balance).toBe(900);
    expect(s.uncountedCount).toBe(2);
    expect(s.rows.filter((r) => r.kind === "payment" && !r.counted).map((r) => r.key).sort()).toEqual(["a", "b"]);
  });

  it("a bill with no payments is open with zero progress", () => {
    const s = buildPaymentStatement({ billNo: "X", billDate: null, total: 12000, currency: "AED", payments: [] });
    expect(s).toMatchObject({ paid: 0, balance: 12000, settled: false, progress: 0 });
  });
});

describe("nextPaymentKind", () => {
  it("credit bills are paid as credit", () => {
    expect(nextPaymentKind({ payment_mode: "Credit (Due: 2027-01-01)" }, 0)).toBe("credit");
  });
  it("advance bills pay the advance first, then the remaining", () => {
    const bill = { payment_mode: "Advance (30% Paid: 2026-12-02)", final_cost: 2500, advance_percentage: 30 };
    expect(nextPaymentKind(bill, 0)).toBe("advance");
    expect(nextPaymentKind(bill, 750)).toBe("remaining");
  });
  it("cash, bank, final and invoice bills are paid as remaining", () => {
    for (const mode of ["Cash", "Bank Transfer (x)", "Final Payment (Bank Transfer on 2026-12-02)", "Invoice", ""]) {
      expect(nextPaymentKind({ payment_mode: mode }, 0)).toBe("remaining");
    }
  });
});
