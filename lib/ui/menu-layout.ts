import { withLocalPg, withPooledPg } from "@/lib/db/local-postgres";
import { MENU_LAYOUT_KEY, parseMenuLayout, type MenuPosition } from "./menu-layout-model";

export type { MenuPosition } from "./menu-layout-model";

/** The dashboard layout reads this on every page, so keep it for a few seconds (a write clears it at once). */
const CACHE_MS = 10_000;
let cache: { value: MenuPosition; at: number } | null = null;

/** Saved menu position; "side" when the table / row / database is missing or anything fails. */
export async function readMenuLayout(): Promise<MenuPosition> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  let value: MenuPosition = "side";
  try {
    const rows = await withPooledPg(async (sql) => sql`select value from public.erp_ui_settings where key = ${MENU_LAYOUT_KEY} limit 1`);
    const row = (rows as unknown as Array<{ value: unknown }> | null)?.[0];
    value = parseMenuLayout(row?.value ?? null);
  } catch {
    value = "side";
  }
  cache = { value, at: Date.now() };
  return value;
}

export async function writeMenuLayout(position: MenuPosition, by: { userId: string | null }): Promise<MenuPosition> {
  const value = { position, updated_at: new Date().toISOString() };
  const done = await withLocalPg(async (sql) => {
    await sql`
      insert into public.erp_ui_settings (key, value, updated_by, updated_at)
      values (${MENU_LAYOUT_KEY}, ${sql.json(value as never)}, ${by.userId}, now())
      on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()
    `;
    return true;
  });
  if (!done) throw new Error("Database not available");
  cache = { value: position, at: Date.now() };
  return position;
}

/** test hook */
export function __resetMenuLayoutCache() {
  cache = null;
}
