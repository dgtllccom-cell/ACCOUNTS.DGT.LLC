/**
 * A report written (or translated) as one long paragraph with inline numbered points — "… text. 2. Next … 3. …" — is put
 * back on separate lines so it reads as a list (owner 31-Dec-2026: the Urdu loading report showed as one block).
 * Text that already has its points on their own lines is left as it is. Dates (31-12-2026), decimals (10.25) and
 * amounts (2,500) are never split: a point marker is 1–2 digits, then "." or ")", then a space, after a space.
 */
const INLINE_POINT = /([^\n])[ \t]+(?=\d{1,2}[.)][ \t])/g;

export function splitReportPoints(text: string | null | undefined): string {
  const s = String(text ?? "");
  const inline = s.match(INLINE_POINT)?.length ?? 0;
  if (inline < 2) return s;
  return s.replace(INLINE_POINT, "$1\n");
}
