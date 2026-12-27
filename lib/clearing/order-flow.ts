/**
 * What the customer order form keeps besides the order's own columns: one jsonb column (`order_flow`), read back as ordinary order
 * fields. A column of the order always wins over a flow key of the same name.
 */
import { parseJsonObject } from "@/lib/services/clearing-customer-order-workflow-rules";
import { orderBills, keepWrittenBills, type OrderExpenseBill } from "@/lib/clearing/order-expense-bills";

type Rec = Record<string, any>;
export const FLOW_KEYS = [
  "operation_type", "movement_scenario", "ship_route", "ship_modes", "routing_mode", "intermediate_stages", "loading_date", "receiving_date",
  "loading_gate_id", "loading_gate_name", "receiving_gate_id", "receiving_gate_name", "loading_customs_office_id", "receiving_customs_office_id",
  "loading_customs_agent_account_code", "receiving_customs_agent_account_code", "final_destination_city_code", "cargo_insurance",
  "service_type", "cargo_type", "incoterms", "bill_choices", "carriers", "other_bills", "customs_forms"
] as const;
/** Written only by their own actions (send work, complete work, bills), never by saving the form. */
const SERVER_KEYS = ["sent_to", "office_tasks", "office_notes", "expense_bills", "progress", "customs_entries"] as const;

export const flowOf = (row: Rec | null | undefined): Rec => parseJsonObject(row?.order_flow);

/** A list of an old order can hold empty places or be kept as text; one such order must not stop the whole register. */
function objectsOf(value: unknown): Rec[] {
  let list = value;
  if (typeof list === "string") { try { list = JSON.parse(list); } catch { list = []; } }
  return Array.isArray(list) ? list.filter((x) => x && typeof x === "object") : [];
}

/** The order as the form reads it. */
export function withFlow<T extends Rec>(row: T): T {
  if (!row) return row;
  const { order_flow: _stored, ...order } = row;
  const flow = flowOf(row), extra: Rec = {};
  for (const key of [...FLOW_KEYS, ...SERVER_KEYS]) if (flow[key] !== undefined && order[key] == null) extra[key] = flow[key];
  const out: Rec = { ...extra, ...order, ...extra };
  for (const key of ["goods_items", "intermediate_stages"]) if (out[key] != null) out[key] = objectsOf(out[key]);
  return out as unknown as T;
}

/** The flow fields a save carries, or null when the request comes from a screen that does not know them. */
export function flowFromBody(body: Rec): Rec | null {
  if (body?.movement_scenario === undefined || body?.bill_choices === undefined) return null;
  return Object.fromEntries(FLOW_KEYS.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));
}

/** The order's bills after a save, worked out here from the order itself: what the browser sends as a bill is never trusted. */
export function billsAfterSave(order: Rec, saved: OrderExpenseBill[] | undefined): OrderExpenseBill[] {
  return keepWrittenBills(saved, orderBills({ ...order, expense_bills: saved ?? [] }));
}
