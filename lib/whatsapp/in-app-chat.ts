/**
 * WhatsApp opens INSIDE the ERP (owner, 30-Dec-2026): a WhatsApp link or a phone number anywhere in the dashboard opens
 * Messages → WhatsApp with that chat and the prepared message, instead of the WhatsApp website.
 * The number and message are handed over in this browser's storage, never in the address.
 */
export const IN_APP_WHATSAPP = "/dashboard/messages/whatsapp";
const KEY = "erp_whatsapp_open";
const FRESH_MS = 5 * 60 * 1000;

export type WhatsAppHandover = { phone: string; text: string };

/** Number and message of a WhatsApp link (wa.me, api / web.whatsapp.com), or null for any other address. */
export function parseWhatsAppLink(href: string | URL | null | undefined): WhatsAppHandover | null {
  let u: URL;
  try { u = new URL(String(href ?? "")); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || !["wa.me", "api.whatsapp.com", "web.whatsapp.com"].includes(host)) return null;
  const phone = (host === "wa.me" ? u.pathname.slice(1) : u.searchParams.get("phone") ?? "").replace(/\D/g, "");
  return { phone, text: u.searchParams.get("text") ?? "" };
}

export function parsePhoneLink(href: string | null | undefined): WhatsAppHandover | null {
  const m = /^tel:(.+)$/i.exec(String(href ?? "").trim());
  const phone = m ? m[1].replace(/\D/g, "") : "";
  return phone.length >= 7 ? { phone, text: "" } : null;
}

export function saveHandover(x: WhatsAppHandover): boolean {
  try { localStorage.setItem(KEY, JSON.stringify({ ...x, at: Date.now() })); return true; } catch { return false; }
}

/** Read once: the inbox takes it over and it is gone. */
export function takeHandover(now = Date.now()): WhatsAppHandover | null {
  try {
    const raw = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
    const x = raw ? JSON.parse(raw) : null;
    return x && now - Number(x.at) < FRESH_MS ? { phone: String(x.phone ?? ""), text: String(x.text ?? "") } : null;
  } catch { return null; }
}

/**
 * The person's own WhatsApp with this chat open and the message written; they press Send there, and that is free.
 * A computer goes straight to WhatsApp Web, a phone to its WhatsApp app.
 */
export const ownWhatsAppLink = (phone: string, text: string, phoneInHand = typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false)) => {
  const digits = phone.replace(/\D/g, "");
  return phoneInHand
    ? outsideWhatsAppLink({ phone: digits, text })
    : `https://web.whatsapp.com/send?phone=${digits}${text ? `&text=${encodeURIComponent(text)}` : ""}`;
};

/** The same chat on the WhatsApp website: offered only while no business number is connected. */
export const outsideWhatsAppLink = (x: WhatsAppHandover) => `https://wa.me/${x.phone}${x.text ? `?text=${encodeURIComponent(x.text)}` : ""}`;
