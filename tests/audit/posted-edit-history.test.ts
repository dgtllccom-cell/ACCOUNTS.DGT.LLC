import { describe, expect, it } from "vitest";
import { purchaseEditHistory, salesEditHistory } from "@/lib/audit/posted-edit-history";

describe("posted bill edit history", () => {
  it("lists the sales trail newest first with the change amount", () => {
    const rows = salesEditHistory([
      { at: "2026-12-19T05:31:51.983Z", by: "u1", fromTotal: 94500, toTotal: 95550, delta: 1050 },
      { at: "2026-12-19T05:33:05.000Z", by: "u1", fromTotal: 95550, toTotal: 94500, delta: -1050 },
    ], "AED");
    expect(rows.map((r) => r.delta)).toEqual([-1050, 1050]);
    expect(rows[0]).toMatchObject({ kind: "amount", from: 95550, to: 94500, currency: "AED", by: "u1" });
  });

  it("returns nothing when there is no trail", () => {
    expect(salesEditHistory(null, "AED")).toEqual([]);
    expect(salesEditHistory(undefined, null)).toEqual([]);
    expect(purchaseEditHistory([])).toEqual([]);
  });

  it("reads purchase amount corrections and account corrections from the audit log", () => {
    const rows = purchaseEditHistory([
      { actor_id: "u1", action: "purchase_booking.edit", created_at: "2026-12-19T06:36:00Z",
        before: { order: { order_total: "280648.855" } },
        after: { order: { order_total: "280683.2061", currency_code: "PKR" }, reason: "price fix", adjustment: { delta: 34.3511, currency: "AED", serial: "ROZ-98" } } },
      { actor_id: "u2", action: "purchase_booking.account_correction", created_at: "2026-12-19T07:00:00Z",
        before: {}, after: { amount: 500, currency: "AED", reason: "wrong party", serial: "ROZ-120" } },
      { actor_id: "u1", action: "purchase_booking.edit", created_at: "2026-12-19T08:00:00Z",
        before: { order: { order_total: "100" } }, after: { order: { order_total: "100" }, reason: "notes only" } },
      { actor_id: "u1", action: "something.else", created_at: "2026-12-19T09:00:00Z", before: {}, after: {} },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ kind: "accounts", delta: 500, reason: "wrong party", serial: "ROZ-120", by: "u2" });
    expect(rows[1]).toMatchObject({ kind: "amount", from: 280648.855, to: 280683.2061, delta: 34.3511, currency: "AED", reason: "price fix", serial: "ROZ-98" });
  });
});
