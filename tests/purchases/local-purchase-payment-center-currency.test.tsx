import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/erp/purchases/local-purchase/[id]/payment-statement/route";
import LocalPurchasePaymentPage from "@/app/dashboard/purchase/local-purchase/[id]/payment/page";
import { printStore } from "@/lib/store/print-store";
import { translateHeader } from "@/lib/i18n/table-headers";
import { generateReportHtml } from "@/lib/reports/erp-report-template-builder";
import { buildLocalPurchasePaymentStatementHtml } from "@/lib/reports/local-purchase-payment-statement-sheet";
import type { LocalPurchasePaymentStatementData } from "@/lib/purchases/local-purchase-payment-statement";

const id = "31f308ab-8cae-43b3-bb79-80f3ba694441";
const credit = {
  id, purchase_currency: "USD", local_currency: "AED", purchase_cost: 1000, final_cost: 3670, exchange_rate: 3.67,
  remaining_balance: 3670, payment_mode: "Credit", has_payment_rows: true,
  goods_name: "Synthetic goods only", roznamcha_entry_id: "qa-linked-booking",
  purchase_account_no: "TEST-DR", sales_account_no: "TEST-CR",
};
const verified = {
  id: "verified-usd", amount: 250, currency_code: "USD", kind: "credit", status: "posted",
  posted_to_journal: true, roznamcha_entry_id: "qa-serial", debit_ledger_id: "qa-dr", credit_ledger_id: "qa-cr",
};
const state = vi.hoisted(() => ({ bill: {} as Record<string, unknown>, paymentRows: [] as Record<string, unknown>[], sqlReads: 0, writes: 0 }));
vi.mock("@/lib/auth/session", () => ({ requireErpSession: async () => ({ permissions: ["purchases:read"] }), getCurrentErpSession: async () => ({ fullName: "Synthetic reviewer" }) }));
vi.mock("@/lib/api/scope-middleware", () => ({ authorizeApiScope: vi.fn() }));
vi.mock("@/lib/i18n/server", () => ({ getRequestLanguage: () => "en" }));
vi.mock("@/lib/i18n/localize-records", () => ({ localizeRecordNames: async (records: unknown[]) => records }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/lib/db/local-postgres", () => ({
  withLocalPg: (fn: (sql: (parts: TemplateStringsArray) => Promise<unknown[]>) => unknown) => fn(async (parts) => {
    const q = parts.join("?");
    if (!/^\s*select\s/i.test(q)) throw new Error("Synthetic DB stub denies writes");
    state.sqlReads++;
    if (q.includes("from public.local_purchases")) return [state.bill];
    if (q.includes("from public.purchase_order_payments p\n")) return state.paymentRows;
    if (q.includes("from public.roznamcha_lines")) return [
      { payment_entry_type: "debit", debit: 3670, credit: 0, currency: "AED" },
      { payment_entry_type: "credit", debit: 0, credit: 3670, currency: "AED" },
    ];
    if (q.includes("from public.ledgers where code")) return [{ id: "supplier-ledger" }];
    return [];
  }),
}));
async function statement() {
  const route = await GET(new NextRequest(`http://fixture.invalid/stub?lang=en`), { params: Promise.resolve({ id }) });
  expect(route.status).toBe(200);
  return (await route.json()).data as LocalPurchasePaymentStatementData;
}

