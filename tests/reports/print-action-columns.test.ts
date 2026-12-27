// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { actionHeaderLabels, isActionHeaderLabel, printDomFragmentViaModal, removeActionColumns } from "@/lib/reports/print-dom-fragment";
import { printStore } from "@/lib/store/print-store";
import { t } from "@/lib/i18n/ui";

function table(html: string): HTMLTableElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host.querySelector("table") as HTMLTableElement;
}
const heads = (tb: HTMLTableElement) => Array.from(tb.tHead!.rows[tb.tHead!.rows.length - 1].cells).map((c) => c.textContent?.trim());
const firstRow = (tb: HTMLTableElement) => Array.from(tb.tBodies[0].rows[0].cells).map((c) => c.textContent?.trim());

describe("print: Actions column strip is language-independent", () => {
  afterEach(() => { document.body.innerHTML = ""; vi.restoreAllMocks(); });

  it("knows the translated Actions heading in all five languages", () => {
    const labels = actionHeaderLabels();
    for (const lang of ["en", "ur", "ar", "fa", "ps"]) {
      expect(isActionHeaderLabel(t(lang, "common.actions", "Actions"))).toBe(true);
      expect(isActionHeaderLabel(t(lang, "pa.actions", "Actions"))).toBe(true);
    }
    expect(labels.size).toBeGreaterThan(5);
    expect(isActionHeaderLabel("Amount")).toBe(false);
    expect(isActionHeaderLabel("")).toBe(false);
  });

  it.each(["en", "ur", "ar", "fa", "ps"])("drops a translated Actions column (%s) with its row cells", (lang) => {
    const label = t(lang, "common.actions", "Actions");
    const tb = table(`<table><thead><tr><th>No</th><th>Amount</th><th>${label}</th></tr></thead>
      <tbody><tr><td>B-1</td><td>100</td><td><button>✎</button><button>View</button></td></tr></tbody></table>`);
    removeActionColumns(tb);
    expect(heads(tb)).toEqual(["No", "Amount"]);
    expect(firstRow(tb)).toEqual(["B-1", "100"]);
  });

  it("drops a column marked data-print-hide whatever its heading says", () => {
    const tb = table(`<table><thead><tr><th>No</th><th data-print-hide>عمل</th><th>Qty</th></tr></thead>
      <tbody><tr><td>1</td><td><a href="#">open</a></td><td>5</td></tr></tbody></table>`);
    removeActionColumns(tb);
    expect(heads(tb)).toEqual(["No", "Qty"]);
    expect(firstRow(tb)).toEqual(["1", "5"]);
  });

  it("drops a column whose body cells are marked, keeping the other columns aligned", () => {
    const tb = table(`<table><thead><tr><th>No</th><th>کارروائی</th><th>Qty</th></tr></thead>
      <tbody><tr><td>1</td><td data-row-actions><button>x</button></td><td>5</td></tr></tbody></table>`);
    removeActionColumns(tb);
    expect(heads(tb)).toEqual(["No", "Qty"]);
  });

  it("drops an icon-only button column under any heading", () => {
    const tb = table(`<table><thead><tr><th>No</th><th>⋯</th></tr></thead>
      <tbody><tr><td>1</td><td><button aria-label="edit"><svg></svg></button></td></tr><tr><td>2</td><td><button><svg></svg></button></td></tr></tbody></table>`);
    removeActionColumns(tb);
    expect(heads(tb)).toEqual(["No"]);
  });

  it("keeps an audit-trail Action column that holds data text", () => {
    const tb = table(`<table><thead><tr><th>Date</th><th>Action</th></tr></thead>
      <tbody><tr><td>01-12</td><td>Updated</td></tr></tbody></table>`);
    removeActionColumns(tb);
    expect(heads(tb)).toEqual(["Date", "Action"]);
  });

  it("narrows a group header over the removed column (multi-row header)", () => {
    const label = t("ur", "common.actions", "Actions");
    const tb = table(`<table><thead><tr><th colspan="2">Ref</th><th colspan="2">Other</th></tr><tr><th>No</th><th>Date</th><th>Qty</th><th>${label}</th></tr></thead>
      <tbody><tr><td>1</td><td>d</td><td>5</td><td><button>x</button></td></tr></tbody></table>`);
    removeActionColumns(tb);
    expect(tb.tHead!.rows[0].cells[1].colSpan).toBe(1);
    expect(heads(tb)).toEqual(["No", "Date", "Qty"]);
  });

  it("strips the Urdu Actions column in a full page print and puts the page title on the paper", () => {
    const open = vi.spyOn(printStore, "openPrint").mockImplementation(() => undefined as never);
    const label = t("ur", "common.actions", "Actions");
    document.body.innerHTML = `<main id="m"><table><thead><tr><th>بل</th><th>${label}</th></tr></thead><tbody><tr><td>B-9</td><td><button>✎</button></td></tr></tbody></table></main>`;
    expect(printDomFragmentViaModal("m", "اسٹاک لاٹ لیجر", { lang: "ur", ensureHeading: true })).toBe(true);
    const html = String(open.mock.calls[0][0]);
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("اسٹاک لاٹ لیجر</h1>");
    expect(html).toContain("B-9");
    expect(html).not.toContain(`<th>${label}</th>`);
  });
});
