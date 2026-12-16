import type { PrintDesign } from "@/lib/print-templates/designs";

/** A small drawing of where a design puts its heading and lines. */
export function DesignSketch({ design }: { design: PrintDesign }) {
  const gold = design.id === "black-gold";
  const a = gold ? "#211d1a" : design.accent;
  const centre = design.head === "center";
  return (
    <svg viewBox="0 0 54 72" aria-hidden="true">
      {design.page && <rect width="54" height="72" fill={design.page} />}
      {design.head === "band" && <><rect width="54" height="17" fill={a} />{gold && <rect y="17" width="54" height="2" fill="#d9a441" />}</>}
      {design.head === "strip" && <rect width="4" height="72" fill={a} />}
      {design.head === "boxed" && <rect x="6" y="5" width="42" height="13" fill="none" stroke={a} />}
      {design.head === "split" && <rect x="7" y="17" width="40" height={design.id === "modern" ? 1.6 : 0.8} fill={a} />}
      {centre && <rect x="10" y="19" width="34" height=".8" fill={a} />}
      <rect x={centre ? 18 : 9} y="8" width="18" height="3.4" fill={design.head === "band" ? "#fff" : a} />
      <rect x={centre ? 14 : 9} y="13" width="26" height="1.4" fill={design.head === "band" ? "#fff" : "#9ca3af"} />
      <rect x="9" y="27" width="37" height="5" fill={design.page || ["modern", "black-gold"].includes(design.id) ? a : "#e3e7eb"} />
      {Array.from({ length: design.id === "compact" ? 8 : 5 }, (_, i) => <rect key={i} x="9" y={(design.id === "compact" ? 35 : 37) + i * (design.id === "compact" ? 3.4 : 5)} width="37" height={design.head === "boxed" ? 1 : 0.7} fill="#9ca3af" />)}
      <rect x="31" y="64" width="15" height="2.4" fill={a} />
    </svg>
  );
}
