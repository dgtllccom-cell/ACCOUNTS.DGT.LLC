/**
 * The ERP's UI fonts — self-hosted (no request to Google at runtime), variable weight, `display: swap`, one subset per file.
 *
 *   EN (Latin)    Inter                 (latin + latin-ext)  — tabular figures via `font-variant-numeric`
 *   UR            Beaconhouse Nastaliq  — the lettering Pakistani banks use (owner's choice, 29-Dec-2026)
 *   AR            Almarai
 *   PS            Estedad               — every Pashto letter (ټ ډ ړ ږ ښ ګ ڼ ې ۍ ځ څ); also Arabic-script names on English pages
 *   FA            Vazirmatn
 *
 * Each face carries the unicode-range of its subset, so a browser downloads a file only when the page actually shows a
 * character from it: an English page never fetches the Arabic-script fonts unless an Urdu/Arabic name appears in the data,
 * and an RTL page still draws Latin letters and digits in Inter. Only Inter (the face every page uses) is preloaded.
 *
 * The CSS variables set here (--font-inter, --font-inter-ext, --font-nastaliq, --font-almarai, --font-estedad, --font-vazir) are composed into
 * --font-ui / --font-rtl per language in app/globals.css (`html:lang(..)`), so no component needs a per-language class.
 * Files and licences (SIL OFL 1.1): app/fonts for Inter; public/fonts for the rest, which printed papers read too
 * (lib/print-templates/paper-fonts.ts).
 */
import localFont from "next/font/local";

// next/font needs literal option values, so the unicode-ranges are written inline. The Arabic range has no space and no
// Latin digits: Latin text and digits inside an RTL page fall through to Inter.


export const interLatin = localFont({
  src: "./inter-latin-wght-normal.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  preload: true,
  variable: "--font-inter",
  // no fallback list here: the stacks in globals.css add the system fallbacks AFTER the other faces, otherwise a
  // generic family inside this variable would catch characters before the next face in the stack gets a chance.
  fallback: [],
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" }],
});

export const interLatinExt = localFont({
  src: "./inter-latin-ext-wght-normal.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  preload: false,
  variable: "--font-inter-ext",
  fallback: [],
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF" }],
});

/** Urdu. Its letters are small for their size, so they are drawn larger: 11px labels stay readable. */
export const beaconhouseNastaliq = localFont({
  src: "../../public/fonts/beaconhouse-nastaliq.woff2",
  weight: "400",
  style: "normal",
  display: "swap",
  preload: false,
  variable: "--font-nastaliq",
  fallback: [],
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0898-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC, U+10EFD-10EFF" }, { prop: "size-adjust", value: "128%" }],
});

export const almarai = localFont({
  src: [{ path: "../../public/fonts/almarai-arabic-400-normal.woff2", weight: "400" }, { path: "../../public/fonts/almarai-arabic-700-normal.woff2", weight: "700" }],
  style: "normal",
  display: "swap",
  preload: false,
  variable: "--font-almarai",
  fallback: [],
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0898-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC, U+10EFD-10EFF" }],
});

export const estedad = localFont({
  src: "../../public/fonts/estedad-arabic-wght-normal.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  preload: false,
  variable: "--font-estedad",
  fallback: [],
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0898-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC, U+10EFD-10EFF" }],
});

export const vazirmatn = localFont({
  src: "../../public/fonts/vazirmatn-arabic-wght-normal.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  preload: false,
  variable: "--font-vazir",
  fallback: [],
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0898-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC, U+10EFD-10EFF" }],
});

/** Put on <html>: defines the font-family CSS variables used by app/globals.css. */
export const erpFontVariables = [interLatin, interLatinExt, beaconhouseNastaliq, almarai, estedad, vazirmatn].map((f) => f.variable).join(" ");