describe("Local Purchase Payment Center synthetic read-only route and statement sheet", () => {
  beforeEach(() => {
    state.bill = { ...credit };
    state.paymentRows = [verified];
    state.sqlReads = 0;
    state.writes = 0;
    vi.stubGlobal("React", React);
  });
  afterEach(() => { cleanup(); printStore.closePrint(); vi.unstubAllGlobals(); });

  it("shows USD 1,000 original, USD 250 verified linked, USD 750 linked balance, and final AED 3,670", async () => {
    const d = await statement();
    expect(d.statement).toMatchObject({ total: 1000, paid: 250, balance: 750, progress: 25 });
    expect([d.statement.rows[0].credit, d.goods[0].amount, d.paymentEntryLimit]).toEqual([1000, 1000, 750]);
    expect(d.bookingPosting).toEqual({ amount: 3670, currency: "AED" });
    expect(d.currency).toEqual({ purchase: "USD", local: "AED", purchaseCost: 1000, finalCost: 3670, rate: 3.67 });
    const html = buildLocalPurchasePaymentStatementHtml(d);
    expect(html.match(/3,670\.00 AED/g)).toHaveLength(2); // Saved final and linked voucher, not an inferred statement posting
    expect(html).toContain("750.00 USD");
    expect(html).not.toMatch(/3,670\.00 USD|3,420\.00 USD/);

    const seen: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      seen.push(url);
      if (init?.method && init.method !== "GET") { state.writes++; throw Error("Synthetic test denies writes"); }
      return new Response(JSON.stringify({ data: d }));
    });
    render(await LocalPurchasePaymentPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({ mode: "entry" }) }));
    expect((await screen.findByTestId("lpp-linked-balance")).textContent).toBe("750.00 USD");
    expect(within(screen.getByTestId("lpp-currency")).getByText("3,670.00 AED")).toBeTruthy();
    expect(screen.getByTestId("lpp-page").getAttribute("data-mode")).toBe("view");
    expect(screen.getByTestId("lpp-read-only").textContent).toContain("New payment entry is unavailable here until payment history is reconciled.");
    expect(screen.getByTestId("lpp-read-only").textContent).toContain("Payment history may be incomplete. Settlement not verified.");
    expect(screen.queryByTestId("lpp-go-entry")).toBeNull();
    expect(screen.queryByTestId("lpp-new-payment")).toBeNull();
    expect(screen.queryByTestId("lpp-payment-limit")).toBeNull();
    expect(screen.queryByTestId("lpp-save")).toBeNull();
    fireEvent.click(screen.getByTestId("lpp-print"));
    expect(printStore.getState().htmlContent).toContain("Payment history may be incomplete. Settlement not verified.");
    expect(seen).toEqual([`/api/erp/purchases/local-purchase/${id}/payment-statement?lang=en`]);
    expect(state.writes).toBe(0);
  });

  it("A4 notes incomplete payment history in five languages, never claims settled or verified posting", async () => {
    state.paymentRows = [{ ...verified, amount: 1000 }];
    const d = await statement();
    expect(d.statement.settled).toBe(true); // internal linked-only calculation must not be exposed as settlement
    for (const lang of ["en", "ur", "ar", "fa", "ps"] as const) {
      const html = buildLocalPurchasePaymentStatementHtml(d, { lang });
      const doc = new DOMParser().parseFromString(html, "text/html");
      const text = doc.body.textContent ?? "";
      expect(doc.documentElement.dir).toBe(lang === "en" ? "ltr" : "rtl");
      for (const key of ["Bill Amount", "Verified Linked Payments", "Balance from Linked Payments", "Payment history may be incomplete. Settlement not verified."]) {
        const label = translateHeader(lang, key);
        expect(text.toLocaleLowerCase()).toContain(label.toLocaleLowerCase());
        if (lang !== "en") expect(label).not.toBe(key);
      }
      expect(text).not.toMatch(/Final Settlement|Not Settled|Double-entry transaction postings verified|PAID %|OUTSTANDING/);
      expect(doc.querySelector(".sheet-footer")?.textContent).toContain(translateHeader(lang, "Payment history may be incomplete. Settlement not verified."));
    }
  });

  it("opts the linked statement, but not ordinary report callers, into multi-section preview and neutral share copy", async () => {
    const d = await statement();
    for (const lang of ["en", "ur", "ar", "fa", "ps"] as const) {
      const html = buildLocalPurchasePaymentStatementHtml(d, { lang });
      const doc = new DOMParser().parseFromString(html, "text/html");
      expect(doc.documentElement.getAttribute("data-erp-paginate")).toBe("true");
      expect(doc.documentElement.getAttribute("data-erp-linked-payment-statement")).toBe("true");
      expect(doc.querySelector("#__frag .lps-history-notice")).toBeTruthy();
      expect(html).toContain(translateHeader(lang, "Download and attach the PDF yourself if needed."));
      expect(html).not.toMatch(/Please find attached official|attached the verified ERP report|attached above/);
      const ordinary = generateReportHtml({ title: "Ordinary ERP report", orientation: "portrait", mainTableHtml: "<table></table>", lang });
      expect(ordinary).not.toContain("data-erp-linked-payment-statement");
      expect(ordinary).not.toContain("data-erp-paginate");
      expect(ordinary).toContain("Please find attached official A4 ERP report");
    }
  });

  it("does not subtract missing, lower-case, foreign, unverified or booking currencies from the ledger or cap", async () => {
    state.paymentRows = [verified,
      { ...verified, id: "missing", amount: 42, currency_code: null },
      { ...verified, id: "lower", amount: 43, currency_code: "usd" },
      { ...verified, id: "other", amount: 44, currency_code: "AED" },
      { ...verified, id: "unverified", amount: 45, posted_to_journal: false },
      { ...verified, id: "booking", amount: 46, kind: "booking" },
    ];
    const d = await statement();
    expect([d.statement.paid, d.statement.balance, d.statement.uncountedCount, d.paymentEntryLimit]).toEqual([250, 750, 5, 750]);
  });

  it("keeps the ledger statement distinct from a lower server cap (including zero)", async () => {
    state.bill = { ...credit, remaining_balance: 0 };
    const d = await statement();
    expect([d.statement.balance, d.statement.settled, d.paymentEntryLimit]).toEqual([750, false, 0]);
    state.bill = { ...credit, remaining_balance: 300 };
    expect((await statement()).paymentEntryLimit).toBe(300);
  });

  it("doesn't convert a known same-currency statement using stale AED metadata or guess missing FX", async () => {
    state.bill = { ...credit, local_currency: "USD", final_cost: 1050 };
    const d = await statement();
    expect([d.statement.total, d.statement.balance]).toEqual([1050, 800]);
    expect(d.paymentEntryLimit).toBe(36.10); // unchanged server calculation, advisory only
    state.bill = { ...credit, exchange_rate: null };
    const unknown = await statement();
    expect([unknown.statement.total, unknown.statement.balance, unknown.paymentEntryLimit]).toEqual([null, null, null]);
  });
});
