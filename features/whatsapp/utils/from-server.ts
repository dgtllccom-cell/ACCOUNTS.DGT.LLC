/** The WhatsApp routes answer with database column names; the screens read the names in ../types. */
const JOINED: Record<string, string> = {
  whatsapp_accounts: "whatsappAccount",
  whatsapp_contacts: "contact",
  assigned_profiles: "assignedUser",
  sender_profiles: "senderProfile",
  whatsapp_message_media: "media",
  countries: "country",
  country_branches: "countryBranch",
  city_branches: "cityBranch",
};

export function fromServer<T = any>(value: unknown): T {
  if (Array.isArray(value)) return value.map((item) => fromServer(item)) as T;
  if (!value || typeof value !== "object") return value as T;
  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value)) {
    const name = JOINED[key] ?? key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
    // An activity entry's data is a record of what happened, kept exactly as written.
    out[name] = name === "eventData" ? inner : fromServer(inner);
  }
  return out as T;
}
