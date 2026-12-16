/** Splits a rendered document into real sheets. Runs on the preview's own document; the same sheets are printed. */

export type PaginateReport = { pages: number; /** something is still larger than its sheet */ overflow: boolean };

const MAX_PAGES = 500;

export function paginateSheets(doc: Document): PaginateReport {
  const html = doc.documentElement;
  const first = doc.querySelector<HTMLElement>(".sh");
  if (!first || html.hasAttribute("data-paged")) return { pages: doc.querySelectorAll(".sh").length, overflow: false };
  html.setAttribute("data-paged", "true");

  if (html.hasAttribute("data-roll")) {
    // a till roll is cut where the text ends
    const mm = Math.ceil(first.getBoundingClientRect().height / (96 / 25.4)) + 2;
    const width = first.style.width || doc.defaultView?.getComputedStyle(first).width || "80mm";
    const style = doc.createElement("style");
    style.textContent = `@page{size:${width} ${mm}mm;margin:0}`;
    doc.head.appendChild(style);
    return { pages: 1, overflow: false };
  }

  if (html.hasAttribute("data-single")) {
    // one label, card or certificate: shrink the text until it fits, never below 60 per cent
    let overflow = false;
    for (const box of Array.from(doc.querySelectorAll<HTMLElement>(".ce, .in"))) {
      const child = box.firstElementChild as HTMLElement | null;
      if (!child) continue;
      let scale = 100;
      const tooBig = () => child.scrollHeight > child.clientHeight + 1 || child.scrollWidth > child.clientWidth + 1 || child.getBoundingClientRect().bottom > box.getBoundingClientRect().bottom + 1;
      while (scale > 60 && tooBig()) { scale -= 4; box.style.fontSize = `${scale}%`; }
      overflow ||= tooBig();
    }
    return { pages: doc.querySelectorAll(".sh").length, overflow };
  }

  const source = first.querySelector<HTMLElement>(".in");
  if (!source) return { pages: 1, overflow: false };
  const blocks = Array.from(source.children) as HTMLElement[];
  source.replaceChildren();
  let sheet = first, box = source, pages = 1, overflow = false;
  const full = () => box.scrollHeight > box.clientHeight + 1;
  const next = () => {
    const clone = first.cloneNode(true) as HTMLElement;
    clone.querySelector(".in")!.replaceChildren();
    sheet.after(clone);
    sheet = clone; box = clone.querySelector<HTMLElement>(".in")!; pages++;
  };

  for (const block of blocks) {
    box.appendChild(block);
    if (block.matches("table.tb")) {
      // a table with many columns gets smaller text instead of losing its right-hand side
      for (let size = 100; size > 60 && block.scrollWidth > box.clientWidth + 1; size -= 5) block.style.fontSize = `${size - 5}%`;
      if (block.scrollWidth > box.clientWidth + 1) overflow = true;
    }
    if (!full() || pages >= MAX_PAGES) continue;
    if (!block.matches("table.tb")) {
      if (box.children.length > 1) { next(); box.appendChild(block); }
      if (full()) overflow = true;
      continue;
    }
    let table = block as HTMLTableElement;
    while (full() && pages < MAX_PAGES) {
      const body = table.tBodies[0];
      const rows = Array.from(body.rows);
      // find how many rows fit, by halves
      let low = 0, high = rows.length;
      rows.forEach((r) => r.remove());
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        body.replaceChildren(...rows.slice(0, mid));
        if (full()) high = mid - 1; else low = mid;
      }
      body.replaceChildren(...rows.slice(0, low));
      const alone = box.children.length === 1;
      if (low === 0 && alone) { body.replaceChildren(rows[0]); low = 1; overflow = true; }
      const rest = table.cloneNode(true) as HTMLTableElement;
      rest.tBodies[0].replaceChildren(...rows.slice(low));
      if (low === 0) table.remove();
      if (!rest.tBodies[0].rows.length) break;
      next(); box.appendChild(rest); table = rest;
    }
  }

  // signatures never stand alone on the last sheet when the block before them can come along
  const sheets = Array.from(doc.querySelectorAll<HTMLElement>(".sh"));
  const last = sheets.at(-1)?.querySelector(".in");
  const before = sheets.at(-2)?.querySelector(".in");
  if (last && before && last.children.length === 1 && last.firstElementChild?.matches(".sg") && before.children.length > 1) {
    const mate = before.lastElementChild!;
    const rows = mate.matches("table.tb") ? Array.from((mate as HTMLTableElement).tBodies[0].rows) : [];
    if (rows.length > 4) {
      // take the last two rows along, under their own heading row
      const tail = mate.cloneNode(true) as HTMLTableElement;
      tail.tBodies[0].replaceChildren(...rows.slice(-2));
      last.prepend(tail);
    } else if (!mate.matches("table, .hd")) last.prepend(mate);
  }

  sheets.forEach((s, i) => {
    const label = s.querySelector<HTMLElement>(".pg");
    if (label) label.textContent = (label.dataset.text ?? "").replace("{n}", String(i + 1)).replace("{m}", String(sheets.length));
  });
  return { pages: sheets.length, overflow };
}
