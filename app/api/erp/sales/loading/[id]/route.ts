import { NextRequest } from "next/server";
import { z } from "zod";
import { requireErpSession } from "@/lib/auth/session";
import { sanitizeLoadingPartyPayload } from "@/lib/purchases/loading-party-links-server";
import { apiOk, ApiClientError, handleApiError } from "@/lib/api/response";
import { authorizeApiScope, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { documentScope, paymentEligibility } from "@/lib/sales/loading-sql";
import { canManageSalesLoading } from "@/lib/sales/loading-permissions";
import { LoadingValidationError, loadContainerSchema, planSalesLoading, toLoadingOrder, type LoadingRecord } from "@/lib/sales/loading-workflow";

/**
 * One saved Sales Booking loading (brief §7): PATCH = edit (keeps the loading number and date, records who updated it;
 * the old quantity counts as free again, so the limit is remaining + old quantity), DELETE = remove (the quantity returns to
 * Remaining to Load). Both: Super / Country / Branch Admin only, inside the normal sales scope; both are audited.
 * Loading never posts to the ledger and never takes money.
 */
export const dynamic = "force-dynamic";
const idSchema = z.string().uuid();
const editSchema = z.object({ container: loadContainerSchema });
const notFound = () => new ApiClientError("This loading is not available.", { status: 404, code: "LOADING_NOT_FOUND" });
const forbidden = () => new ApiClientError("Only Super Admin, Country Admin or Branch Admin may edit or delete a loading.", { status: 403, code: "LOADING_EDIT_FORBIDDEN" });
const noDb = () => new ApiClientError("Sales Loading storage is not configured.", { status: 503, code: "STORAGE_UNAVAILABLE" });
const qty = (goods: { quantity: number }[]) => goods.reduce((t, g) => t + (Number(g.quantity) || 0), 0);

async function lockRecord(tx: any, id: string, scope: ReturnType<typeof sessionSqlScope>) {
  // Lock the booking first (the same order lock POST takes), then the record — no two writers can race on its balance.
  const [row] = await tx`
    select l.id, l.entry_no, l.sales_order_id, l.container_number, l.container_type, l.loading_date::text as loading_date,
      l.received_date::text as received_date, l.details, l.goods, o.form_data, o.sales_order_no, o.city_branch_id
    from public.sales_loading_records l join public.sales_orders o on o.id = l.sales_order_id
    where l.id = ${id}::uuid and o.deleted_at is null and o.ledger_posting_status in ('posted', 'transferred')
      and (${sqlScopeCondition(tx, scope, "o")}) and (${documentScope(tx, "booking")}) and ${paymentEligibility(tx)}
    for update of o, l`;
  return row as (LoadingRecord & { form_data: unknown; sales_order_no: string; city_branch_id: string | null }) | undefined;
}


/** A loading already transferred onward (P/S Transit Lane) cannot be edited or deleted: its quantity is in the next module.
 *  That includes a loading sent to the P/S General Transfer Journal without a destination yet (its journal row holds the quantity). */
async function assertNotTransferred(tx: any, id: string) {
  const [lane] = await tx`select transfer_destination from public.purchase_lane_loads where source_type in ('sales_booking', 'local_sales') and source_id = ${id}::uuid and deleted_at is null limit 1`;
  if (lane) throw new ApiClientError("This loading was already transferred, so it cannot be edited or deleted.", { status: 409, code: "LOADING_TRANSFERRED" });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "sales", action: "update" });
    if (!canManageSalesLoading(session)) throw forbidden();
    const id = idSchema.parse((await params).id);
    const { container } = editSchema.parse(await req.json());
    const scope = sessionSqlScope(session);
    const result = await withLocalPg((sql) => sql.begin(async (tx) => {
      const before = await lockRecord(tx, id, scope);
      if (!before) throw notFound();
      await assertNotTransferred(tx, id);
      // Everything else on the bill; this loading's old quantity is free again (limit = remaining + old quantity).
      const others = await tx<Pick<LoadingRecord, "goods" | "container_number">[]>`
        select goods, container_number from public.sales_loading_records where sales_order_id = ${before.sales_order_id}::uuid and id <> ${id}::uuid`;
      const [planned] = planSalesLoading(toLoadingOrder(before as never, false).goods, others, [container], "booking");
      if (planned.containerType !== "Truck") {
        const [clash] = await tx`select 1 from public.sales_loading_records
          where container_number = ${planned.containerNumber} and id <> ${id}::uuid and container_type <> 'Truck' limit 1`;
        if (clash) throw new LoadingValidationError("DUPLICATE_CONTAINER", "This container is already used in another loading");
      }
      if (planned.partyLinks) Object.assign(planned, await sanitizeLoadingPartyPayload(tx, null, { partyLinks: planned.partyLinks, parties: planned.parties }));
      const { items, containerNumber, containerType, loadingDate, receivedDate, parties, ...details } = planned;
      const stamp = { updatedBy: session.userId, updatedByName: session.fullName || session.email || "", updatedAt: new Date().toISOString() };
      const [after] = await tx`
        update public.sales_loading_records
        set container_number = ${containerNumber}, container_type = ${containerType}, loading_date = ${loadingDate}::date,
          received_date = ${receivedDate}::date, details = ${tx.json({ ...(before.details ?? {}), ...details, ...(parties ?? {}), ...stamp } as never)},
          goods = ${tx.json(items as never)}, updated_at = now()
        where id = ${id}::uuid
        returning id, entry_no, container_number, loading_date::text as loading_date`;
      await tx`insert into public.audit_logs (actor_id, action, entity_table, entity_id, before, after)
        values (${session.userId}::uuid, 'sales_loading.edit', 'sales_loading_records', ${id}::uuid,
          ${tx.json({ containerNumber: before.container_number, quantity: qty(before.goods), goods: before.goods, details: before.details, cityBranchId: before.city_branch_id } as never)},
          ${tx.json({ containerNumber, quantity: qty(items), goods: items, details, cityBranchId: before.city_branch_id } as never)})`;
      return after;
    }));
    if (!result) throw noDb();
    return apiOk({ record: result });
  } catch (error) {
    if (error instanceof LoadingValidationError) return handleApiError(new ApiClientError(error.message, { status: 409, code: error.reason }));
    if ((error as { code?: string })?.code === "23505") return handleApiError(new ApiClientError("This container already belongs to the booking", { status: 409, code: "DUPLICATE_CONTAINER" }));
    return handleApiError(error);
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "sales", action: "update" });
    if (!canManageSalesLoading(session)) throw forbidden();
    const id = idSchema.parse((await params).id);
    const scope = sessionSqlScope(session);
    const result = await withLocalPg((sql) => sql.begin(async (tx) => {
      const before = await lockRecord(tx, id, scope);
      if (!before) throw notFound();
      await assertNotTransferred(tx, id);
      await tx`delete from public.sales_loading_records where id = ${id}::uuid`;
      await tx`insert into public.audit_logs (actor_id, action, entity_table, entity_id, before, after)
        values (${session.userId}::uuid, 'sales_loading.delete', 'sales_loading_records', ${id}::uuid,
          ${tx.json({ entryNo: before.entry_no, salesOrderId: before.sales_order_id, salesBookingNo: before.sales_order_no, containerNumber: before.container_number,
            quantity: qty(before.goods), goods: before.goods, details: before.details, loadingDate: before.loading_date, cityBranchId: before.city_branch_id } as never)},
          ${tx.json({ deletedByName: session.fullName || session.email || "" } as never)})`;
      return { id, salesOrderId: before.sales_order_id };
    }));
    if (!result) throw noDb();
    return apiOk({ deleted: result });
  } catch (error) { return handleApiError(error); }
}
