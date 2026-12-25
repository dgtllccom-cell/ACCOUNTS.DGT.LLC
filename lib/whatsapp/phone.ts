/**
 * Turns a saved phone, written however the office typed it, into the international form WhatsApp needs.
 * "0092 333 7764088", "92 333-7764088", "0333 7764088" and "+92 333 7764088" all give "+923337764088".
 * A placeholder such as "00000000" gives null, so it is never offered as a number.
 */

/** Used only when the country row has no phone_code saved. */
const FALLBACK_CODES: Record<string, string> = {
  AF: "93", CN: "86", IN: "91", IR: "98", KZ: "7", OM: "968", PK: "92", SA: "966", TJ: "992", TR: "90", TM: "993", AE: "971", UZ: "998", VN: "84",
};

/** Country calling code digits for a country row ("+92" → "92"), or "" when unknown. */
export function callingCode(phoneCode: string | null | undefined, iso2: string | null | undefined): string {
  const saved = (phoneCode ?? "").replace(/\D/g, "");
  return saved || FALLBACK_CODES[String(iso2 ?? "").toUpperCase()] || "";
}

const KNOWN = [...new Set(Object.values(FALLBACK_CODES))].sort((a, b) => b.length - a.length);

export function toInternational(value: string | null | undefined, code: string): string | null {
  const raw = (value ?? "").trim();
  let d = raw.replace(/\D/g, "");
  if (!d || /^0+$/.test(d)) return null;

  let withCode: string;
  if (raw.startsWith("+")) withCode = d;
  else if (d.startsWith("00")) withCode = d.replace(/^0+/, "");
  else if (d.startsWith("0")) {
    // A local number: the leading 0 is dropped and the country's code goes in front.
    if (!code) return null;
    withCode = code + d.replace(/^0+/, "");
  } else if (code && d.startsWith(code) && d.length >= code.length + 8) withCode = d;
  else if (code && d.length <= 10) withCode = code + d;
  else withCode = d;

  // "93 070 3623705": a trunk 0 written right after the code is not part of the number.
  const known = KNOWN.find((k) => withCode.startsWith(k));
  if (known && withCode[known.length] === "0") withCode = known + withCode.slice(known.length).replace(/^0+/, "");

  d = withCode;
  return d.length >= 10 && d.length <= 15 ? `+${d}` : null;
}

/** Exact international identity for routing and deduplication, never a suffix. */
export function canonicalWhatsAppPhone(value: string): string | null {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  return /^[1-9]\d{6,14}$/.test(digits) ? `+${digits}` : null;
}
