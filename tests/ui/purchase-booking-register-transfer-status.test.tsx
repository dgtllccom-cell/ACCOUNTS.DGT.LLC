import React from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/lib/i18n/ui";
import { PurchaseBookingGlobalRegisterView } from "@/features/purchases/components/purchase-booking-global-register-view";

const query = new URLSearchParams();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => query }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/features/purchases/components/purchase-order-wizard.jsx", () => ({ PurchaseOrderWizard: () => null }));

/** Synthetic bills. Every one of them ALSO carries the old "it is transferred" metadata, which must NOT decide anything. */
const stale = {
  status: "Completed",
  ledger_posting_status: "posted",
  journalStatus: "Posted",
  is_transferred: true,
  transferred_at: "2026-11-01T00:00:00Z",
  roznamcha_entry_id: "legacy-entry",
  workflow: { isTransferred: true, transferStatus: "transferred" },
};
const bill = (id: string, no: string, transferEvidence: unknown, extra: Record<string, unknown> = {}) => ({
  id, purchase_order_no: no, purchaseBookingOrderNumber: no, systemBillNumber: no, billNumber: no, displayBillNumber: no,
  currency: "AED", finalCurrency: "AED", countryName: "United Arab Emirates", branchName: "Synthetic Branch",
  purchaseDate: "2026-12-01", totalPurchaseAmount: 1000, form_data: { form: { paymentType: "Credit" } },
  ...stale, ...extra, ...(transferEvidence === undefined ? {} : { transferEvidence }),
});

const reports = [
  bill("o-verified", "PB-VERIFIED", { state: "verified", postedAt: "2026-12-01T10:00:00Z" }),
  bill("o-none", "PB-NONE", { state: "none", postedAt: null }),
  bill("o-unverified", "PB-UNVERIFIED", { state: "unverified", postedAt: null }),
  bill("o-missing", "PB-NO-EVIDENCE", undefined),
  bill("o-junk", "PB-JUNK-EVIDENCE", { state: "transferred" }), // anything that is not exactly verified/none is not trusted
];

const stateOf = (billNo: string) => {
  const row = screen.getAllByText(billNo, { exact: false })[0].closest("tr")!;
  const cell = within(row).getByTestId("transfer-status");
  return { state: cell.getAttribute("data-transfer-state"), text: cell.textContent?.trim() };
};

describe("Purchase Booking register: Transferred only after a verified transfer", () => {
  const read = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method && init.method !== "GET") throw new Error("This test denies writes");
    return new Response(JSON.stringify({ ok: true, data: String(url).includes("booking-journal-report") ? { reports } : null }));
  });
  beforeEach(() => { vi.stubGlobal("fetch", read); vi.stubGlobal("React", React); read.mockClear(); });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("shows Transferred ONLY for verified evidence, even though every bill carries 'posted / completed / transferred' metadata", async () => {
    render(<PurchaseBookingGlobalRegisterView session={{ permissions: ["purchase:read"] }} lang="en" />);
    await waitFor(() => expect(screen.getAllByText("PB-VERIFIED", { exact: false }).length).toBeGreaterThan(0));

    expect(stateOf("PB-VERIFIED")).toEqual({ state: "verified", text: "Transferred" });
    expect(stateOf("PB-NONE")).toEqual({ state: "none", text: "No Transfer" });
    expect(stateOf("PB-UNVERIFIED")).toEqual({ state: "unverified", text: "Transfer not verified" });
  });

  it("a bill with no evidence at all (older response / failed lookup) is 'not verified' — never Transferred, never No Transfer", async () => {
    render(<PurchaseBookingGlobalRegisterView session={{ permissions: ["purchase:read"] }} lang="en" />);
    await waitFor(() => expect(screen.getAllByText("PB-NO-EVIDENCE", { exact: false }).length).toBeGreaterThan(0));
    expect(stateOf("PB-NO-EVIDENCE")).toEqual({ state: "unverified", text: "Transfer not verified" });
    expect(stateOf("PB-JUNK-EVIDENCE")).toEqual({ state: "unverified", text: "Transfer not verified" });
  });

  it("exactly one of the five bills reads 'Transferred'", async () => {
    render(<PurchaseBookingGlobalRegisterView session={{ permissions: ["purchase:read"] }} lang="en" />);
    await waitFor(() => expect(screen.getAllByText("PB-VERIFIED", { exact: false }).length).toBeGreaterThan(0));
    const states = screen.getAllByTestId("transfer-status").map((el) => el.textContent?.trim());
    expect(states.filter((t) => t === "Transferred")).toHaveLength(1);
    expect(states).toHaveLength(5);
  });

  it("lists bills awaiting transfer first, then not-verified, and verified transfers last", async () => {
    render(<PurchaseBookingGlobalRegisterView session={{ permissions: ["purchase:read"] }} lang="en" />);
    await waitFor(() => expect(screen.getAllByText("PB-VERIFIED", { exact: false }).length).toBeGreaterThan(0));
    const order = screen.getAllByTestId("transfer-status").map((el) => el.getAttribute("data-transfer-state"));
    expect(order[0]).toBe("none");
    expect(order[order.length - 1]).toBe("verified");
    expect(order.indexOf("unverified")).toBeGreaterThan(order.indexOf("none"));
    expect(order.lastIndexOf("unverified")).toBeLessThan(order.indexOf("verified"));
  });

  // A dictionary KEY must be resolved with t(lang, key). The table-header translator looks up English PHRASES and used to
  // print the literal key ("pb_register.status_transferred") in every language.
  it.each(["en", "ur", "ar", "fa", "ps"] as const)("%s: shows the real translated labels, never a raw translation key", async (lang) => {
    render(<PurchaseBookingGlobalRegisterView session={{ permissions: ["purchase:read"] }} lang={lang} />);
    await waitFor(() => expect(screen.getAllByTestId("transfer-status").length).toBe(5));
    const want = {
      verified: t(lang, "pb_register.status_transferred" as any),
      none: t(lang, "pb_register.status_no_transfer" as any),
      unverified: t(lang, "pb_register.transfer_unverified" as any),
    };
    for (const el of screen.getAllByTestId("transfer-status")) {
      const state = el.getAttribute("data-transfer-state") as keyof typeof want;
      expect(el.textContent?.trim()).toBe(want[state]);
      expect(el.textContent).not.toMatch(/pb_register\./);
    }
    // the three labels are distinct and, outside English, really translated (not the English fallback)
    expect(new Set(Object.values(want)).size).toBe(3);
    if (lang !== "en") for (const v of Object.values(want)) expect(v).not.toBe(t("en", "pb_register.status_transferred" as any));
    expect(document.body.textContent).not.toMatch(/pb_register\./);
  });

  it("only reads: rendering never triggers a transfer or any other write", async () => {
    render(<PurchaseBookingGlobalRegisterView session={{ permissions: ["purchase:read"] }} lang="en" />);
    await waitFor(() => expect(screen.getAllByText("PB-VERIFIED", { exact: false }).length).toBeGreaterThan(0));
    expect(read.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
  });
});
