/**
 * Menu position (whole ERP): the main menu on the SIDE (default, as before) or as a TOP menu bar with drop-downs.
 * Stored in public.erp_ui_settings under key "menu_layout" = { position }. Pure helpers here (client + server safe);
 * the database read/write lives in lib/ui/menu-layout.ts.
 */
export type MenuPosition = "side" | "top";
export const MENU_LAYOUT_KEY = "menu_layout";
export const MENU_POSITIONS: readonly MenuPosition[] = ["side", "top"] as const;

export function isMenuPosition(value: unknown): value is MenuPosition {
  return value === "side" || value === "top";
}

/** Anything stored (object, JSON string, null, junk) → a valid position; unknown → "side". */
export function parseMenuLayout(raw: unknown): MenuPosition {
  let v: unknown = raw;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return isMenuPosition(v) ? (v as MenuPosition) : "side";
    }
  }
  if (v && typeof v === "object" && isMenuPosition((v as { position?: unknown }).position)) return (v as { position: MenuPosition }).position;
  return "side";
}

/**
 * Top-bar overflow: given the widths of the groups (in order), the available width and the width of the "More" button,
 * how many groups stay visible in the bar? The rest go into the "More" drop-down. When everything fits, no "More" is needed.
 */
export function fitMenuGroups(widths: number[], available: number, moreWidth: number): number {
  const total = widths.reduce((a, b) => a + b, 0);
  if (total <= available) return widths.length;
  let used = 0;
  let n = 0;
  for (const w of widths) {
    if (used + w + moreWidth > available) break;
    used += w;
    n++;
  }
  return n;
}
