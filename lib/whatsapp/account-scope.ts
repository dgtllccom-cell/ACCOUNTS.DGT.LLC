/**
 * Rules for connecting a WhatsApp Business number: who may connect which scope, and whether the number Meta
 * reports for the given credentials is the number the person typed.
 */
export type WhatsAppScope = "super_admin" | "country" | "country_branch" | "city_branch";

type ScopeIds = { countryId: string | null; countryBranchId: string | null; cityBranchId: string | null };

/** Returns why the request is refused, or null. Ownership of the ids is checked by authorizeApiScope afterwards. */
export function scopeRefusal(session: { isSuperAdmin: boolean; roles: readonly string[] }, scope: WhatsAppScope, ids: ScopeIds): string | null {
  if (scope === "super_admin") return session.isSuperAdmin ? null : "Only the Super Admin can connect the company-wide number";
  const has = (role: string) => session.roles.includes(role);
  if (scope === "country") {
    if (!session.isSuperAdmin && !has("country_admin")) return "Only a Country Admin can connect a country number";
    return ids.countryId ? null : "Choose the country";
  }
  if (scope === "country_branch") {
    if (!session.isSuperAdmin && !has("country_admin") && !has("main_branch_admin")) return "Only a Country or Main Branch Admin can connect a main branch number";
    return ids.countryBranchId ? null : "Choose the main branch";
  }
  return ids.cityBranchId ? null : "Choose the branch";
}

const digits = (phone: string) => phone.replace(/\D/g, "").replace(/^0+/, "");

/** "00971 54 481 6664" and "+971544816664" are the same number. */
export function samePhone(a: string, b: string): boolean {
  const x = digits(a);
  const y = digits(b);
  return x.length >= 7 && x === y;
}
