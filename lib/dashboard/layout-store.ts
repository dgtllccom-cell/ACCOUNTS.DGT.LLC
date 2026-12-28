import { withLocalPg } from "@/lib/db/local-postgres";
import { defaultLayout, mergeLayout, type DashboardLayoutConfig, type DashboardRole } from "./layout";

/**
 * Server read/write of the saved dashboard layouts (table public.dashboard_layouts, one row per role).
 * See lib/dashboard/layout.ts for the contract. A missing table / row / database gives the default layout.
 */
export async function readDashboardLayout(role: DashboardRole): Promise<DashboardLayoutConfig> {
  try {
    const rows = await withLocalPg(async (sql) => sql`select config from public.dashboard_layouts where role = ${role} limit 1`);
    const row = (rows as unknown as Array<{ config: unknown }> | null)?.[0];
    return mergeLayout(role, row?.config ?? null);
  } catch {
    return defaultLayout(role);
  }
}

export async function writeDashboardLayout(
  role: DashboardRole,
  input: unknown,
  by: { userId: string | null; name: string | null }
): Promise<DashboardLayoutConfig> {
  const clean = mergeLayout(role, input);
  const config: DashboardLayoutConfig = { ...clean, updated_at: new Date().toISOString(), updated_by: by.userId, updated_by_name: by.name };
  const done = await withLocalPg(async (sql) => {
    await sql`
      insert into public.dashboard_layouts (role, config, updated_by, updated_at)
      values (${role}, ${sql.json(config as never)}, ${by.userId}, now())
      on conflict (role) do update set config = excluded.config, updated_by = excluded.updated_by, updated_at = now()
    `;
    return true;
  });
  if (!done) throw new Error("Database not available");
  return config;
}
