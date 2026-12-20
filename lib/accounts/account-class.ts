import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const ACCOUNT_CLASSES = ["A", "B", "C", "D"] as const;
export type AccountClass = (typeof ACCOUNT_CLASSES)[number];

export function normalizeAccountClass(value: unknown): AccountClass | null {
  const v = typeof value === "string" ? value.trim().toUpperCase() : "";
  return (ACCOUNT_CLASSES as readonly string[]).includes(v) ? (v as AccountClass) : null;
}

/**
 * Attaches the optional Class A/B/C/D to report rows. Display only and fault tolerant: if the
 * account_class column does not exist yet (migration not applied) or the read fails, rows are
 * left untouched and the UI shows "—".
 */
export async function attachAccountClass<T extends { accountId: string; accountClass?: string | null }>(rows: T[]): Promise<void> {
  try {
    const ids = rows.map((r) => r.accountId).filter(Boolean);
    if (!ids.length) return;
    const admin = createSupabaseAdminClient() as any;
    const map = new Map<string, string | null>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await admin.from("enterprise_accounts").select("id, account_class").in("id", ids.slice(i, i + 200));
      if (error) return;
      for (const d of data ?? []) map.set(d.id, d.account_class ?? null);
    }
    for (const r of rows) r.accountClass = map.get(r.accountId) ?? null;
  } catch {
    /* column or table not available: leave rows as they are */
  }
}
