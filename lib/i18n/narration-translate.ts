import type { SupportedLanguage } from "@/lib/i18n/languages";
import { printLabel } from "@/lib/i18n/print-label";
import { translateNarrationLine } from "@/lib/i18n/table-headers";

/**
 * Saved Roznamcha / cash-entry narrations are fixed English labels joined with real data:
 * "Sales Bill: SO-00000024 | Goods: Cumin Seeds | Qty: 40 CARTONS | Bank: Mashreq Bank | …".
 * At display time the LABELS (and known goods / unit words) are rendered from the central dictionary in the viewer's
 * language; codes, numbers, dates and names stay exactly as saved. Nothing is re-spelled letter by letter.
 */
const LABEL_RE = /^([A-Za-z][A-Za-z0-9 /#().&'-]{0,40}?):\s*([\s\S]*)$/;

function translateValue(value: string, lang: SupportedLanguage | string): string {
  const v = value.trim();
  if (!v || !/[A-Za-z]/.test(v)) return value;
  const qty = v.match(/^([\d.,]+)\s+(.+)$/);
  if (qty) return `${qty[1]} ${printLabel(qty[2], lang)}`;
  // codes and dates (SO-00000024, DGT-SO24-R1, 29/12/2026) stay as saved
  if (/\d/.test(v) && !/[a-z]/.test(v)) return value;
  const nested = v.match(LABEL_RE);
  if (nested) return `${printLabel(nested[1], lang)}: ${translateValue(nested[2], lang)}`;
  return printLabel(v, lang);
}

function translateSegment(segment: string, lang: SupportedLanguage | string): string {
  const m = segment.match(LABEL_RE);
  if (!m) return translateValue(segment, lang);
  return `${printLabel(m[1].trim(), lang)}: ${translateValue(m[2], lang)}`;
}

export function translateNarrationText(text: string | null | undefined, lang: SupportedLanguage | string | null | undefined): string {
  const original = text ?? "";
  if (!original || !lang || lang === "en") return original;
  return original
    .split("\n")
    .map((line) => (line.startsWith("[Audit Trail") ? translateNarrationLine(line, lang) : line.split(" | ").map((s) => translateSegment(s, lang)).join(" | ")))
    .join("\n");
}
