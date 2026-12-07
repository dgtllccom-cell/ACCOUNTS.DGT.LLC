import type postgres from "postgres";
import type { ErpSession } from "@/lib/auth/session";
import { sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";

type Sql = ReturnType<typeof postgres>;

/** Warehouses store the physical address. Their linked ERP account owns the branch scope. */
export function warehouseRegisterSource(sql: Sql) {
  return sql`
    FROM public.warehouses w
    LEFT JOIN LATERAL (
      SELECT ea.id, ea.name, ea.account_number, ea.code, ea.country_id, ea.country_branch_id, ea.city_branch_id
      FROM (
        SELECT (to_jsonb(w)->>'account_id')::uuid AS account_id, 0 AS priority
        UNION ALL
        SELECT link.account_id, CASE WHEN link.is_primary THEN 1 ELSE 2 END
        FROM public.enterprise_account_warehouses link
        WHERE link.warehouse_id = w.id
      ) candidate
      JOIN public.enterprise_accounts ea ON ea.id = candidate.account_id AND ea.deleted_at IS NULL
      ORDER BY candidate.priority, ea.id
      LIMIT 1
    ) account ON true
    LEFT JOIN public.countries c ON c.id = coalesce(account.country_id, w.country_id)
    LEFT JOIN public.country_branches cb ON cb.id = account.country_branch_id
    LEFT JOIN public.city_branches cib ON cib.id = account.city_branch_id
  `;
}

export function warehouseAccountNumber(sql: Sql) {
  return sql`coalesce(nullif(account.account_number, ''), nullif(to_jsonb(w)->>'account_no', ''),
                      nullif(account.code, ''), nullif(w.warehouse_code, ''))`;
}

export function warehouseRegisterScope(sql: Sql, session: ErpSession) {
  const scope = sessionSqlScope(session);
  if (scope.kind === "all") return sql``;
  if (scope.kind === "country") return sql`AND c.id = ANY(${scope.ids}::uuid[])`;
  return sql`AND ${sqlScopeCondition(sql, scope, "account")}`;
}
