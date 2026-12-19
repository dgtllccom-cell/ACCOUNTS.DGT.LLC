/** Phone numbers and emails saved on an account (enterprise_accounts.contacts): who may change them, and what is accepted. */
export type AccountContact = { type: string; value: string };

export const CONTACT_TYPES = ["WhatsApp", "Mobile", "Landline", "Office", "Email"] as const;
const MAX_CONTACTS = 30;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Roles that may add or change numbers, each only for accounts inside their own country or branch. */
const EDITOR_ROLES = [
  "super_admin",
  "business_super_admin",
  "shipping_super_admin",
  "global_operations_admin",
  "country_admin",
  "country_operations_admin",
  "main_branch_admin",
  "city_branch_admin",
  "city_operations_admin",
  "shipping_line_admin",
];

export function canEditAccountContacts(session: { isSuperAdmin: boolean; roles: readonly string[] }): boolean {
  return session.isSuperAdmin || session.roles.some((r) => EDITOR_ROLES.includes(r));
}

export type ContactsCheck = { ok: true; contacts: AccountContact[] } | { ok: false; error: string };

/** Cleans the list the person sent: known types only, valid phones and emails, no repeats. */
export function checkContacts(input: unknown): ContactsCheck {
  if (!Array.isArray(input)) return { ok: false, error: "contacts must be a list" };
  if (input.length > MAX_CONTACTS) return { ok: false, error: `at most ${MAX_CONTACTS} entries` };
  const seen = new Set<string>();
  const contacts: AccountContact[] = [];
  for (const item of input) {
    const type = typeof item?.type === "string" ? item.type.trim() : "";
    const value = typeof item?.value === "string" ? item.value.trim() : "";
    if (!value) continue;
    const known = (CONTACT_TYPES as readonly string[]).includes(type);
    const custom = /^Custom:/.test(type) && type.length <= 48;
    if (!known && !custom) return { ok: false, error: `unknown type: ${type.slice(0, 20)}` };
    if (type === "Email") {
      if (!EMAIL.test(value) || value.length > 120) return { ok: false, error: `bad email: ${value.slice(0, 30)}` };
    } else if (!/^[+\d][\d\s\-()./]{5,29}$/.test(value) || value.replace(/\D/g, "").length < 6) {
      return { ok: false, error: `bad number: ${value.slice(0, 30)}` };
    }
    const key = `${type}|${type === "Email" ? value.toLowerCase() : value.replace(/\D/g, "")}`;
    if (seen.has(key)) continue;
    seen.add(key);
    contacts.push({ type, value });
  }
  return { ok: true, contacts };
}
