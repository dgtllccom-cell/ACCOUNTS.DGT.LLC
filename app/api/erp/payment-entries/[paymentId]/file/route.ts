import { NextRequest, NextResponse } from "next/server";
import { apiError, handleApiError } from "@/lib/api/response";
import { uuidSchema } from "@/lib/api/erp-validation";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { withReadPg } from "@/lib/db/local-postgres";
import { readDocumentFileBuffer } from "@/lib/documents/document-storage";

/** The slip or ID picture of one payment, only for people who may open the bill it belongs to. */
export async function GET(request: NextRequest, context: { params: Promise<{ paymentId: string }> }) {
  try {
    const session = await requireErpSession();
    const paymentId = uuidSchema.parse((await context.params).paymentId);
    const slot = request.nextUrl.searchParams.get("slot") === "id" ? "id" : "slip";
    const rows = await withReadPg((sql) => sql`
      select d.source, d.files,
             coalesce(po.id, lp.id, so.id) as bill_id,
             coalesce(po.country_id, lp.country_id, so.country_id) as country_id,
             coalesce(po.country_branch_id, lp.country_branch_id, so.country_branch_id) as country_branch_id,
             coalesce(po.city_branch_id, lp.city_branch_id, so.city_branch_id) as city_branch_id
      from public.payment_entry_details d
      left join public.purchase_order_payments pp on d.source = 'purchase' and pp.id = d.payment_id and pp.deleted_at is null
      left join public.purchase_orders po on po.id = pp.purchase_order_id and po.deleted_at is null
      left join public.local_purchases lp on lp.id = pp.local_purchase_id and lp.deleted_at is null
      left join public.sales_order_payments sp on d.source = 'sales' and sp.id = d.payment_id and sp.deleted_at is null
      left join public.sales_orders so on so.id = sp.sales_order_id and so.deleted_at is null
      where d.payment_id = ${paymentId}::uuid limit 1`);
    const row = rows?.[0];
    if (!row?.bill_id) return apiError("NOT_FOUND", "The file was not found.", 404);
    authorizeApiScope(session, {
      resource: row.source === "sales" ? "sales" : "purchases", action: "read",
      countryId: row.country_id, countryBranchId: row.country_branch_id, cityBranchId: row.city_branch_id,
    });
    const file = (row.files as Array<{ slot: string; key: string; name: string; type: string }>).find((item) => item.slot === slot);
    const bytes = file ? await readDocumentFileBuffer(file.key) : null;
    if (!file || !bytes) return apiError("NOT_FOUND", "The file was not found.", 404);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": file.type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
