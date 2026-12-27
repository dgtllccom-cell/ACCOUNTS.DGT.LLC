/**
 * ONE bar per page (owner, 27 Dec 2026): the ERP's strip (Back, view, Actions) is not a second bar above a page's blue bar, it sits inside it.
 * Every blue bar (DemoTopBar) registers its element; the strip then moves its two groups into the first bar on screen, and back to its own
 * place when the page has none. The groups are the same DOM nodes all the time, so a page's buttons that were moved into the strip follow.
 */
const bands = new Set<HTMLElement>();
let place: (() => void) | null = null;

/** Called by a blue bar in a layout effect; the returned function runs before the bar leaves the screen. */
export function registerPageBand(el: HTMLElement): () => void {
  bands.add(el);
  place?.();
  return () => { bands.delete(el); place?.(); };
}
/** Called by the ERP strip. */
export function onPageBandChange(fn: () => void): () => void {
  place = fn;
  return () => { if (place === fn) place = null; };
}
/** The first bar of the page itself: not one in a window, in a page that draws its whole header, or in a hidden tab. */
export function currentPageBand(): HTMLElement | null {
  const usable = [...bands].filter((b) => b.isConnected && !b.closest("[role=dialog], [data-page-chrome], [data-no-page-band]") && !b.closest("[hidden]"));
  return usable.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0] ?? null;
}
