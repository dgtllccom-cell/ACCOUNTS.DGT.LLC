import { withPaperFonts } from "@/lib/print-templates/paper-fonts";

/**
 * The Damaan Business Group seal (owner 25-Dec-2026): it stands faint in the centre of every printed form and template
 * in the whole system, on every page. Each branch still prints its own company name and logo at the top; the seal is
 * the group's mark and is the same everywhere.
 */
export const GROUP_SEAL_URL = "/images/damaan-business-group-seal.svg";

/** A page that already draws the seal (or the group's older watermark) is left as it is, so it never prints twice. */
export const hasGroupSeal = (html: string): boolean =>
  html.includes('class="watermark"') || html.includes("grp-watermark") || html.includes("data-dgt-seal");

/** Every paper passes here: its letters are the owner's chosen fonts, and the seal is drawn once. The same document with the seal fixed in the centre of each page (a fixed element repeats on every printed page). */
export function withGroupSeal(source: string): string {
  const html = withPaperFonts(source);
  if (!html || hasGroupSeal(html)) return html;
  const css = `<style data-dgt-seal>.grp-watermark{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);width:115mm;max-width:78vw;opacity:.1;pointer-events:none;z-index:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}</style>`;
  const img = `<img class="grp-watermark" src="${GROUP_SEAL_URL}" alt="" aria-hidden="true" />`;
  const withCss = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, () => `${css}</head>`) : css + html;
  return /<body[^>]*>/i.test(withCss) ? withCss.replace(/<body([^>]*)>/i, (m) => `${m}${img}`) : withCss + img;
}
