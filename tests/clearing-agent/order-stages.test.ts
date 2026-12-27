import { describe, expect, it } from "vitest";
import { billSteps, bookOf, invoiceOf, orderBills } from "@/lib/clearing/order-expense-bills";
import { currentStage, orderEvents, orderStages, phaseOf } from "@/lib/clearing/order-stages";
import { customerBillOf } from "@/lib/services/clearing-order-register";

const order = (over: any = {}) => ({
  id: "o1", order_no: "CL-1", created_at: "2026-12-27T05:00:00Z", status: "completed", current_stage: "completed", customer_name: "Test", transport_mode: "by_sea",
  loading_country_name: "United Arab Emirates", loading_place: "Dubai", exit_border_port_name: "Jebel Ali", receiving_country_name: "Pakistan", receiving_place: "Karachi", entry_border_port_name: "Karachi Port",
  loading_customs_required: true, loading_customs_handled_by: "our_branch", loading_customs_branch_id: "b1", loading_customs_branch_name: "Dubai", loading_customs_user_id: "u1", loading_customs_user_name: "Ali",
  receiving_customs_required: true, receiving_customs_handled_by: "external_agent", receiving_customs_agent_account_id: "a1", receiving_customs_agent_account_name: "Agent",
  truck_assignment_mode: "permanent", truck_number: "T-1", carriers: { "from-port": { mode: "hired", truckNumber: "H-2" } }, intermediate_stages: [], goods_items: [], ...over
});

describe("where an order is", () => {
  it("lists every step in the order the goods travel, delivery last", () => {
    const s = orderStages(order());
    expect(s.map((x) => x.key)).toEqual(["order", "truck", "goods", "move-to-port", "customs-loading", "move-leg-0", "customs-receiving", "move-from-port"]);
    expect(s.at(-1)!.last).toBe(true);
    expect(currentStage(s)!.key).toBe("move-to-port");
  });
  it("moves on by marks and by the office's completed work", () => {
    const o = order({ progress: { "move-to-port": { at: "2026-12-27T06:00:00Z", by: "Ali" } }, office_tasks: { loading: { status: "completed", completedAt: "2026-12-27T07:00:00Z", userName: "Ali" } } });
    expect(currentStage(orderStages(o))!.key).toBe("move-leg-0"); expect(phaseOf(orderStages(o))).toBe("way");
    expect(orderEvents(o).filter((e) => e.what === "stage")).toHaveLength(2);
  });
});
describe("bill pages", () => {
  it("separates hired trucks from our own and keeps the customer's bill apart", () => {
    const bills = orderBills(order());
    expect(bills.filter((b) => bookOf(b) === "truck")).toHaveLength(1); expect(bills.filter((b) => bookOf(b) === "freight")).toHaveLength(1);
    expect(bills.some((b) => b.type === "invoice")).toBe(false); expect(invoiceOf(order())!.type).toBe("invoice");
  });
  it("shows what is still open on a bill", () => {
    const b: any = { status: "draft", amount: "" };
    expect(billSteps(b).map((s) => s.done)).toEqual([false, false, false, false]);
    expect(billSteps({ ...b, amount: "5", debit: { id: "1" }, credit: { id: "2" }, status: "with_admin" }).map((s) => s.done)).toEqual([true, true, true, false]);
    expect(billSteps(customerBillOf({ id: "x", bill_no: "CB-1", grand_total: 10, status: "posted", customer_account_id: "a" }) as any).every((s) => s.done)).toBe(true);
  });
});
