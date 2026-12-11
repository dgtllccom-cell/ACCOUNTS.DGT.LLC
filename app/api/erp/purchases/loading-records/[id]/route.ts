import { NextRequest } from "next/server";
import { z } from "zod";
import { ApiClientError, apiError, apiOk, handleApiError } from "@/lib/api/response";
import { parseDestination, validateDestination } from "@/lib/loading/entry-model";
import { authorizeLogistics } from "@/lib/api/scope-middleware";
import { writeAuditLog } from "@/lib/api/supabase";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { parseJsonish } from "@/lib/stock-journal/model";
import { resolvePurchaseLoadingSummary, validatePurchaseLoadingEntries } from "@/lib/services/purchase-calculation-service";

const updateSchema = z.object({
  containerNumber: z.string().trim().min(1).max(160).optional(),
  containerType: z.string().trim().max(120).nullable().optional(),
  loadingStatus: z.enum(["draft", "pending", "loaded", "received", "cancelled"]).optional(),
  loadedAt: z.string().datetime().nullable().optional(),
  loadingLocation: z.string().trim().max(240).nullable().optional(),
  receivingLocation: z.string().trim().max(240).nullable().optional(),
  shipmentStatus: z.string().trim().max(120).nullable().optional(),
  carrierName: z.string().trim().max(180).nullable().optional(),
  remarks: z.string().trim().max(1000).nullable().optional(),
  loadedContainers: z.coerce.number().min(1).optional(),
  loadedQuantity: z.coerce.number().min(0).optional(),
  reportPayload: z.record(z.string(), z.unknown()).optional(),
  // operational cargo fields (no financial fields are editable on a loading record)
  blNumber: z.string().trim().max(120).nullable().optional(),
  grossWeight: z.coerce.number().min(0).nullable().optional(),
  tareWeight: z.coerce.number().min(0).nullable().optional(),
  netWeight: z.coerce.number().min(0).nullable().optional(),
  sealNumber: z.string().trim().max(120).nullable().optional(),
  vesselName: z.string().trim().max(160).nullable().optional(),
  voyageNo: z.string().trim().max(80).nullable().optional(),
  awbNumber: z.string().trim().max(80).nullable().optional(),
  flightDetails: z.string().trim().max(200).nullable().optional(),
  railReference: z.string().trim().max(120).nullable().optional(),
  originText: z.string().trim().max(240).nullable().optional(),
  destinationText: z.string().trim().max(240).nullable().optional(),
  lotName: z.string().trim().max(120).nullable().optional()
});

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const body = updateSchema.parse(await request.json());
    const id = (await params).id;

    const existing = await withLocalPg(async (sql) => {
      const rows = await sql`
        select * from purchase_loading_records
        where id = ${id}::uuid and deleted_at is null
        limit 1
      `;
      return rows[0] || null;
    });

    if (!existing) {
      return apiError("NOT_FOUND", "Purchase loading record not found", 404);
    }

    authorizeLogistics(session, {
      action: "update",
      countryId: existing.country_id,
      countryBranchId: existing.country_branch_id,
      cityBranchId: existing.city_branch_id
    });

    const payload: Record<string, any> = {};
    if (body.containerNumber !== undefined) payload.container_number = body.containerNumber;
    if (body.containerType !== undefined) payload.container_type = body.containerType;
    if (body.loadingStatus !== undefined) payload.loading_status = body.loadingStatus;
    if (body.loadedAt !== undefined) payload.loaded_at = body.loadedAt;
    if (body.loadingLocation !== undefined) payload.loading_location = body.loadingLocation;
    if (body.receivingLocation !== undefined) payload.receiving_location = body.receivingLocation;
    if (body.shipmentStatus !== undefined) payload.shipment_status = body.shipmentStatus;
    if (body.carrierName !== undefined) payload.carrier_name = body.carrierName;
    if (body.remarks !== undefined) payload.remarks = body.remarks;
    if (body.reportPayload !== undefined) {
      // Edit Entry echoes back the destination the New Loading panel stored. A structured destination is re-validated with the shared
      // model and only its sanitised copy is stored (never trust the client). An explicit clear (null) drops the key; a present-but-
      // unparseable value is refused rather than stored verbatim, so junk can never reach the Journal reader.
      let reportPayload: Record<string, any> = body.reportPayload;
      if ("destination" in reportPayload) {
        const raw = reportPayload.destination;
        const dest = parseDestination(raw);
        if (dest) {
          const check = validateDestination(dest, { truckNo: String(existing.vehicle_no || reportPayload.truckNo || "") });
          if (!check.ok) {
            throw new ApiClientError(`Invalid loading destination details (${Object.keys(check.errors).join(", ")}).`, {
              status: 400, code: "INVALID_DESTINATION", details: { errors: check.errors }
            });
          }
          reportPayload = { ...reportPayload, destination: dest };
        } else if (raw === null || raw === undefined) {
          const { destination: _drop, ...rest } = reportPayload;
          reportPayload = rest;
        } else {
          throw new ApiClientError("Invalid loading destination details (unrecognised).", { status: 400, code: "INVALID_DESTINATION" });
        }
      }
      payload.report_payload = reportPayload;
    }
    const opCols: Array<[keyof typeof body, string]> = [
      ["blNumber", "bl_number"], ["grossWeight", "gross_weight"], ["tareWeight", "tare_weight"], ["netWeight", "net_weight"], ["sealNumber", "seal_number"],
      ["vesselName", "vessel_name"], ["voyageNo", "voyage_no"], ["awbNumber", "awb_number"], ["flightDetails", "flight_details"],
      ["railReference", "rail_reference"], ["originText", "origin_text"], ["destinationText", "destination_text"], ["lotName", "lot_name"]
    ];
    for (const [k, col] of opCols) if (body[k] !== undefined) payload[col] = body[k];
    if (Object.keys(payload).length === 0 && body.loadedQuantity === undefined) {
      return apiOk({ loadingRecordId: id, loadingRecordNo: existing.loading_record_no });
    }

    const updated = await withLocalPg(async (pg) => pg.begin(async (sql) => {
      // Serialize quantity edits against new loads and deletions on this booking, then lock the
      // entry so receipt and quantity correction cannot validate the same old state concurrently.
      const bookingId = existing.purchase_order_id;
      let booking;
      if (body.loadedQuantity !== undefined && bookingId) {
        [booking] = await sql`
          select * from purchase_orders where id = ${bookingId}::uuid and deleted_at is null for update
        `;
      }
      const [current] = await sql`
        select * from purchase_loading_records where id = ${id}::uuid and deleted_at is null for update
      `;
      if (!current) throw new ApiClientError("Purchase loading record not found.", { status: 404, code: "NOT_FOUND" });

      const quantity = body.loadedQuantity;
      if (quantity !== undefined) {
        if (quantity <= 0) {
          throw new ApiClientError("Loading quantity must be greater than zero.", { status: 422, code: "INVALID_LOADING_QUANTITY" });
        }
        const savedQuantity = Number(current.loaded_quantity ?? 0);
        if (quantity !== savedQuantity) {
          if (!booking || !["draft", "pending", "loaded"].includes(current.loading_status) ||
              (body.loadingStatus !== undefined && !["draft", "pending", "loaded"].includes(body.loadingStatus)) ||
              current.received_at || [current.received_quantity, current.damaged_quantity, current.shortage_quantity].some((n) => Number(n) > 0)) {
            throw new ApiClientError("This loading is not open for quantity changes.", { status: 409, code: "LOADING_QUANTITY_LOCKED" });
          }
          const [downstream] = await sql`
            select (
              exists (select 1 from purchase_lane_loads where source_type = 'purchase_booking' and source_id = ${id}::uuid and deleted_at is null)
              or exists (select 1 from purchase_order_payments where loading_record_id = ${id}::uuid and deleted_at is null and status = 'posted')
            ) as blocked
          `;
          if (downstream?.blocked) {
            throw new ApiClientError("This loading has a transfer or posted payment. Correct it through the related workflow first.", {
              status: 409, code: "LOADING_QUANTITY_LOCKED"
            });
          }
          const formData = parseJsonish(booking.form_data) || {};
          const workflow = { ...formData.workflow };
          const purchaseGoods = Array.isArray(formData.goodsEntries) ? formData.goodsEntries : [];
          const goodsQuantity = purchaseGoods.reduce((sum: number, item: any) => sum + Number(item.qtyNo || item.quantity || 0), 0);
          const total = Number(workflow.totalQuantity || formData.totals?.totalQuantity || goodsQuantity || formData.form?.quantity || 0);
          const siblings = await sql`
            select loaded_quantity, report_payload from purchase_loading_records
            where purchase_order_id = ${bookingId}::uuid and id <> ${id}::uuid and deleted_at is null
          `;
          const others = siblings.map((row) => {
            const report = parseJsonish(row.report_payload) || {};
            return Number(row.loaded_quantity || report.loadedQuantity || report.loadingQuantity || 0);
          });
          const previouslyLoaded = others.reduce((sum, qty) => sum + qty, 0);
          const after = previouslyLoaded + quantity;
          if (!(total > 0) || after - total > 0.000001) {
            throw new ApiClientError("Loaded quantity exceeds the remaining purchase quantity.", { status: 422, code: "LOADING_QUANTITY_EXCEEDS_REMAINING" });
          }
          const report = {
            ...(parseJsonish(current.report_payload) || {}), ...(payload.report_payload || {}),
            loadedQuantity: quantity, runningLoadedQuantity: after, balanceQuantity: Math.max(0, total - after)
          };
          if (payload.report_payload && !("destination" in payload.report_payload) && "destination" in (body.reportPayload || {})) {
            delete report.destination;
          }
          if (Array.isArray(report.goodsEntries) && report.goodsEntries.length > 0) {
            try {
              const validated = validatePurchaseLoadingEntries({
                entryCount: Number(report.entryCount ?? report.goodsEntries.length),
                entries: report.goodsEntries, totalQuantity: total, previousLoadedQuantity: previouslyLoaded
              });
              if (Math.abs(validated.loadedQuantity - quantity) > 0.000001) throw new Error("Mismatched quantity");
            } catch {
              throw new ApiClientError("The loading total must match its goods entries and the available booking quantity.", {
                status: 422, code: "INVALID_LOADING_QUANTITY"
              });
            }
          }
          if ("loadingQuantity" in report) report.loadingQuantity = quantity;
          payload.loaded_quantity = quantity;
          payload.report_payload = report;
          const summary = resolvePurchaseLoadingSummary({ ...booking, form_data: formData } as any, previouslyLoaded, quantity, Number(current.payment_made || 0));
          payload.total_quantity = total;
          payload.loading_percentage = Math.min(100, (after / total) * 100);
          payload.loaded_purchase_amount = summary.loadedPurchaseFC;
          payload.loaded_advance_amount = summary.loadedAdvanceFC;
          payload.loaded_purchase_local = summary.loadedPurchaseLC;
          payload.loaded_advance_local = summary.loadedAdvanceLC;
          payload.remaining_loading_balance = summary.remainingLoadingFC;
          const totalContainers = Number(workflow.totalContainers || formData.form?.containerCount || formData.totals?.totalContainers || 0);
          workflow.totalQuantity = total;
          workflow.loadedQuantity = after;
          workflow.remainingQuantity = Math.max(0, total - after);
          workflow.loadedContainers = others.filter((qty) => qty > 0).length + 1;
          if (totalContainers > 0) workflow.remainingContainers = Math.max(0, totalContainers - workflow.loadedContainers);
          workflow.containerStatus = workflow.remainingQuantity > 0 || Number(workflow.remainingContainers || 0) > 0 ? "Partially Loaded" : "Fully Loaded";
          await sql`update purchase_orders set form_data = ${sql.json({ ...formData, workflow })} where id = ${bookingId}::uuid`;
        } else if (payload.report_payload) {
          payload.report_payload.loadedQuantity = savedQuantity;
          if ("loadingQuantity" in payload.report_payload) payload.report_payload.loadingQuantity = savedQuantity;
        }
      }
      if (Object.keys(payload).length === 0) return { id: current.id, loading_record_no: current.loading_record_no };
      const rows = await sql`
        update purchase_loading_records
        set ${sql(payload as any)}
        where id = ${id}::uuid and deleted_at is null
        returning id, loading_record_no
      `;
      // Keep the lane row's non-quantity cargo details in step while the load has not started moving.
      if (rows[0]) {
        await sql`
          update purchase_lane_loads l set
            bl_number = coalesce(plr.bl_number, l.bl_number), container_number = plr.container_number, container_type = plr.container_type,
            gross_weight = coalesce(plr.gross_weight, l.gross_weight), tare_weight = coalesce(plr.tare_weight, l.tare_weight), net_weight = coalesce(plr.net_weight, l.net_weight),
            origin_text = coalesce(plr.origin_text, l.origin_text), destination_text = coalesce(plr.destination_text, l.destination_text), updated_at = now()
          from purchase_loading_records plr
          where plr.id = ${id}::uuid and l.source_type = 'purchase_booking' and l.source_id = plr.id and l.deleted_at is null and l.lane_status = 'loaded'`;
      }
      return rows[0] || null;
    }));

    if (!updated) {
      return apiError("UPDATE_FAILED", "Failed to update purchase loading record", 500);
    }

    await writeAuditLog({
      action: "update",
      entityTable: "purchase_loading_records",
      entityId: updated.id,
      before: existing,
      after: { ...existing, ...payload },
      ipAddress: request.headers.get("x-forwarded-for") ?? null
    });

    return apiOk({ loadingRecordId: updated.id, loadingRecordNo: updated.loading_record_no });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireErpSession();
    const id = (await params).id;

    const existing = await withLocalPg(async (sql) => {
      const rows = await sql`
        select * from purchase_loading_records
        where id = ${id}::uuid and deleted_at is null
        limit 1
      `;
      return rows[0] || null;
    });

    if (!existing) {
      return apiError("NOT_FOUND", "Purchase loading record not found", 404);
    }

    authorizeLogistics(session, {
      action: "delete",
      countryId: existing.country_id,
      countryBranchId: existing.country_branch_id,
      cityBranchId: existing.city_branch_id
    });

    const lane = await withLocalPg(async (sql) => (await sql`select id, lane_status, owner_type, disposition, leg_no from purchase_lane_loads where source_type = 'purchase_booking' and source_id = ${id}::uuid and deleted_at is null`)[0] ?? null);
    if (lane && (lane.lane_status !== "loaded" || lane.owner_type !== "branch" || lane.leg_no > 1 || lane.disposition)) {
      return apiError("LOAD_IN_LANE", "This load has already moved in the Purchase Lane (transfer, customs, disposition). It cannot be deleted from the Loading page.", 409);
    }
    // A loading that already has money posted against it cannot simply disappear: the payment and its ledger entry would be left
    // pointing at nothing and the booking's balances would no longer add up. The payments must be reversed first.
    const postedAgainst = await withLocalPg(async (sql) =>
      Number((await sql`select count(*)::int as n from purchase_order_payments where loading_record_id = ${id}::uuid and deleted_at is null and status = 'posted'`)[0]?.n ?? 0)
    );
    if ((postedAgainst ?? 0) > 0) {
      return apiError("LOADING_HAS_PAYMENTS", "Payments have already been posted against this loading. Reverse those payments before deleting the loading.", 409);
    }
    const deletedAt = new Date().toISOString();
    // one transaction under the booking's row lock (the same lock a new loading takes): the loading disappears and the booking's loaded /
    // remaining quantity is recounted from the loadings that are left, so the Stock Journal, the workflow and the Remaining Payment list agree
    const updated = await withLocalPg(async (pg) => pg.begin(async (sql) => {
      if (existing.purchase_order_id) await sql`select 1 from purchase_orders where id = ${existing.purchase_order_id}::uuid for update`;
      if (lane) await sql`update purchase_lane_loads set deleted_at = now(), updated_at = now() where id = ${lane.id}::uuid`;
      const rows = await sql`
        update purchase_loading_records
        set deleted_at = ${deletedAt}
        where id = ${id}::uuid
        returning id, loading_record_no
      `;
      if (rows[0] && existing.purchase_order_id) {
        const [po] = await sql`select form_data from purchase_orders where id = ${existing.purchase_order_id}::uuid and deleted_at is null`;
        if (po) {
          const formData = parseJsonish(po.form_data) || {};
          const workflow = formData.workflow || {};
          const [left] = await sql`
            select coalesce(sum(loaded_quantity), 0)::float as qty, (count(*) filter (where loaded_quantity > 0))::int as containers
            from purchase_loading_records where purchase_order_id = ${existing.purchase_order_id}::uuid and deleted_at is null`;
          const totalQty = Number(workflow.totalQuantity || formData.totals?.totalQuantity || 0);
          const totalContainers = Number(workflow.totalContainers || 0);
          workflow.loadedQuantity = left.qty;
          workflow.remainingQuantity = Math.max(0, totalQty - left.qty);
          workflow.loadedContainers = left.containers;
          if (totalContainers > 0) workflow.remainingContainers = Math.max(0, totalContainers - left.containers);
          if (left.containers > 0) workflow.containerStatus = workflow.remainingQuantity > 0 ? "Partially Loaded" : "Fully Loaded";
          await sql`update purchase_orders set form_data = ${sql.json({ ...formData, workflow })} where id = ${existing.purchase_order_id}::uuid`;
        }
      }
      return rows[0] || null;
    }));

    if (!updated) {
      return apiError("DELETE_FAILED", "Failed to delete purchase loading record", 500);
    }

    await writeAuditLog({
      action: "delete",
      entityTable: "purchase_loading_records",
      entityId: updated.id,
      before: existing,
      after: { ...existing, deleted_at: deletedAt },
      ipAddress: request.headers.get("x-forwarded-for") ?? null
    });

    return apiOk({ loadingRecordId: updated.id, deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
