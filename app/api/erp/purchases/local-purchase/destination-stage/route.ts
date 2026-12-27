export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { handleApiError, ApiClientError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { withLocalPg } from "@/lib/db/local-postgres";
import { acquireIdempotencyLock, buildReplayedResponse, commitIdempotencySuccess, releaseIdempotencyLock } from "@/lib/api/idempotency";
import { z } from "zod";
import { checkLocalPurchaseLoadingEligibility, isCreditApprovedForLoading, remainingLocalPurchaseQuantity } from "@/lib/purchases/local-purchase-loading-rules";
import { localPurchaseHasWarehouse, parseLoadingDetails, stageForShippingMode } from "@/lib/purchases/local-purchase-destination";
import { requiredAdvanceForBill, totalPayableForBill } from "@/lib/purchases/local-purchase-payment-routing";
import { checkLocalPurchaseDestination, localPurchaseEntryDestinationFields } from "@/lib/purchases/local-purchase-loading-entry";
import { isLoadingFirstBill, isLocalPurchaseLoadingFirstEnabled, postedEntryEditBlocker } from "@/lib/purchases/local-purchase-loading-first";
import { finalizeLoadingFirstBill, postLoadedShare } from "@/lib/services/local-purchase-loading-posting";

/**
 * POST /api/erp/purchases/local-purchase/destination-stage
 *
 * Handles Local Purchase destination movements:
 * 1. Loading (with single or multiple partial loading entries, stock protection, and payment eligibility validation).
 * 2. Warehouse Transfer requests are directed to the journal (no status-only stock confirmation).
 * 3. Export Shipment.
 *
 * Posted bills (Transfer & Post, the existing flow): never posts or duplicates financial transactions.
 * Loading-first bills (flag NEXT_PUBLIC_LOCAL_PURCHASE_LOADING_FIRST, status "accepted", nothing posted yet): each confirmed loading
 * entry posts its own share to Roznamcha in this same transaction, and the entry that completes the bill marks it posted.
 */
const STAGE_TO_SHIPPING_MODE: Record<string, string> = {
  warehouse_transfer: "Transfer Layout",
  loading: "Loading",
  export: "Export",
};

const destinationStageSchema = z.object({
  purchaseId: z.string().uuid(),
  stage: z.enum(["warehouse_transfer", "loading", "export"]),
  loadingEntry: z
    .object({
      entryId: z.string().trim().max(120).optional(),
      loadingDate: z.string().trim().max(40).optional(),
      loadingNumber: z.string().trim().max(80).optional(),
      truckId: z.union([z.string().uuid(), z.literal("")]).optional(),
      truckNo: z.string().trim().max(160).optional(),
      truckName: z.string().trim().max(160).optional(),
      driverName: z.string().trim().max(160).optional(),
      driverMobile: z.string().trim().max(40).optional(),
      blOrContainerNo: z.string().trim().max(160).optional(),
      transportDetails: z.string().trim().max(1000).optional(),
      route: z.string().trim().max(240).optional(),
      remarks: z.string().trim().max(1000).optional(),
      destination: z.unknown().optional(),
      transferTo: z.string().trim().max(200).optional(),
      loadedQuantity: z.coerce.number().positive().max(1e12),
      // Mixed bills: which goods lines this entry loaded, so each posts at its own price. Optional (quantity share otherwise).
      lines: z.array(z.object({ lineId: z.string().trim().min(1).max(120), quantity: z.coerce.number().positive().max(1e12) })).max(200).optional(),
      grossWeight: z.coerce.number().nonnegative().max(1e12).optional(),
      netWeight: z.coerce.number().nonnegative().max(1e12).optional(),
    })
    .optional(),
});

export async function POST(request: NextRequest) {
  let idempotencyKey = "";
  let tenantHash = "";
  try {
    const session = await requireErpSession();
    const body = await request.json();
    const { purchaseId, stage, loadingEntry } = destinationStageSchema.parse(body);

    const lockRes = await acquireIdempotencyLock({
      req: request,
      scopeModule: "LOCAL_PURCHASE_DESTINATION_STAGE",
      userId: session.userId,
      countryId: session.countryIds?.[0] ?? null,
      cityBranchId: session.cityBranchIds?.[0] ?? null,
      businessReference: `${purchaseId}:${stage}`,
      payload: body
    });

    if (lockRes.isReplayed) {
      return buildReplayedResponse(lockRes.responseCode || 200, lockRes.responseBody);
    }
    if (!lockRes.acquired) {
      return NextResponse.json(
        { ok: false, error: { message: "A request with this idempotency key is currently being processed or duplicate submission detected. Please wait." } },
        { status: 409 }
      );
    }
    idempotencyKey = lockRes.idempotencyKey;
    tenantHash = lockRes.tenantHash;

    const result = await withLocalPg(async (sql) => {
      return await sql.begin(async (tx) => {
        const rows = await tx`
          select *
          from public.local_purchases
          where id = ${purchaseId}::uuid and deleted_at is null
          limit 1
          for update;
        `;
        const purchase = rows[0];
        if (!purchase) throw new ApiClientError("Local purchase record not found", { status: 404, code: "NOT_FOUND" });

        authorizeApiScope(session, {
          resource: "purchases",
          action: "update",
          countryId: purchase.country_id,
          countryBranchId: purchase.country_branch_id,
          cityBranchId: purchase.city_branch_id ?? null,
        });

        const loadingFirst = isLoadingFirstBill(purchase, isLocalPurchaseLoadingFirstEnabled());
        if (loadingFirst && stage !== "loading") {
          throw new ApiClientError("Confirm the loading first. The bill posts to the ledger when loading is confirmed.", { status: 409, code: "LOADING_FIRST" });
        }

        // Only a posted bill (Journal/Roznamcha/GL already booked) has anything
        // to route into an operational queue. A loading-first bill is loaded BEFORE it posts.
        if (purchase.status !== "posted" && !loadingFirst) {
          throw new ApiClientError(
            `Cannot advance a bill with status '${purchase.status}'. Transfer & Post it first.`,
            { status: 409, code: "NOT_POSTED" }
          );
        }

        const expectedMode = STAGE_TO_SHIPPING_MODE[stage];
        // Same resolver as the queue pages: older bills hold the form's own words ("Loading by Truck"), which is the Loading queue.
        if (stageForShippingMode(purchase.shipping_mode) !== stage) {
          throw new ApiClientError(
            `This bill's selected destination is '${purchase.shipping_mode || "Local Market"}', not '${expectedMode}'.`,
            { status: 409, code: "WRONG_DESTINATION" }
          );
        }

        // Payment eligibility for loading. Counts ledger-verified POSTED payments only (the same rule as the Payment journal and the
        // Transfer register). The booking transfer (roznamcha_entry_id set by Transfer & Post) is a purchase, never a payment.
        if (stage === "loading") {
          const payAgg = await tx`
            select
              coalesce(sum(p.amount) filter (where p.kind = 'advance'), 0)::numeric as verified_advance,
              coalesce(sum(p.amount) filter (where p.kind <> 'advance'), 0)::numeric as verified_other,
              count(*)::int as verified_count
            from public.purchase_order_payments p
            where p.local_purchase_id = ${purchaseId}::uuid
              and p.deleted_at is null
              and p.status = 'posted'
              and p.kind <> 'booking'
              and p.posted_to_journal = true
              and p.roznamcha_entry_id is not null
              and p.debit_ledger_id is not null
              and p.credit_ledger_id is not null;
          `;
          const verifiedAdvance = Math.max(0, Number(payAgg[0]?.verified_advance ?? 0));
          const verifiedOther = Math.max(0, Number(payAgg[0]?.verified_other ?? 0));
          const verifiedCount = Number(payAgg[0]?.verified_count ?? 0);
          // Credit approval = the Transfer & Post booking is posted (its Roznamcha entry exists and is posted). A bill that is
          // already loading is never failed retroactively by this check. The advance check below is never skipped.
          const bookingRows = purchase.roznamcha_entry_id
            ? await tx`select status from public.roznamcha_entries where id = ${purchase.roznamcha_entry_id}::uuid and deleted_at is null limit 1`
            : [];
          const alreadyLoading = Boolean(purchase.loading_completed_at) || ["partial", "completed"].includes(String(purchase.loading_status || "")) ||
            parseLoadingDetails(purchase.loading_details).entries?.some?.((e: any) => Number(e?.loadedQuantity ?? 0) > 0) === true;
          const elig = checkLocalPurchaseLoadingEligibility({
            // A loading-first bill is "accepted" until loading posts it; every payment condition below still applies unchanged.
            purchaseStatus: loadingFirst ? "posted" : purchase.status,
            mode: purchase.payment_mode,
            requiredAdvance: requiredAdvanceForBill(purchase),
            postedAdvance: verifiedAdvance,
            cashPaymentPosted: verifiedCount > 0,
            creditApproved: isCreditApprovedForLoading({
              purchaseStatus: purchase.status,
              bookingPosted: String(bookingRows[0]?.status || "") === "posted",
              alreadyLoading,
            }) || loadingFirst,
            totalPayable: totalPayableForBill(purchase),
            verifiedPaidTotal: verifiedAdvance + verifiedOther,
          });

          if (!elig.allowed) {
            throw new ApiClientError(
              `Cannot load bill: payment condition is not satisfied (${elig.reason}). Outstanding: ${elig.advanceOutstanding}`,
              { status: 422, code: "PAYMENT_NOT_ELIGIBLE" }
            );
          }
        }

        const nowIso = new Date().toISOString();
        let updatedRows;
        if (stage === "warehouse_transfer") {
          // A selected warehouse or old completion flag is not a receipt and must
          // not advance this stage. Only the scoped lot workflow may move the goods.
          throw new ApiClientError(
            "Open the Goods Transfer Journal to allocate warehouse stock or confirm receipt.",
            { status: 409, code: "USE_GOODS_TRANSFER_JOURNAL" }
          );
        } else if (stage === "loading") {
          // Rows written by older code hold loading_details as a JSON string: parse it, or the earlier entries are lost
          // and the whole quantity looks loadable again.
          const loadingDetails = parseLoadingDetails(purchase.loading_details);
          const existingEntries: any[] = Array.isArray(loadingDetails.entries) ? [...loadingDetails.entries] : [];

          // Bills saved by the 4-step booking keep numbers = 0 and the count in their goods lines (= the lots), so 0 must not mean "nothing booked".
          const [lotSum] = await tx`select coalesce(sum(qty_purchased), 0)::float8 as qty from public.purchase_lots where local_purchase_id = ${purchaseId}::uuid`;
          const bookedQty = Number(purchase.numbers ?? 0) || Number(lotSum?.qty ?? 0) || Number(purchase.quantity_kgs ?? 0);
          const editEntryId = String(loadingEntry?.entryId ?? "").trim();
          const editIdx = editEntryId
            ? existingEntries.findIndex((e) => String(e?.id ?? "") === editEntryId)
            : -1;
          if (editEntryId && editIdx < 0) {
            throw new ApiClientError("Loading entry not found.", { status: 404, code: "ENTRY_NOT_FOUND" });
          }
          const prevEntry = editIdx >= 0 ? existingEntries[editIdx] : null;
          const previouslyLoaded = existingEntries.reduce(
            (sum, e, idx) => (idx === editIdx ? sum : sum + Number(e?.loadedQuantity ?? 0)),
            0,
          );
          // Goods already received into a warehouse without loading (Transfer & Verification) can never be loaded again.
          const [received] = await tx`
            select coalesce(sum(qty), 0)::float8 as qty from public.goods_transfers
            where local_purchase_id = ${purchaseId}::uuid and status not in ('cancelled', 'returned', 'draft') and transport->>'direct' = 'true'`;
          const remaining = Math.max(0, remainingLocalPurchaseQuantity(bookedQty, previouslyLoaded) - Number(received?.qty ?? 0));

          if (!editEntryId && remaining <= 0 && existingEntries.length > 0) {
            throw new ApiClientError("This bill is already fully loaded.", { status: 409, code: "ALREADY_COMPLETED" });
          }

          const newQty = loadingEntry?.loadedQuantity !== undefined
            ? Number(loadingEntry.loadedQuantity)
            : remaining;

          if (newQty <= 0) {
            throw new ApiClientError("Loading quantity must be greater than zero.", { status: 400 });
          }
          if (newQty > remaining + 1e-8) {
            throw new ApiClientError(
              `Cannot load ${newQty}. Only ${remaining} remains to be loaded for this bill.`,
              { status: 422, code: "OVERLOADING" }
            );
          }

          const entrySeq = prevEntry ? Number(prevEntry.entryNo || editIdx + 1) : existingEntries.length + 1;
          const voucherSerial = purchase.journal_serial_no || purchase.manual_bill_no || `LP-${purchaseId.slice(0, 5).toUpperCase()}`;
          const entryId = prevEntry ? String(prevEntry.id) : crypto.randomUUID();
          const loadingNo = loadingEntry?.loadingNumber || prevEntry?.loadingNumber || `LD-${voucherSerial}-${String(entrySeq).padStart(2, "0")}`;
          const entryDate = loadingEntry?.loadingDate || prevEntry?.loadingDate || new Date().toISOString().slice(0, 10);
          const truck = loadingEntry?.truckNo || purchase.truck_no || "—";
          const driver = loadingEntry?.driverName || purchase.driver_name || "—";

          const newCumulative = previouslyLoaded + newQty;
          const newRemaining = remainingLocalPurchaseQuantity(bookedQty, newCumulative);

          const totalGross = Number(purchase.total_gross_weight ?? purchase.quantity_kgs ?? 0);
          const totalNet = Number(purchase.net_weight ?? totalGross);
          const propGross = bookedQty > 0 ? (newQty / bookedQty) * totalGross : 0;
          const propNet = bookedQty > 0 ? (newQty / bookedQty) * totalNet : 0;

          const entryGross = Number(loadingEntry?.grossWeight ?? propGross);
          const entryNet = Number(loadingEntry?.netWeight ?? propNet);

          // "Where will it go?" is re-validated here with the same pure rules as the panel: its checks are a convenience, not a
          // control. The choice is an ATTRIBUTE of this one entry — its quantity is still counted once. A legacy caller that
          // sends no destination keeps the old behaviour (nothing stored).
          const destCheck = checkLocalPurchaseDestination(loadingEntry?.destination, { truckNo: truck });
          if (!destCheck.ok) {
            throw new ApiClientError(destCheck.message, { status: 422, code: "INVALID_DESTINATION", details: destCheck.errors });
          }
          const { blOrContainerNo, transportDetails, route, ...destExtras } = localPurchaseEntryDestinationFields(destCheck.destination, {
            originName: purchase.origin_country_name,
            billWarehouseName: purchase.warehouse_name,
            shippingMode: purchase.shipping_mode,
          });
          const driverMobile = String(loadingEntry?.driverMobile ?? "").trim();

          const lockedMessage = postedEntryEditBlocker(prevEntry, { loadedQuantity: newQty, lines: loadingEntry?.lines });
          if (lockedMessage) throw new ApiClientError(lockedMessage, { status: 409, code: "ENTRY_POSTED" });

          // Loading-first: this confirmed entry posts its share now, in this transaction. A refusal rolls the loading back too.
          let entryPosting: any = prevEntry?.posting ?? null;
          if (loadingFirst && !entryPosting) {
            const others = existingEntries.filter((_, idx) => idx !== editIdx);
            const res = await postLoadedShare(tx, {
              purchase, entryId, entryNo: entrySeq, entryQty: newQty, entryLines: loadingEntry?.lines,
              otherEntries: others, bookedQty, userId: session.userId,
            });
            entryPosting = res.posting;
            if (res.isFinal) {
              const firstId = others.map((e) => e?.posting?.roznamchaEntryId).find(Boolean) ?? res.posting.roznamchaEntryId;
              await finalizeLoadingFirstBill(tx, { purchase, firstRoznamchaEntryId: String(firstId), serials: res.serials, userId: session.userId });
            }
          }

          const entryRecord = {
            id: entryId,
            entryNo: entrySeq,
            loadingNumber: loadingNo,
            loadingDate: entryDate,
            ...(loadingEntry?.truckId ? { truckId: String(loadingEntry.truckId).trim() } : {}),
            truckNo: truck,
            ...(loadingEntry?.truckName ? { truckName: String(loadingEntry.truckName).trim() } : {}),
            driverName: driver,
            ...(driverMobile ? { driverMobile, driverPhone: driverMobile } : {}),
            blOrContainerNo: loadingEntry?.blOrContainerNo || blOrContainerNo,
            transportDetails: loadingEntry?.transportDetails || transportDetails,
            route: loadingEntry?.route || route,
            ...destExtras,
            // Display status comes from stockStatusOf() at read time; a loading entry never records "received" or touches stock.
            status: "loaded",
            goodsName: purchase.goods_name,
            quantityName: purchase.quantity_name || "Bags",
            loadedQuantity: newQty,
            bookedQuantity: bookedQty,
            previouslyLoadedQuantity: previouslyLoaded,
            remainingQuantity: newRemaining,
            grossWeight: entryGross,
            netWeight: entryNet,
            transferTo: loadingEntry?.transferTo || null,
            ...(loadingEntry?.lines ? { lines: loadingEntry.lines } : prevEntry?.lines ? { lines: prevEntry.lines } : {}),
            ...(entryPosting ? { posting: entryPosting } : {}),
            remarks: loadingEntry?.remarks || "Local purchase loading entry",
            responsibleUser: session.fullName || "User",
            createdAt: prevEntry?.createdAt ?? nowIso,
            createdBy: prevEntry?.createdBy ?? session.userId,
            ...(prevEntry ? { updatedAt: nowIso, updatedBy: session.userId } : {}),
          };

          if (editIdx >= 0) existingEntries[editIdx] = entryRecord;
          else existingEntries.push(entryRecord);
          loadingDetails.entries = existingEntries;
          loadingDetails.cumulativeLoadedQuantity = newCumulative;
          loadingDetails.remainingQuantity = newRemaining;

          const newStatus = newRemaining <= 0 ? "completed" : "partial";

          updatedRows = await tx`
            update public.local_purchases
            set loading_status = ${newStatus},
                loading_completed_at = ${newStatus === "completed" ? nowIso : null},
                loading_completed_by = ${newStatus === "completed" ? session.userId : null}::uuid,
                loading_details = ${tx.json(loadingDetails)},
                truck_no = ${truck},
                driver_name = ${driver},
                loading_date = ${entryDate},
                updated_at = ${nowIso}
            where id = ${purchaseId}::uuid
            returning *;
          `;
          // Loaded: stays in its current stage. It moves to the lane only when a user clicks Transfer (no automatic lane entry).
        } else {
          if (String(purchase.export_status || "") === "completed") {
            throw new ApiClientError("This export stage has already been marked complete.", { status: 409, code: "ALREADY_COMPLETED" });
          }
          updatedRows = await tx`
            update public.local_purchases
            set export_status = 'completed',
                export_handover_at = ${nowIso},
                export_handover_by = ${session.userId}::uuid,
                updated_at = ${nowIso}
            where id = ${purchaseId}::uuid
            returning *;
          `;
        }

        return updatedRows[0];
      });
    });

    if (!result) throw new Error("Destination stage update did not return the updated record.");

    const resPayload = { ok: true, data: { purchase: result } };
    if (idempotencyKey && tenantHash) {
      await commitIdempotencySuccess(idempotencyKey, tenantHash, 200, resPayload);
    }
    return NextResponse.json(resPayload);
  } catch (err: any) {
    if (idempotencyKey && tenantHash) {
      await releaseIdempotencyLock(idempotencyKey, tenantHash);
    }
    return handleApiError(err);
  }
}
