import { NextRequest } from "next/server";
import { z } from "zod";
import { ApiClientError, apiOk, handleApiError } from "@/lib/api/response";
import { uuidSchema } from "@/lib/api/erp-validation";
import { requireErpSession } from "@/lib/auth/session";
import { t } from "@/lib/i18n/ui";
import { getRequestLanguage } from "@/lib/i18n/server";
import { createApiSupabaseClient } from "@/lib/api/supabase";
import { withReadPg } from "@/lib/db/local-postgres";
import { canEditTransferredPurchaseBooking } from "@/lib/services/purchase-booking-transfer-routing";
import { purchaseEditHistory, salesEditHistory, type PostedEditRow } from "@/lib/audit/posted-edit-history";

const querySchema = z.object({ kind: z.enum(["sales", "purchase"]), id: uuidSchema });

/** The edit history of a posted bill: who changed the amount (or accounts) after transfer, when, and by how much. */
export async function GET(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const { searchParams } = new URL(request.url);
    const lang = await getRequestLanguage(searchParams.get("lang"));
    const query = querySchema.parse({ kind: searchParams.get("kind"), id: searchParams.get("id") });
    // Same people who may correct a posted bill may read its correction history.
    if (!canEditTransferredPurchaseBooking({ isSuperAdmin: session.isSuperAdmin, roles: (session as any).roles })) {
      throw new ApiClientError(t(lang, "peh.forbidden" as any, "You cannot view this history."), { status: 403, code: "FORBIDDEN" });
    }
    const table = query.kind === "sales" ? "sales_orders" : "purchase_orders";
    // The user's own scoped client proves they can see this bill before its history is read.
    const supabase = await createApiSupabaseClient();
    const { data: visible } = await supabase.from(table).select("id").eq("id", query.id).is("deleted_at", null).maybeSingle();
    if (!visible) throw new ApiClientError(t(lang, "peh.not_found" as any, "Not found"), { status: 404, code: "NOT_FOUND" });

    const rows: PostedEditRow[] | null = await withReadPg(async (sql) => {
      if (query.kind === "sales") {
        const [order] = await sql`select form_data->'postedEdits' as trail, currency_code from public.sales_orders where id = ${query.id}::uuid`;
        return salesEditHistory(order?.trail, order?.currency_code ?? null);
      }
      const audits = await sql`
        select actor_id, action, created_at, before, after from public.audit_logs
        where entity_table = 'purchase_orders' and entity_id = ${query.id}::uuid
          and action in ('purchase_booking.edit', 'purchase_booking.account_correction')
        order by created_at desc limit 200`;
      return purchaseEditHistory(audits as any[]);
    });
    const history = rows ?? [];

    const actorIds = Array.from(new Set(history.map((row) => row.by).filter((id): id is string => Boolean(id))));
    const people = actorIds.length
      ? (await withReadPg((sql) => sql`select id, full_name, user_code from public.profiles where id = any(${actorIds}::uuid[])`)) ?? []
      : [];
    const names = new Map(people.map((p: any) => [String(p.id), String(p.full_name || p.user_code || "")]));
    return apiOk({ history: history.map((row) => ({ ...row, byName: row.by ? names.get(row.by) || null : null })) });
  } catch (error) {
    return handleApiError(error);
  }
}
