/** The looks (names: printdoc.d_* in the dictionary). A design never changes words or figures, only colour, lines, type and where the heading sits. */

export type PrintDesignHead = "split" | "center" | "band" | "strip" | "boxed";
export type PrintDesign = {
  id: string;
  head: PrintDesignHead;
  accent: string;
  /** the sheet's own light colour; white when left out */
  page?: string;
  css: string;
};

/** Coloured boxes and a solid table heading, shared by the stronger designs. */
const BOXES = ".tb th{background:var(--ac);color:var(--on)}.tb td{background:#fff;border-bottom:1px solid var(--line)}.tb tbody tr:nth-child(even) td{background:var(--tint)}.pty{background:#fff;border:1px solid var(--line);border-top:3px solid var(--ac);border-radius:4px}.pty b,.lb{color:var(--ac)}.fd{background:var(--tint);border-radius:4px;padding:.6em .8em}.tot{background:#fff}.tot .strong td{background:var(--ac);color:var(--on)}";
const vivid = (band: string, edge: string) => `.hd{background:${band};color:#fff;border-bottom:4px solid ${edge};border-radius:4px}.hd .ti{color:#fff}${BOXES}`;

export const PRINT_DESIGNS: readonly PrintDesign[] = [
  { id: "classic", head: "split", accent: "#1f2937",
    css: ".hd{border-bottom:3px double var(--ac)}.tb th{border-top:1.5px solid var(--ac);border-bottom:1.5px solid var(--ac);color:var(--ac)}.tb td{border-bottom:1px solid #d1d5db}" },
  { id: "modern", head: "split", accent: "#1d4ed8",
    css: ".hd{border-bottom:2px solid var(--ac)}.ti{color:var(--ac)}.tb th{background:var(--ac);color:var(--on)}.tb td{border-bottom:1px solid #dbe3ee}.tb tbody tr:nth-child(even) td{background:var(--tint)}" },
  { id: "black-gold", head: "band", accent: "#9a6a12",
    css: ".hd{background:#211d1a;color:#fff;border-bottom:5px solid #d9a441}.hd .ti{color:#e9bd68}.tb th{background:#211d1a;color:#fff}.tb td{border-bottom:1px solid #ddd5c8}.tot .strong{background:#f8eed9}" },
  { id: "minimal", head: "split", accent: "#111827",
    css: ".hd{padding-bottom:0}.ti{font-weight:500;font-size:2em}.tb th{color:#4b5563;font-weight:500;border-bottom:1px solid #111827}.tb td{border-bottom:1px solid #eceef1}.pty{border:0;padding:0}" },
  { id: "boxed", head: "boxed", accent: "#111827",
    css: ".hd{border:1.5px solid var(--ac);padding:.8em}.tb{border:1.5px solid var(--ac)}.tb th,.tb td{border:1px solid #6b7280}.tb th{background:#eef0f2}.pty,.fd{border:1px solid #6b7280}.fd>div{border:1px solid #b6bbc2}.fd{gap:0;padding:0}.fd>div{padding:.45em .6em}" },
  { id: "elegant", head: "center", accent: "#6b2138",
    css: ".hd{border-bottom:1px solid var(--ac)}.ti,.co b{color:var(--ac)}.ltr .ti,.ltr .co b{font-family:Georgia,'Times New Roman',serif}.tb th{border-bottom:2px solid var(--ac);color:var(--ac)}.tb td{border-bottom:1px dotted #a8a0a3}" },
  { id: "strip", head: "strip", accent: "#115e59",
    css: ".sh::before{content:'';position:absolute;inset-block:0;inset-inline-start:0;width:var(--strip);background:var(--ac)}.ti{color:var(--ac)}.tb th{background:var(--tint);color:var(--ac);border-bottom:2px solid var(--ac)}.tb td{border-bottom:1px solid #d5e2e1}" },
  { id: "corporate", head: "band", accent: "#1e3a5f",
    css: ".hd{background:var(--ac);color:var(--on)}.hd .ti{color:var(--on)}.tb th{background:var(--tint);color:var(--ac);border-bottom:2px solid var(--ac)}.tb td{border-bottom:1px solid #d9dee5}.tot .strong{background:var(--ac);color:var(--on)}" },
  { id: "compact", head: "split", accent: "#374151",
    css: ".in{font-size:.88em}.bl{margin-bottom:.7em}.hd{border-bottom:1px solid var(--ac);padding-bottom:.4em}.tb th,.tb td{padding:.22em .45em}.tb th{background:#eceff2}.tb td{border-bottom:1px solid #dfe3e7}.lg{height:3.4em}" },
  { id: "ink-saver", head: "split", accent: "#000000",
    css: ".hd{border-bottom:1px solid #000}.tb th{border-bottom:1px solid #000}.tb td{border-bottom:1px solid #999}.lg,.stp{filter:grayscale(1)}.pty,.fd{border-color:#999}" },
  { id: "royal", head: "band", accent: "#1e3a8a", page: "#f5f8ff", css: vivid("linear-gradient(100deg,#172554,#2563eb)", "#fbbf24") },
  { id: "emerald", head: "band", accent: "#047857", page: "#f3fbf7", css: vivid("linear-gradient(100deg,#064e3b,#059669)", "#fcd34d") },
  { id: "sunrise", head: "band", accent: "#b45309", page: "#fffaf1", css: vivid("linear-gradient(100deg,#7c2d12,#c2570c)", "#fde68a") },
  { id: "violet", head: "band", accent: "#6d28d9", page: "#faf7ff", css: vivid("linear-gradient(100deg,#3b0764,#7c3aed)", "#f0abfc") },
  { id: "ocean", head: "strip", accent: "#0e7490", page: "#f2fbfd", css: `.sh::before{content:'';position:absolute;inset-block:0;inset-inline-start:0;width:var(--strip);background:var(--ac)}.hd{border-bottom:3px solid var(--ac)}.ti,.co b{color:var(--ac)}${BOXES}` },
  { id: "ruby", head: "center", accent: "#9f1239", page: "#fff7f8", css: `.hd{border-bottom:3px double var(--ac)}.ti,.co b{color:var(--ac)}${BOXES}` },
];

export function findDesign(id: string): PrintDesign {
  return PRINT_DESIGNS.find((d) => d.id === id) ?? PRINT_DESIGNS[0];
}

/** Light sheet colours to choose from; text stays easy to read on every one of them. */
export const PAGE_COLOURS = ["#ffffff", "#f5f8ff", "#f3fbf7", "#fffaf1", "#faf7ff", "#f2fbfd", "#fff7f8", "#f6f5f1"] as const;

export const isHexColour = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** White or black text, whichever reads better on the colour. */
export function textOn(hex: string): "#ffffff" | "#000000" {
  const [r, g, b] = channels(hex).map((c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? "#ffffff" : "#000000";
}

/** The colour mixed into white, for light table rows. */
export function tintOf(hex: string, part = 0.09): string {
  return "#" + channels(hex).map((c) => Math.round(255 - (255 - c) * part).toString(16).padStart(2, "0")).join("");
}
