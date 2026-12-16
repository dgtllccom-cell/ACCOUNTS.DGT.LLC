import type { PrintOptions, PrintOrientation } from "./types";

/** Width and height in millimetres, upright. `roll` = the height follows the content (till rolls). */
export type Paper = { id: string; name: string; w: number; h: number; group: "iso" | "us" | "envelope" | "label" | "roll" | "card"; roll?: boolean };

export const PAPERS: readonly Paper[] = [
  { id: "a3", name: "A3", w: 297, h: 420, group: "iso" },
  { id: "a4", name: "A4", w: 210, h: 297, group: "iso" },
  { id: "a5", name: "A5", w: 148, h: 210, group: "iso" },
  { id: "a6", name: "A6", w: 105, h: 148, group: "iso" },
  { id: "b4", name: "B4", w: 250, h: 353, group: "iso" },
  { id: "b5", name: "B5", w: 176, h: 250, group: "iso" },
  { id: "letter", name: "Letter", w: 215.9, h: 279.4, group: "us" },
  { id: "legal", name: "Legal", w: 215.9, h: 355.6, group: "us" },
  { id: "tabloid", name: "Tabloid", w: 279.4, h: 431.8, group: "us" },
  { id: "half-letter", name: "Half Letter", w: 139.7, h: 215.9, group: "us" },
  { id: "executive", name: "Executive", w: 184.2, h: 266.7, group: "us" },
  { id: "dl", name: "Envelope DL", w: 110, h: 220, group: "envelope" },
  { id: "c5", name: "Envelope C5", w: 162, h: 229, group: "envelope" },
  { id: "label-100x150", name: "Label 100 × 150", w: 100, h: 150, group: "label" },
  { id: "label-100x100", name: "Label 100 × 100", w: 100, h: 100, group: "label" },
  { id: "label-50x100", name: "Label 100 × 50", w: 50, h: 100, group: "label" },
  { id: "label-40x60", name: "Label 60 × 40", w: 40, h: 60, group: "label" },
  { id: "label-25x50", name: "Label 50 × 25", w: 25, h: 50, group: "label" },
  { id: "roll-80", name: "Thermal 80 mm", w: 80, h: 200, group: "roll", roll: true },
  { id: "roll-58", name: "Thermal 58 mm", w: 58, h: 180, group: "roll", roll: true },
  { id: "card", name: "Card 85.6 × 54", w: 54, h: 85.6, group: "card" },
];

export const CUSTOM_PAPER = "custom";
export const MIN_MM = 20;
export const MAX_MM = 1200;

const clampMm = (value: unknown, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(MAX_MM, Math.max(MIN_MM, n)) : fallback;
};

/** The sheet as it leaves the printer. Custom sizes are used exactly as typed, then turned if landscape is chosen. */
export function sheetSize(options: Pick<PrintOptions, "paper" | "orientation" | "customWidthMm" | "customHeightMm">): { w: number; h: number; roll: boolean } {
  const paper = PAPERS.find((p) => p.id === options.paper);
  if (paper?.roll) return { w: paper.w, h: paper.h, roll: true };
  const a = paper ? paper.w : clampMm(options.customWidthMm, 210);
  const b = paper ? paper.h : clampMm(options.customHeightMm, 297);
  const short = Math.min(a, b), long = Math.max(a, b);
  return options.orientation === ("landscape" satisfies PrintOrientation) ? { w: long, h: short, roll: false } : { w: short, h: long, roll: false };
}

/** Rows and columns for several labels on one sheet, choosing the split whose cells stay closest to a label's shape. */
export function labelGrid(perSheet: number, sheet: { w: number; h: number }): { cols: number; rows: number } {
  const n = Math.max(1, Math.floor(perSheet) || 1);
  let best = { cols: 1, rows: n }, score = Infinity;
  for (let cols = 1; cols <= n; cols++) {
    if (n % cols) continue;
    const rows = n / cols;
    const s = Math.abs(Math.log(sheet.w / cols / (sheet.h / rows) / 1.6));
    if (s < score) { score = s; best = { cols, rows }; }
  }
  return best;
}
