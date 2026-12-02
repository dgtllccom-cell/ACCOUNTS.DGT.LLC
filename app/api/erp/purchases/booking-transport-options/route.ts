import { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { withReadPg } from "@/lib/db/local-postgres";

/**
 * Purchase Booking Step 1 — transport names already used on bookings the user can see.
 *
 * Container sizes / container names / truck, train and cargo-plane names are booking-level
 * descriptions (not the Truck Registration master). A name entered with "New …" is saved on the
 * booking itself and is offered here afterwards, so the list is the ERP's own configured values.
 * Read-only; scoped exactly like the booking register (country / branch / city).
 */
const FIELDS = ["containerSize", "containerName", "truckName", "trainName", "cargoPlaneName"] as const;

export async function GET(_request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "purchases", action: "read" });
    const scope = sessionSqlScope(session);
    const rows = await withReadPg(async (sql) => sql`
      select field, value from (
        select f.field, nullif(btrim(po.form_data -> 'form' ->> f.field), '') as value
        from public.purchase_orders po
        cross join unnest(${FIELDS as unknown as string[]}::text[]) as f(field)
        where po.deleted_at is null and ${sqlScopeCondition(sql, scope, "po")}
          and jsonb_typeof(po.form_data) = 'object'
      ) v
      where value is not null and length(value) <= 80
      group by field, value
      order by field, count(*) desc, value
    `) ?? [];
    const options: Record<string, string[]> = Object.fromEntries(FIELDS.map((f) => [f, [] as string[]]));
    for (const row of rows as unknown as Array<{ field: string; value: string }>) {
      const list = options[row.field];
      if (list && list.length < 100) list.push(row.value);
    }
    return apiOk({ options });
  } catch (error) {
    return handleApiError(error);
  }
}
