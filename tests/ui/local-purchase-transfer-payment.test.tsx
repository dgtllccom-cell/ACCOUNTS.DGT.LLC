import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { t } from "@/lib/i18n/ui";

const state = vi.hoisted(() => ({ highlight: "", lang: "en" as any }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.highlight ? `billId=${state.highlight}` : ""),
  // the view and the shared JournalPrintButton call useRouter(); the test only needs the hook to be defined
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, forward: () => {}, refresh: () => {}, prefetch: () => {} }),
}));
const translate = (key: string, fallback: string) => t(state.lang, key, fallback);
vi.mock("@/lib/i18n/use-erp-screen", () => ({ useErpScreen: () => ({ lang: state.lang, isRtl: state.lang !== "en", tGlobal: translate }) }));
import { LocalPurchaseTransferPaymentView } from "@/features/purchases/components/local-purchase-transfer-payment-view";

const bill = (status = "accepted", id = "queued") => ({
  id, status, bill_no: `BILL-${id}`, goods_name: "Walnuts", local_currency: "AED", final_cost: 100,
  numbers: 5, quantity_name: "Bags", purchase_account_no: "DR-1", sales_account_no: "CR-1",
  payment_mode: "Credit", country_id: "AE", country_code: "AE",
  ...(status === "posted" ? { roznamcha_entry_id: "roz-1" } : {}),
});
let records: any[];
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  state.highlight = ""; state.lang = "en";
  records = [bill(), bill("draft", "draft"), bill("posted", "old")];
  fetchMock = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      records[0] = bill("posted");
      return { ok: true, json: async () => ({ ok: true, data: { purchase: records[0] } }) };
    }
    return { ok: true, json: async () => ({ ok: true, data: { purchases: records } }) };
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
// The review modal re-renders its whole bill after each post; under a loaded test run that can take just over
// 5 s (a CI failure at 5294 ms), so the waits after a post allow more time. The assertions are unchanged.
// Role queries use { hidden: true }: the default accessibility check calls getComputedStyle on every element, which is what made
// these tests stall for seconds on a loaded runner (the view itself renders in ~100 ms and makes 2 fetches).
const WAIT = { timeout: 10000 };
const mount = () => render(<LocalPurchaseTransferPaymentView session={{ isSuperAdmin: true }} />);
async function openQueued() {
  state.highlight = "queued";
  mount();
  return await screen.findByRole("dialog", { hidden: true }, WAIT);
}

// each test chains several 5 s waits (WAIT); the whole test needs room for them on a loaded CI runner
describe("Transfer Payment review", { timeout: 20000 }, () => {
  it("reads the actual API envelope and excludes drafts", async () => {
    mount();
    await screen.findByText("BILL-queued", {}, WAIT);
    expect(screen.queryByText("BILL-draft")).toBeNull();
    expect(screen.getByText("BILL-old")).toBeTruthy();
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(0);
  });
  it("opens the transferred bill, requires review, and posts it only once", async () => {
    // Keep the response pending until both clicks have happened, so the test
    // exercises the in-flight lock instead of depending on scheduler timing.
    const originalFetch = fetchMock.getMockImplementation()!;
    let releasePost!: () => void;
    const postGate = new Promise<void>(resolve => { releasePost = resolve; });
    fetchMock.mockImplementation(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") await postGate;
      return originalFetch(url, options);
    });
    const modal = within(await openQueued());
    const post = modal.getByRole("button", { hidden: true, name: "Transfer & Post" }) as HTMLButtonElement;
    expect(post.disabled).toBe(true);
    fireEvent.click(modal.getByRole("checkbox", { hidden: true }));
    expect(post.disabled).toBe(false);
    try {
      fireEvent.click(post);
      fireEvent.click(post);
      expect(fetchMock.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1);
      expect(post.disabled).toBe(true);
    } finally {
      // Flush the asynchronous post + list refresh in React before querying the
      // current dialog; don't hold a stale DOM node across a re-render.
      await act(async () => { releasePost(); await postGate; });
    }
    const updated = within(await screen.findByRole("dialog", { hidden: true }, WAIT));
    await updated.findByText("Posted to Business Roznamcha and Ledgers", {}, WAIT);
    expect(updated.queryByRole("button", { hidden: true, name: "Transfer & Post" })).toBeNull();
    const posts = fetchMock.mock.calls.filter(([, options]) => options?.method === "POST");
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0][1]!.body as string)).toEqual({ purchaseId: "queued", reviewed: true });
  });
  it("keeps a failed post open for retry and does not report success", async () => {
    fetchMock.mockImplementation(async (_url: string, options?: RequestInit) => options?.method === "POST"
      ? { ok: false, json: async () => ({ ok: false, error: { message: "Ledger unavailable" } }) }
      : { ok: true, json: async () => ({ ok: true, data: { purchases: records } }) });
    const modal = within(await openQueued());
    fireEvent.click(modal.getByRole("checkbox", { hidden: true }));
    fireEvent.click(modal.getByRole("button", { hidden: true, name: "Transfer & Post" }));
    expect(await modal.findByRole("alert", { hidden: true }, { timeout: 25000 })).toHaveProperty("textContent", "Ledger unavailable");
    await waitFor(() => expect((modal.getByRole("button", { hidden: true, name: "Transfer & Post" }) as HTMLButtonElement).disabled).toBe(false), WAIT);
   }, 30000);
  it("does not offer financial posting for a historical posted bill", async () => {
    state.highlight = "old"; mount();
    const modal = within(await screen.findByRole("dialog", { hidden: true }, WAIT));
    expect(modal.queryByRole("checkbox", { hidden: true })).toBeNull();
    expect(modal.getByText("Posted to Business Roznamcha and Ledgers")).toBeTruthy();
  });
  for (const lang of ["en", "ur", "ar", "fa", "ps"]) it(`renders review controls in ${lang} with its direction`, async () => {
    state.lang = lang;
    const modalElement = await openQueued();
    expect(within(modalElement).getByRole("button", { hidden: true, name: t(lang as any, "lp.queue_post", "Transfer & Post") })).toBeTruthy();
    expect(document.querySelector(`[dir="${lang === "en" ? "ltr" : "rtl"}"]`)).toBeTruthy();
  });
});
