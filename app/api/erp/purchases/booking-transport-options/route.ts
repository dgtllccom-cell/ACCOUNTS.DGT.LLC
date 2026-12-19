import { NextRequest } from "next/server";
import { apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { withReadPg } from "@/lib/db/local-postgres";
import { SHIP_TYPES } from "@/lib/purchases/booking-steps";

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
    // ways of shipping the users named themselves ("+ New ship type"), with the modes each one uses
    const routeRows = await withReadPg(async (sql) => sql`
      select distinct on (lower(po.form_data -> 'form' ->> 'shipRoute')) btrim(po.form_data -> 'form' ->> 'shipRoute') as name,
        po.form_data -> 'form' -> 'shipModes' as modes, po.form_data -> 'form' ->> 'hasTransit' as transit
      from public.purchase_orders po
      where po.deleted_at is null and ${sqlScopeCondition(sql, scope, "po")} and jsonb_typeof(po.form_data) = 'object'
        and length(btrim(coalesce(po.form_data -> 'form' ->> 'shipRoute', ''))) between 1 and 60
        and jsonb_typeof(po.form_data -> 'form' -> 'shipModes') = 'array'
      order by lower(po.form_data -> 'form' ->> 'shipRoute'), po.created_at desc
      limit 60
    `) ?? [];
    const shipRoutes = (routeRows as unknown as Array<{ name: string; modes: unknown; transit: string | null }>).map((r) => ({
      name: r.name, modes: SHIP_TYPES.filter((m) => Array.isArray(r.modes) && r.modes.includes(m)), transit: r.transit === "yes",
    })).filter((r) => r.modes.length);
    return apiOk({ options, shipRoutes });
  } catch (error) {
    return handleApiError(error);
  }
}
