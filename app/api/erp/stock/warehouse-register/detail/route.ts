export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope, sessionSqlScope, sqlScopeCondition, type SqlScope } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { getRequestLanguage } from "@/lib/i18n/server";
import { ErpPermissionError } from "@/lib/permissions/middleware";
import { billCheckOfPurchase } from "@/lib/bill-check/service";
import { embeddedLoadDetail, entryNavigation, laneSummaryOf, loadDetailOf, localLoadingEntriesOf,
  EMBEDDED_LOADING_ID, normalizeBookingLoad, RECORD_UUID, transferDetailOf } from "@/lib/stock/register-detail";
import { hasCanonicalGoods, ordered, readBill, readBillWithDetail, readLoads, readTransfers } from "@/lib/stock/register-detail-read";

/** Read only. Authorize the purchase first; any related row carrying its own scope is intersected with it. */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireErpSession();
    const session = { ...auth };
    authorizeApiScope(session, { resource: "purchases", action: "read" });
    const scope = sessionSqlScope(session);
    const sp = request.nextUrl.searchParams;
    const language = await getRequestLanguage(sp.get("lang"));
    // Labels and print templates use the viewer language. Keep names, remarks and other
    // historical evidence as recorded, including when the display language changes.
    const presentationHeaders = { "Content-Language": language, "Cache-Control": "private, no-store" };
    const kind = sp.get("kind");
    const id = sp.get("id") ?? "";
    const type = sp.get("type") === "local" ? "local" : "booking";
    const embeddedBillId = kind === "loading" && type === "local" ? sp.get("billId") ?? "" : "";
    if (embeddedBillId ? !RECORD_UUID.test(embeddedBillId) || !EMBEDDED_LOADING_ID.test(id) : !RECORD_UUID.test(id)) {
      return apiError("INVALID_ID", "A valid record id is required", 400);
    }

    if (kind === "bill") {
      let salesScope: SqlScope = { kind: "none" };
      try {
        const salesSession = { ...auth };
        authorizeApiScope(salesSession, { resource: "sales", action: "read" });
        salesScope = sessionSqlScope(salesSession);
      } catch (error) {
        if (!(error instanceof ErpPermissionError)) throw error;
      }
      const found = await withLocalPg(async (sql) => {
        const read = await readBillWithDetail(sql, scope, salesScope, type, id);
        return read && { detail: read.detail, check: await billCheckOfPurchase(sql, auth, type, read) };
      });
      return found ? apiOk(found, { headers: presentationHeaders }) : apiError("NOT_FOUND", "Purchase record not found", 404);
    }

    if (kind === "loading") {
      const detail = await withLocalPg(async (sql) => {
        if (embeddedBillId) {
          const bill = await readBill(sql, scope, "local", embeddedBillId);
          if (!bill) return null;
          const embedded = localLoadingEntriesOf(bill.loading_details, String(bill.goods_name ?? ""), String(bill.quantity_name ?? ""), embeddedBillId);
          const match = embedded.filter((row) => row.linkable && row.id === id);
          if (match.length !== 1) return null;
          const detail = embeddedLoadDetail(match[0], String(bill.journal_serial_no ?? bill.manual_bill_no ?? ""));
          const lanes = (await readLoads(sql, scope, "local", embeddedBillId)).map(laneSummaryOf);
          const entries = ordered([
            ...lanes.map((row) => ({ kind: "loading" as const, id: row.id, date: row.loadingDate })),
            ...embedded.filter((row) => row.linkable).map((row) =>
              ({ kind: "loading" as const, id: row.id, type: "local" as const, billId: embeddedBillId, date: row.loadingDate })),
          ]);
          return { ...detail, navigation: entryNavigation(entries, "loading", id) };
        }

        const [lane] = await sql`select l.* from public.purchase_lane_loads l where l.id = ${id}
          and l.deleted_at is null and ${sqlScopeCondition(sql, scope, "l")}`;
        const [canonical] = lane ? [] : await sql`select r.* from public.purchase_loading_records r where r.id = ${id}
          and r.deleted_at is null and ${sqlScopeCondition(sql, scope, "r")}`;
        const source = lane ?? (canonical ? normalizeBookingLoad(canonical) : null);
        if (!source) return null;
        const billType = source.purchase_order_id ? "booking" : source.local_purchase_id ? "local" : null;
        const billId = String(source.purchase_order_id ?? source.local_purchase_id ?? "");
        const bill = billType && billId ? await readBill(sql, scope, billType, billId) : null;
        if (billId && !bill) return null;
        // An event has no branch fields; its FK is anchored to the already-authorized lane.
        const events = lane ? await sql`select * from public.purchase_lane_events where lane_load_id = ${id} order by created_at, id` : [];
        const detail = loadDetailOf({ ...source, purchase_ref_no: bill?.purchase_order_no ?? bill?.journal_serial_no ?? source.purchase_ref_no }, events);
        const siblings = bill && billType ? (await readLoads(sql, scope, billType, billId)).map(laneSummaryOf) : [];
        // A canonical URL remains valid when its exact lane projection is what the bill lists.
        const linkId = canonical ? String((await sql`select l.id from public.purchase_lane_loads l
          where l.source_type = 'purchase_booking' and l.source_id = ${id} and l.deleted_at is null
          and ${sqlScopeCondition(sql, scope, "l")}`)[0]?.id ?? id) : id;
        const embedded = bill && billType === "local" ? localLoadingEntriesOf(bill.loading_details,
          String(bill.goods_name ?? ""), String(bill.quantity_name ?? ""), billId).filter((row) => row.linkable) : [];
        const entries = ordered([
          ...siblings.map((row) => ({ kind: "loading" as const, id: row.id, date: row.loadingDate })),
          ...embedded.map((row) => ({ kind: "loading" as const, id: row.id, type: "local" as const, billId, date: row.loadingDate })),
        ]);
        return { ...detail, navigation: entryNavigation(entries, "loading", linkId) };
      });
      return detail ? apiOk({ detail }, { headers: presentationHeaders }) : apiError("NOT_FOUND", "Loading entry not found", 404);
    }

    if (kind === "transfer" || kind === "goods_transfer") {
      const detail = await withLocalPg(async (sql) => {
        const hasGoods = await hasCanonicalGoods(sql);
        const [owner] = kind === "goods_transfer" ? (hasGoods ? await sql`
          select t.local_purchase_id, null::uuid as purchase_order_id from public.goods_transfers t
          join public.purchase_lots p on p.id = t.lot_id and p.local_purchase_id = t.local_purchase_id
          where t.id = ${id} and ${sqlScopeCondition(sql, scope, "p")}` : []) : await sql`
          select t.purchase_order_id, t.local_purchase_id from public.journal_stock_transfers t
          where t.id = ${id} and t.deleted_at is null and ${sqlScopeCondition(sql, scope, "t")}`;
        if (!owner) return null;
        const billType = owner.purchase_order_id ? "booking" : owner.local_purchase_id ? "local" : null;
        const billId = String(owner.purchase_order_id ?? owner.local_purchase_id ?? "");
        const bill = billType && billId ? await readBill(sql, scope, billType, billId) : null;
        if (!bill || !billType) return null;
        const rows = await readTransfers(sql, scope, billType, billId, hasGoods);
        const row = rows.find((t) => (t.journal === "goods") === (kind === "goods_transfer") && t.id === id);
        if (!row) return null;
        const loads = row.loading_record_id ? await readLoads(sql, scope, billType, billId) : [];
        const loaded = loads.find((load) => load.id === row.loading_record_id || load.source_id === row.loading_record_id);
        const detail = transferDetailOf(row, String(row.warehouse_label ?? ""), billType, billId,
          String(bill.purchase_order_no ?? bill.journal_serial_no ?? bill.manual_bill_no ?? ""), loaded ? laneSummaryOf(loaded) : undefined);
        const entries = ordered(rows.map((t) => ({
          kind: t.journal === "goods" ? "goods_transfer" as const : "transfer" as const,
          id: String(t.id), date: t.transfer_date instanceof Date ? t.transfer_date.toISOString() : String(t.transfer_date ?? ""),
        })));
        return { ...detail, navigation: entryNavigation(entries, kind, id) };
      });
      return detail ? apiOk({ detail }, { headers: presentationHeaders }) : apiError("NOT_FOUND", "Transfer not found", 404);
    }
    return apiError("INVALID_KIND", "kind must be bill, loading, transfer or goods_transfer", 400);
  } catch (error) {
    return handleApiError(error);
  }
}
