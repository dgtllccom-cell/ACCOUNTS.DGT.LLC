import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { WarehouseCell, rowStockStatus, warehouseText } from "@/features/journal/components/journal-booking-stock-dashboard";
import { t } from "@/lib/i18n/ui";
import type { StockJournalRow } from "@/lib/services/stock-journal-service";
import type { StockStatus } from "@/lib/stock-journal/model";

/**
 * Journal Booking Stock — the Warehouse column carries the Loaded / In transit / At port / In warehouse chip.
 * DISPLAY ONLY: the chip is read from the row (`stockStatus`), the stage and the quantity are never touched.
 */

const LANGS = ["en", "ur", "ar", "fa", "ps"] as const;
const STATUSES: StockStatus[] = ["loaded", "in_transit", "at_port", "in_warehouse"];

const row = (over: Partial<StockJournalRow>) => ({ stage: "transit", warehouseName: null, stockStatus: undefined, ...over }) as StockJournalRow;

describe("rowStockStatus", () => {
  it("uses the status the server sent", () => {
    for (const st of STATUSES) expect(rowStockStatus(row({ stockStatus: st }))).toBe(st);
  });

  it("a transit row without one (older record, Local Purchase) is In transit - what the screen always said", () => {
    expect(rowStockStatus(row({ stage: "transit" }))).toBe("in_transit");
  });

  it("booking / available / sold rows have no chip", () => {
    for (const stage of ["booking", "available", "reserved", "sold"] as const) {
      expect(rowStockStatus(row({ stage }))).toBeNull();
    }
  });
});

describe("WarehouseCell - the chip in the Warehouse column", () => {
  it.each(LANGS)("renders every status in %s from the central dictionary (no hard-coded English)", (lang) => {
    for (const st of STATUSES) {
      const { container, unmount } = render(<WarehouseCell r={row({ stockStatus: st })} lang={lang} />);
      const chip = container.querySelector('[data-testid="sj-stock-status"]');
      expect(chip?.getAttribute("data-status")).toBe(st);
      expect(chip?.textContent).toBe(t(lang, `lent.st_${st}`, ""));
      if (lang !== "en") expect(chip?.textContent).not.toBe(t("en", `lent.st_${st}`, ""));
      unmount();
    }
  });

  it("shows the warehouse name AND the chip once the goods are in a warehouse", () => {
    const { container } = render(<WarehouseCell r={row({ stage: "receiving", warehouseName: "Kabul Central", stockStatus: "in_warehouse" })} lang="en" />);
    expect(container.textContent).toContain("Kabul Central");
    expect(container.querySelector('[data-status="in_warehouse"]')?.textContent).toBe("In warehouse");
  });

  it("a transit row without a warehouse shows only the chip, never a warehouse", () => {
    const { container } = render(<WarehouseCell r={row({ stockStatus: "at_port" })} lang="en" />);
    expect(container.textContent).toBe("At port");
  });

  it("a row with nothing to show says a dash", () => {
    const { container } = render(<WarehouseCell r={row({ stage: "booking" })} lang="en" />);
    expect(container.textContent).toBe("—");
    expect(container.querySelector('[data-testid="sj-stock-status"]')).toBeNull();
  });
});

describe("warehouseText - CSV / print column", () => {
  it("joins the warehouse name and the translated status", () => {
    expect(warehouseText(row({ warehouseName: "Kabul Central", stockStatus: "in_warehouse" }), "en")).toBe("Kabul Central · In warehouse");
    expect(warehouseText(row({ stockStatus: "in_transit" }), "ur")).toBe(t("ur", "lent.st_in_transit", ""));
    expect(warehouseText(row({ stage: "available" }), "en")).toBe("—");
  });
});
