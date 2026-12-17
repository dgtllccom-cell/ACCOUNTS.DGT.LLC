/**
 * The company has one Meta WhatsApp Business account. Its token is typed once by the Super Admin; every number
 * assigned to the company, a country or a branch carries a copy, so no branch ever handles a token.
 */
export type MetaNumber = { id: string; phone: string; verifiedName: string };

type ConnectionRow = { waba_id: string; access_token: string; scope: string };

/** The company-wide connection: the Super Admin's own number first, otherwise the newest connected one. */
export function pickConnection<T extends ConnectionRow>(rows: readonly T[]): T | null {
  return rows.find((row) => row.scope === "super_admin") ?? rows[0] ?? null;
}

export async function loadMetaConnection(supabase: any): Promise<ConnectionRow | null> {
  const { data, error } = await supabase
    .from("whatsapp_accounts")
    .select("waba_id, access_token, scope")
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return pickConnection((data ?? []) as ConnectionRow[]);
}

/** The numbers Meta holds for this business account, or null when Meta refuses the id and token. */
export async function fetchMetaNumbers(wabaId: string, accessToken: string): Promise<MetaNumber[] | null> {
  if (!/^\d{5,30}$/.test(wabaId)) return null;
  const body = await fetch(`https://graph.facebook.com/v19.0/${wabaId}/phone_numbers?fields=id,display_phone_number,verified_name&limit=100`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  })
    .then((res) => res.json())
    .catch(() => null);
  if (!Array.isArray(body?.data)) return null;
  return body.data.map((n: any) => ({
    id: String(n.id),
    phone: `+${String(n.display_phone_number ?? "").replace(/\D/g, "")}`,
    verifiedName: String(n.verified_name ?? ""),
  }));
}
