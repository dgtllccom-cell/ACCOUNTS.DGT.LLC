import { NextRequest } from "next/server";
import { z } from "zod";
import { requireErpSession } from "@/lib/auth/session";
import { apiOk, ApiClientError, handleApiError } from "@/lib/api/response";
import { authorizeApiScope, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { withReadPg } from "@/lib/db/local-postgres";
import { documentScope } from "@/lib/sales/loading-sql";
import { PS_JOURNAL_HANDOFF, TRANSFER_TYPES, destinationRoute, isModuleDestination, psJournalRoute } from "@/lib/purchases/lane-rules";
import { sendSalesLoadingToJournal, transferSalesLoading } from "@/lib/services/purchase-lane-service";

/**
 * Transfer ONE saved Sales Booking loading onward (owner 06-Dec-2026): the same destinations as the P/S Transit Lane
 * (Remaining Payment, Sales Expenses, JC, PC, own / other branch, agents, user, self-managed). Only this loading's
 * quantity moves — "10 containers, 2 loaded → transfer 2 → Remaining pays and invoices 2". The transfer itself never
 * posts to the ledger; payment and invoice happen in the destination module. Sales scope (not Purchase rights) decides access.
 * "ps_general_transfer_journal" sends it to the P/S General Transfer Journal without a destination; a module routing with
 * nothing recorded in the module yet may be changed (owner 09-Dec-2026).
 */
export const dynamic = "force-dynamic";
const uuid = z.string().uuid();
const bodySchema = z.object({
  transfer: z.object({
    type: z.enum([...TRANSFER_TYPES, PS_JOURNAL_HANDOFF] as unknown as [string, ...string[]]),
    countryId: uuid.nullish(), countryBranchId: uuid.nullish(), cityBranchId: uuid.nullish(),
    agentId: uuid.nullish(), agentName: z.string().trim().max(200).nullish(), userId: uuid.nullish(),
    expectedLocation: z.string().trim().max(240).nullish(), responsibility: z.string().trim().max(40).nullish(), note: z.string().trim().max(1000).nullish(),
  }),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "sales", action: "update" });
    const id = uuid.parse((await params).id);
    const { transfer } = bodySchema.parse(await req.json());
    const scope = sessionSqlScope(session);
    const record = await withReadPg(async (sql) => {
      const [row] = await sql`
        select l.id, l.sales_order_id, o.sales_order_no from public.sales_loading_records l join public.sales_orders o on o.id = l.sales_order_id
        where l.id = ${id}::uuid and o.deleted_at is null and o.ledger_posting_status in ('posted', 'transferred')
          and (${sqlScopeCondition(sql, scope, "o")}) and (${documentScope(sql, "booking")})`;
      return row as { id: string; sales_order_id: string; sales_order_no: string } | undefined;
    });
    if (!record) throw new ApiClientError("This loading is not available.", { status: 404, code: "LOADING_NOT_FOUND" });
    // Send to the P/S General Transfer Journal: no destination yet — the onward transfer is made from the journal.
    if (transfer.type === PS_JOURNAL_HANDOFF) {
      const result = await sendSalesLoadingToJournal(session, id, transfer.note ?? null);
      return apiOk({ result, destinationRoute: psJournalRoute("sales_booking") });
    }
    const result = await transferSalesLoading(session, id, transfer as never);
    const route = isModuleDestination(transfer.type) ? destinationRoute(transfer.type, "sales_booking", record.sales_order_no, id, record.sales_order_id) : null;
    return apiOk({ result, destinationRoute: route });
  } catch (error) { return handleApiError(error); }
}
