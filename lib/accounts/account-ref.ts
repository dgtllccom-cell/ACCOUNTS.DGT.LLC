/** The account number a person knows (ACC-000003, AE-AEDU-C-002). An internal database id (UUID) is never shown. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readableAccountNo(...values: unknown[]): string {
  for (const v of values) {
    const s = String(v ?? "").trim();
    if (s && s !== "-" && s !== "—" && !UUID.test(s)) return s;
  }
  return "";
}
