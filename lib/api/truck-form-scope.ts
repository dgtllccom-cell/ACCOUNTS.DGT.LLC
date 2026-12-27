import type { ErpSession } from "@/lib/auth/session";
import { recordInSessionScope, sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";

/**
 * Country / branch rule of the clearing truck forms (import, transit and truck loading, cross-stuffing). These tables are read with
 * the service connection, so the rule must stand in the route: the caller's own scope (the one scope rule of the ERP), plus the rows
 * the caller entered, plus old rows that were saved with no country and no branch at all.
 */
type Row = { country_id?: string | null; country_branch_id?: string | null; city_branch_id?: string | null; created_by?: string | null };

export function truckFormInScope(session: ErpSession, row: Row | null | undefined): boolean {
  if (!row) return false;
  if (recordInSessionScope(session, row)) return true;
  if (row.created_by && row.created_by === session.userId) return true;
  return !row.country_id && !row.country_branch_id && !row.city_branch_id;
}

/** SQL twin of {@link truckFormInScope}; `alias` is the table alias, or "" for bare columns. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function truckFormScopeSql(sql: any, session: ErpSession, alias = "") {
  const col = (c: string) => sql.unsafe(alias ? `${alias}.${c}` : c);
  return sql`(${sqlScopeCondition(sql, sessionSqlScope(session), alias)}
    or ${col("created_by")} = ${session.userId}::uuid
    or (${col("country_id")} is null and ${col("country_branch_id")} is null and ${col("city_branch_id")} is null))`;
}
