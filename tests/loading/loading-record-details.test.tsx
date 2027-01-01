// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { readableAccountNo } from "@/lib/accounts/account-ref";
import { billDetailMoney } from "@/lib/purchases/loading-bill-detail";
import { purchaseLoadingRequest } from "@/lib/purchases/purchase-loading-document";

vi.mock("@/lib/hooks/use-erp-scope", async (original) => ({ ...(await original<object>()), useErpScope: () => ({ loading: false, isSuperAdmin: true, roles: ["super_admin"], assignments: [], countryIds: [], countryBranchIds: [], cityBranchIds: [] }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

const PS = "dccd9d37-13d1-40d8-94c6-10a14eb0db16", SA = "fc39b994-432b-408c-bc7f-930dc99d96d4";
const order = {
  id: "o13", purchase_order_no: "AE-001-0013", currency_code: "USD", exchange_rate: 3.675, order_total: 10143000, total_goods_original: 2760000, advance_paid: 552000, order_date: "2026-12-25",
  form_data: { form: { currencyType: "USD", purchaseCurrency: "USD", secondaryCurrency: "AED", paymentCurrency: "AED", exchangeRate: 3.675, operator: "*", advancePercent: 20, paymentType: "Advance Payment", purchaseAccountId: PS, purchaseAccountNo: "ACC-000003",
    purchaseAccountName: "Dubai Purchase and Sales Account", salesAccountId: SA, salesAccountNo: "ACC-000012", salesAccountName: "Haji Asmatullah Abdullah", branchCountry: "United Arab Emirates", branchCurrency: "AED", purchaseDate: "2026-12-25" },
    goodsEntries: [{ goodsName: "Walnut In Shell", qtyNo: 23000, qtyName: "BAGS", totalAmount: 2760000, finalAmount: 10143000, grossWeight: 1150000, netWeight: 1150000 }] },
};
const rec = (no: string, container: string, date: string, qty: number) => ({
  id: no, purchase_order_id: "o13", purchase_order_no: "AE-001-0013", loading_record_no: no, container_number: container, bl_number: container ? "BL-TXG-13" : null, loaded_quantity: qty,
  gross_weight: qty * 50, net_weight: qty * 50, loading_status: container ? "loaded" : "pending", loaded_at: date, created_at: `${date}T0${no.slice(-1)}:00:00Z`, report_payload: { loadedQuantity: qty, loadingDate: date }, purchase_orders: order,
});
const records = [rec("PLR-MY3EQNP9", "", "2026-12-25", 0), rec("PLR-00000013", "TGHU2000184", "2026-12-23", 460), rec("PLR-00000014", "TGHU2000191", "2026-12-22", 460), rec("PLR-00000017", "TGHU2000212", "2026-12-23", 460)];

beforeAll(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; (globalThis as any).React = React; (globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }; });

describe("Purchase Loading Booking: one bill", () => {
  it("shows the account number, never the internal id", () => {
    expect(readableAccountNo(undefined, "ACC-000003")).toBe("ACC-000003");
    expect(readableAccountNo(PS)).toBe("");
  });
  it("reads the bill in its own currency and converts it once", () => {
    expect(billDetailMoney(order)).toMatchObject({ total: 2760000, purchaseCurrency: "USD" });
    expect(billDetailMoney(order).final).toBeCloseTo(10143000, 2);
  });
  it("one loading's document holds only its own containers and quantity", () => {
    const q = purchaseLoadingRequest("AE-001-0013", [records[1], records[3]], "commercial_invoice");
    expect(q).toMatchObject({ billId: "o13", docType: "commercial_invoice", loading: { quantity: 920, containers: ["TGHU2000184", "TGHU2000212"], loadingDate: "2026-12-23" } });
  });
  it("lists one entry per loading with its own print, without the empty record", async () => {
    globalThis.fetch = vi.fn(async (u: unknown) => new Response(JSON.stringify({ ok: true, data: String(u).includes("remaining-due") ? { bills: [{ billNo: "AE-001-0013", loadings: [
      { id: "PLR-00000013", value: 55200, advanceAllocated: 11040, paid: 20000, outstanding: 24160 }, { id: "PLR-00000017", value: 55200, advanceAllocated: 11040, paid: 0, outstanding: 44160 }] }] } : {} }))) as never;
    const { PurchaseLoadingPaymentStatement } = await import("@/features/purchases/components/purchase-loading-payment-statement") as any;
    const host = document.createElement("div"); document.body.append(host); const edited = vi.fn();
    const group = { poRow: order, form: order.form_data.form, records, realRecords: records, totalContractQty: 23000, totalContractGrossWeight: 1150000, totalContractNetWeight: 1150000, totalContractAmount: 2760000, currency: "USD", totalLoadedQty: 1380 };
    await act(async () => { createRoot(host).render(<PurchaseLoadingPaymentStatement poGroups={[["AE-001-0013", group]]} records={records} isSuperAdmin activeLang="en" lang="en" onEditRecord={edited} />); });
    const eye = [...host.querySelectorAll("button")].find((b) => /VIEW FULL DETAILS/i.test(b.title))!;
    await act(async () => { eye.click(); });
    const view = document.querySelector('[data-testid="loading-record-details-full"]')!;
    const text = view.textContent || "";
    expect(view.querySelectorAll('[data-testid="lrd-loading-entry"]').length).toBe(2);
    // ⋮ at the end of every entry; an entry of two containers has + and shows each container with its own ⋮
    expect(view.querySelectorAll('[data-testid="lrd-loading-entry"] button[aria-label="Loading actions"]').length).toBe(2);
    const plus = view.querySelectorAll<HTMLButtonElement>('[data-testid="lrd-expand"]'); expect(plus.length).toBe(2);
    expect(view.querySelectorAll('[data-testid="lrd-container-row"]').length).toBe(0);
    // the entry line has no container number; + shows the containers with their numbers
    expect(plus[1].closest("tr")!.textContent).not.toContain("TGHU"); expect(plus[1].closest("tr")!.textContent).toContain("2 containers");
    // the money of this loading: 920 of 23,000 bags of a 2,760,000 USD bill, and what was really paid on its two containers
    const top = plus[1].closest("tr")!.textContent!;
    expect(top).toContain("110,400.00 USD"); expect(top).toContain("405,720.00 AED"); expect(top).toContain("42,080.00 USD"); expect(top).toContain("68,320.00 USD");
    await act(async () => { plus[1].click(); });
    const inner = view.querySelectorAll('[data-testid="lrd-container-row"]'); expect(inner.length).toBe(2);
    expect(inner[0].textContent).toContain("TGHU2000184"); expect(inner[1].textContent).toContain("TGHU2000212");
    expect(inner[0].textContent).toContain("55,200.00 USD"); expect(inner[0].textContent).toContain("31,040.00 USD"); expect(inner[1].textContent).toContain("44,160.00 USD");
    expect(inner[0].querySelectorAll('button[aria-label="Loading actions"]').length).toBe(1);
    await act(async () => { plus[1].closest("tr")!.querySelector<HTMLButtonElement>('button[aria-label="Loading actions"]')!.click(); });
    const menu = document.querySelector('[data-testid="lrd-entry-menu"]')!;
    expect(menu.querySelector('[data-testid="lrd-print-loading"]')!.textContent).toContain("2 containers");
    expect(menu.querySelector('[data-testid="loading-doc-packing_list"]')).toBeTruthy(); expect(menu.querySelector('[data-testid="lrd-entry-delete"]')).toBeTruthy();
    expect(text).toContain("ACC-000003"); expect(text).toContain("ACC-000012");
    expect(text).not.toContain(PS); expect(text).not.toContain(SA);
    expect(text).toContain("2,760,000.00 USD"); expect(text).toContain("10,143,000.00 AED"); expect(text).toContain("552,000.00 USD");
    expect(text).not.toContain("37,275,525"); expect(text).not.toContain("10,143,000.00 USD"); expect(text).not.toContain("PENDING");
    await act(async () => { menu.querySelector<HTMLButtonElement>('[data-testid="lrd-entry-edit"]')!.click(); });
    expect(edited).toHaveBeenCalledWith(expect.objectContaining({ id: "PLR-00000013" }), true);
    if (process.env.SNAP) writeFileSync(process.env.SNAP, view.outerHTML);
  }, 60000);
});
