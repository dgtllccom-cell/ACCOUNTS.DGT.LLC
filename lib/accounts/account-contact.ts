/** How the holder of an account is reached: the numbers saved on the account ([{ type, value }]), else those of its customer. Nothing is invented. */
import { callingCode, toInternational } from "@/lib/whatsapp/phone";

export type AccountReach = { /** international, "+971…" */ whatsapp: string | null; /** to call */ phone: string | null; email: string | null };
type Saved = { type?: unknown; value?: unknown };
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The saved contacts of an account: a list, the same as a JSON string, or the old single object. */
export function savedContacts(contacts: unknown): Array<{ type: string; value: string }> {
  let list: unknown = contacts;
  if (typeof list === "string") { try { list = JSON.parse(list); } catch { return /^[+\d][\d\s\-()./]{5,}$/.test((list as string).trim()) ? [{ type: "Mobile", value: (list as string).trim() }] : []; } }
  if (list && typeof list === "object" && !Array.isArray(list)) list = Object.entries(list).map(([type, value]) => ({ type, value }));
  return (Array.isArray(list) ? (list as Saved[]) : []).map((c) => ({ type: text(c?.type), value: text(c?.value) })).filter((c) => c.value);
}

export function accountReach(contacts: unknown, customer?: { mobile?: string | null; whatsapp?: string | null; email?: string | null } | null, country?: { phone_code?: string | null; iso2?: string | null } | null): AccountReach {
  const list = savedContacts(contacts), code = callingCode(country?.phone_code, country?.iso2);
  const of = (...words: string[]) => { for (const w of words) { const c = list.find((x) => x.type.toLowerCase().includes(w)); if (c) return c.value; } return ""; };
  const mobile = of("mobile") || text(customer?.mobile), whatsapp = of("whatsapp") || text(customer?.whatsapp) || mobile;
  const call = mobile || of("phone", "landline", "office") || whatsapp, digits = call.replace(/\D/g, "");
  return { whatsapp: toInternational(whatsapp, code), phone: toInternational(call, code) ?? (digits.length >= 6 && !/^0+$/.test(digits) ? call : null), email: of("email") || text(customer?.email) || null };
}
