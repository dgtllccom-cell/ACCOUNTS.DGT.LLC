/**
 * The letters of every printed paper, chosen by the owner on 29-Dec-2026 and the same as on screen (app/fonts/erp-fonts.ts):
 *   Urdu → Beaconhouse Nastaliq (the lettering Pakistani banks use), Pashto → Estedad, Arabic → Almarai, Persian → Vazirmatn.
 * An English paper that holds an Urdu or Pashto name draws it in Estedad, which has every letter of the four languages.
 *
 * Each report keeps its own CSS: here one face, DgtScript, is put first in every font list of the document. It covers only
 * Arabic-script letters, so Latin words and figures stay in the face the report was designed with.
 */
const RANGE = "U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0898-08E1,U+08E3-08FF,U+200C-200E,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC";
type Face = { file: string; weight: string; adjust?: string };
/** Nastaliq letters are small for their size; the larger draw keeps 8pt table cells readable. */
const FACES: Record<string, Face[]> = {
  ur: [{ file: "beaconhouse-nastaliq.woff2", weight: "400", adjust: "128%" }],
  ps: [{ file: "estedad-arabic-wght-normal.woff2", weight: "100 900" }],
  ar: [{ file: "almarai-arabic-400-normal.woff2", weight: "400" }, { file: "almarai-arabic-700-normal.woff2", weight: "700" }],
  fa: [{ file: "vazirmatn-arabic-wght-normal.woff2", weight: "100 900" }],
};
const MARK = "data-dgt-fonts";
/** Google's copies of the earlier faces are no longer read. */
const OLD_FACES = /(?:&amp;|&|\?)family=Noto\+(?:Naskh\+Arabic|Nastaliq\+Urdu|Sans\+Arabic)(?::[\w@;.,]*)?/g;

/** DgtScript goes first in each font list; `inherit`, variables and @font-face blocks stay as they are. */
const inCss = (css: string): string => css
  .replace(/(@font-face\s*\{[^}]*\})|(font-family\s*:\s*)(?!inherit|initial|unset|var\(|DgtScript)/gi, (all, face, name) => face ?? `${name}DgtScript,`)
  .replace(/(\bfont\s*:\s*(?:[\w.%-]+\s+)*?[\d.]+(?:pt|px|mm|cm|rem|em|%)(?:\s*\/\s*[\d.]+(?:pt|px|mm|em|%)?)?\s+)(?!inherit|var\(|DgtScript)(?=["'\w-])/gi, "$1DgtScript,");

export function withPaperFonts(html: string): string {
  if (!html || html.includes(MARK)) return html;
  const lang = /<html[^>]*\slang=["']?([a-z]{2})/i.exec(html)?.[1]?.toLowerCase() ?? "en";
  // a paper opened in a window of its own has no address to start from, so the address is written in full
  const base = typeof window === "undefined" || !/^https?:/.test(window.location?.origin ?? "") ? "" : window.location.origin;
  const faces = (FACES[lang] ?? FACES.ps).map((f) => `@font-face{font-family:DgtScript;font-weight:${f.weight};font-display:block;src:url(${base}/fonts/${f.file}) format("woff2");${f.adjust ? `size-adjust:${f.adjust};` : ""}unicode-range:${RANGE}}`).join("");
  const style = `<style ${MARK}>${faces}${lang === "ur" ? "html{word-spacing:.08em}" : ""}</style>`;
  const out = html
    .replace(OLD_FACES, (m) => (m.startsWith("?") ? "?" : "")).replace(/css2\?(?:&amp;|&)/g, "css2?")
    .replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, a, css, z) => a + inCss(css) + z)
    .replace(/(\sstyle=")([^"]*)(")/gi, (_, a, css, z) => a + inCss(css) + z);
  return /<\/head>/i.test(out) ? out.replace(/<\/head>/i, () => `${style}</head>`) : style + out;
}
