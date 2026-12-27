import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError, ApiClientError } from "@/lib/api/response";
import { auditApiAction } from "@/lib/api/audit";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { shippingRecordsDenied } from "@/lib/api/tracking-access";
import { mayPostOrderBills } from "@/lib/clearing/bill-roles";
import { flowOf } from "@/lib/clearing/order-flow";
import { canAccessCityBranch } from "@/lib/permissions/middleware";
import { canAccessOrder } from "@/lib/services/clearing-customer-order-scope";
import { getCustomerOrderById } from "@/lib/services/clearing-customer-order-service";
import { postOrderBill, returnOrderBill, saveOrderBill } from "@/lib/services/clearing-order-flow-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const text = z.union([z.string(), z.number()]).nullish().transform((v) => (v == null ? "" : String(v)));
const schema = z.object({
  action: z.enum(["save", "transfer", "return", "post"]),
  key: z.string().trim().min(1).max(300),
  reason: z.string().max(1000).optional(),
  bill: z.object({
    date: z.string().max(20).nullish(), remarks: z.string().max(1000).nullish(), branchId: z.string().uuid().nullish(),
    debit: z.object({ id: z.string(), code: z.string().nullish(), name: z.string().nullish() }).nullish(),
    credit: z.object({ id: z.string(), code: z.string().nullish(), name: z.string().nullish() }).nullish(),
    lines: z.array(z.object({ id: text, details: text, qty: text, unitPrice: text, amount: text, currency: z.string().trim().min(2).max(10), operation: z.enum(["*", "/"]).catch("*"), exchangeRate: text, taxPct: text, taxCode: text })).max(200).default([])
  }).optional()
});

/** One expense bill of a customer order: written and transferred by the branch, returned or posted by the admin. */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const denied = shippingRecordsDenied(session);
    if (denied) return denied;
    authorizeApiScope(session, { resource: "shipping_records", action: "update" });
    const { id } = await context.params;
    const order = await getCustomerOrderById(id);
    if (!order) throw new ApiClientError("Customer order not found.", { status: 404, code: "NOT_FOUND" });
    const body = schema.parse(await req.json());
    // the admin of the branch a bill is booked in posts it, also when the order itself belongs to another branch
    const bill = ((flowOf(order).expense_bills ?? (order as any).expense_bills ?? []) as Array<{ key: string; branchId?: string }>).find((b) => b.key === body.key);
    const ofHisBranch = (body.action === "post" || body.action === "return") && mayPostOrderBills(session) && Boolean(bill?.branchId && canAccessCityBranch(session, bill.branchId));
    if (!ofHisBranch && !canAccessOrder(session, order)) throw new ApiClientError("Not authorized to edit this order.", { status: 403, code: "FORBIDDEN" });
    const input = () => ({ ...body.bill, date: body.bill?.date ?? undefined, remarks: body.bill?.remarks ?? undefined, debit: body.bill?.debit ? { id: body.bill.debit.id, code: "", name: "" } : null, credit: body.bill?.credit ? { id: body.bill.credit.id, code: "", name: "" } : null, lines: (body.bill?.lines ?? []) as any });
    const expense_bills = body.action === "post" ? await postOrderBill(session, req, id, body.key)
      : body.action === "return" ? await returnOrderBill(session, id, body.key, body.reason ?? "")
      : await saveOrderBill(session, id, body.key, input(), body.action === "transfer");
    if (body.action !== "save") await auditApiAction(req, { action: `clearing.order_bill.${body.action}`, entityTable: "clearing_customer_orders", entityId: id, after: { key: body.key, bill: expense_bills.find((b) => b.key === body.key) } }).catch(() => null);
    return apiOk({ expense_bills });
  } catch (error) {
    return handleApiError(error);
  }
}
