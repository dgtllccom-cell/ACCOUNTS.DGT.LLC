import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ScannedDraftsStrip } from "@/features/document-intelligence/components/scanned-drafts-strip";
import { DRAFT_PREFILL_KEY } from "@/features/document-intelligence/components/entry-method-selector";

describe("ScannedDraftsStrip", () => {
  it("lists prepared scan drafts in red and opens the form with the draft", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ data: { rows: [{ id: "d1", draft_no: "DID-2026-00002", draft_payload: { supplierName: "DALIAN SUNSHINE", purchaseContractNo: "DSA2025-0908", totalAmount: 565875, purchaseCurrency: "USD" }, line_items: [{ description: "YUNNAN WALNUT KENRELS" }] }] } }) })));
    const onOpen = vi.fn();
    render(<ScannedDraftsStrip targetModule="purchase_orders" lang="en" onOpen={onOpen} />);
    expect(await screen.findByText("DID-2026-00002")).toBeTruthy();
    expect(screen.getByText("USD 565,875.00")).toBeTruthy();
    fireEvent.click(screen.getByTestId("scanned-draft-open"));
    expect(onOpen).toHaveBeenCalled();
    expect(JSON.parse(sessionStorage.getItem(DRAFT_PREFILL_KEY)!)).toMatchObject({ targetModule: "purchase_orders", draftId: "d1", goodsEntries: [{ description: "YUNNAN WALNUT KENRELS" }] });
    vi.unstubAllGlobals();
  });
  it("shows nothing when there are no drafts", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ data: { rows: [] } }) })));
    const { container } = render(<ScannedDraftsStrip targetModule="purchase_orders" lang="en" />);
    await new Promise((r) => setTimeout(r, 10));
    expect(container.innerHTML).toBe("");
    vi.unstubAllGlobals();
  });
});
