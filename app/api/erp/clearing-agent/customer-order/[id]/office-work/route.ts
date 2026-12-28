import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiOk, handleApiError, ApiClientError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { shippingRecordsDenied } from "@/lib/api/tracking-access";
import { canAccessOrder } from "@/lib/services/clearing-customer-order-scope";
import { getCustomerOrderById } from "@/lib/services/clearing-customer-order-service";
import { completeOfficeWork, saveCustomsEntry, sendOfficeWork, sendToCustomsForm, setProgress, setSentTo } from "@/lib/services/clearing-order-flow-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("send"), only: z.string().max(100).nullish() }),
  z.object({ action: z.literal("complete"), key: z.string().min(1).max(100) }),
  z.object({ action: z.literal("progress"), key: z.string().min(1).max(100), done: z.boolean(), note: z.string().trim().max(200).optional() }),
  z.object({ action: z.literal("customs_form"), key: z.string().min(1).max(100), form: z.enum(["import", "export", "down_transit", "up_transit"]) }),
  z.object({ action: z.literal("customs_entry"), key: z.string().min(1).max(100), status: z.enum(["submitted", "under_inspection", "rejected", "cleared"]), /* `numbers` holds the list of customs numbers */ values: z.record(z.string(), z.string().max(12000)) }),
  z.object({ action: z.literal("sent_to"), stage: z.enum(["truck", "goods", "review"]), target: z.record(z.string(), z.unknown()) })
]);

/** Customs work of an order at our own offices: send it to the chosen users, and close it when it is done. */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const denied = shippingRecordsDenied(session);
    if (denied) return denied;
    authorizeApiScope(session, { resource: "shipping_records", action: "update" });
    const { id } = await context.params;
    const order = await getCustomerOrderById(id);
    if (!order) throw new ApiClientError("Customer order not found.", { status: 404, code: "NOT_FOUND" });
    if (!canAccessOrder(session, order)) throw new ApiClientError("Not authorized to edit this order.", { status: 403, code: "FORBIDDEN" });
    const body = schema.parse(await req.json());
    return apiOk(body.action === "send" ? await sendOfficeWork(session, id, body.only)
      : body.action === "complete" ? await completeOfficeWork(session, id, body.key)
      : body.action === "customs_form" ? await sendToCustomsForm(session, id, body.key, body.form)
      : body.action === "customs_entry" ? await saveCustomsEntry(session, id, body.key, body.values, body.status)
      : body.action === "progress" ? await setProgress(session, id, body.key, body.done, body.note)
      : await setSentTo(id, body.stage, body.target));
  } catch (error) {
    return handleApiError(error);
  }
}
