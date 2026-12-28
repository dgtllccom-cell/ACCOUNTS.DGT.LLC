/**
 * The posting texts of bills are long lists: "Purchase Bill: AE-001-0055 | Goods: Almond Kernel | Qty: 4,800 BAGS | … | Paid Amount: 489510".
 * The tables show the part that says what the entry is; everything that has its own column (branch, currency, rate, amount, date) is left
 * out there. The stored text is never changed: the full text stays on hover, in the entry itself and in the Excel file.
 */
export type NarrationPart = { label: string; value: string };

export function narrationParts(text: string | null | undefined): NarrationPart[] {
  return String(text ?? "").split(" | ").map((s) => s.trim()).filter(Boolean).map((s) => {
    const at = s.indexOf(": ");
    // a long run of words before ": " is a sentence, not a label
    return at > 0 && at <= 24 ? { label: s.slice(0, at).trim(), value: s.slice(at + 2).trim() } : { label: "", value: s };
  });
}

const OWN_COLUMN = new Set(["country", "branch", "payment currency", "exchange rate", "paid amount", "date"]);
const HOW_PAID = new Set(["bank", "transfer type", "no", "reference", "cheque no", "cheque no.", "check no"]);
const key = (p: NarrationPart) => p.label.toLowerCase();

/** What the entry was: "Bank · TT-AFN-55-2", "Cheque · 8999", "Business · 1213". Empty for a text that names none. */
export function transferKind(text: string | null | undefined): { type: string; no: string } {
  const parts = narrationParts(text);
  if (parts.length < 3) return { type: "", no: "" };
  const of = (...labels: string[]) => parts.find((p) => labels.includes(key(p)) && p.value && p.value !== "-")?.value ?? "";
  const bare = parts.find((p, i) => i > 0 && !p.label && p.value.length <= 24)?.value ?? "";
  return { type: of("transfer type") || bare || (of("bank") ? "Bank" : ""), no: of("no", "cheque no", "cheque no.", "check no", "reference") };
}

/** The parts worth reading in a table row. A plain sentence comes back as it is. */
export function shortNarration(text: string | null | undefined): NarrationPart[] {
  const parts = narrationParts(text);
  if (parts.length < 4) return parts;
  const kind = transferKind(text).type.toLowerCase(), seen = new Set<string>(), weight = parts.find((p) => key(p) === "net wt")?.value;
  return parts.filter((p) => {
    const k = key(p);
    if (OWN_COLUMN.has(k) || HOW_PAID.has(k)) return false;
    if (!p.label && p.value.toLowerCase() === kind) return false;
    if (k === "gross wt" && weight && p.value === weight) return false;
    if (/ bill$|^bill/.test(k)) { if (seen.has(p.value)) return false; seen.add(p.value); }
    return Boolean(p.value) && p.value !== "-";
  });
}
export const narrationLine = (text: string | null | undefined): string => shortNarration(text).map((p) => (p.label ? `${p.label}: ${p.value}` : p.value)).join(" · ");

/** yyyy-mm-dd out of "2026-12-24", "2026-12-24T00:00:00.000Z" or a Date. */
export function dayOf(value: unknown): string {
  if (value instanceof Date) return localDay(value);
  return /^\d{4}-\d{2}-\d{2}/.exec(String(value ?? ""))?.[0] ?? "";
}
/** The calendar day where the user is. toISOString() gives the day in London: 1 January became 31 December in Dubai. */
export const localDay = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** "AE-00000288" → "AE-288": the number without its row of zeros. The full number stays on hover. */
export const shortSerial = (serial: string | null | undefined): string => String(serial ?? "").trim().replace(/-0+(?=\d+$)/, "-");
