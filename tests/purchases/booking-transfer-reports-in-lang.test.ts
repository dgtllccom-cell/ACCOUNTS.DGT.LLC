import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Owner rule 31-Dec-2026: on the Purchase Booking transfer screen the four reports (and the goods size/brand) read in the
// selected language from the saved trusted translations; the written text is only the fallback.
const src = readFileSync(join(process.cwd(), "features/purchases/components/booking-ledger-transfer-dialog.tsx"), "utf8");

describe("booking transfer screen shows reports in the selected language", () => {
  it("reads row.translations for every report and the goods size / brand", () => {
    expect(src).toContain("(row as any)?.translations?.[field]");
    for (const f of ['inLang("loading_report"', 'inLang("quantity_report"', 'inLang("payment_report"', 'inLang("remarks"', "inLang(`items.${i}.size`", "inLang(`items.${i}.brand`"]) {
      expect(src).toContain(f);
    }
    expect(src).not.toContain('quantity: saved("quantityReport"), payment: saved("paymentReport")');
  });
});
