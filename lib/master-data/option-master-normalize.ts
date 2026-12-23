/**
 * Canonical normalization for Option Masters (erp_option_masters).
 * Prevents duplicate entries caused by leading/trailing spaces, multiple internal spaces,
 * or capitalization differences (e.g., "  FOB  ", "fob", "Fob" all normalize to the same key).
 */
export function normalizeOptionText(value: unknown): string {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

export function canonicalOptionKey(value: unknown): string {
  return normalizeOptionText(value).toLowerCase();
}
