import React from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalPurchaseView } from "@/features/purchases/components/local-purchase-view";

(globalThis as any).React = React;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
  usePathname: () => "/dashboard/purchase/local-purchase",
}));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));

const bill = {
  id: "81ae54b1-b180-471d-a91c-2a0fbfbccc0c",
  journal_serial_no: "LP-JRN-TEST-0001",
  goods_name: "Walnut Kernels",
  status: "posted",
  purchase_currency: "AED",
  created_at: "2026-11-01T08:00:00Z",
  country_id: "country-a",
  country_branch_id: "main-a",
  city_branch_id: "city-a",
};
let unavailable = false;

beforeEach(() => {
  unavailable = false;
  window.history.replaceState(null, "", "/dashboard/purchase/local-purchase");
  vi.stubGlobal("fetch", vi.fn(async (input: unknown) => {
    if (String(input).startsWith("/api/erp/purchases/local-purchase")) {
      return unavailable
        ? { ok: false, status: 503, json: async () => ({ ok: false, error: { message: "Internal upstream detail" } }) }
        : { ok: true, status: 200, json: async () => ({ ok: true, data: { purchases: [bill] } }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, data: [] }) };
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function openPurchase(isSuperAdmin = false) {
  return render(
    <LocalPurchaseView
      session={{ isSuperAdmin, roles: [isSuperAdmin ? "super_admin" : "city_branch_admin"], userId: "user-a" }}
      goodsList={[]}
      countries={[{ id: "country-a", name: "United Arab Emirates", code: "AE" }]}
      companies={[]}
      countryBranches={[{ id: "main-a", country_id: "country-a", country_name: "United Arab Emirates", name: "Main Branch" }]}
      cityBranches={[{ id: "city-a", country_branch_id: "main-a", name: "City Branch" }]}
    />
  );
}

describe("Local Purchase register entry", () => {
  it("shows saved bills in the bill register, opens New on demand, and returns to the same register", async () => {
    openPurchase();
    const serial = await screen.findByText(bill.journal_serial_no);
    // owner 2026-12-15: the summary cards (one holds a small table) now sit above the bill register
    const register = document.querySelector("[data-lp-bill-table]")!;
    expect(register).toBeTruthy();
    expect(register.contains(serial)).toBe(true);
    expect(screen.queryByTitle("Back to Registry")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /new purchase/i }));
    expect(screen.queryByText(bill.journal_serial_no)).toBeNull();
    fireEvent.click(screen.getByTitle("Back to Registry"));
    expect(await screen.findByText(bill.journal_serial_no)).toBeTruthy();
  });

  it("has the three cards over the list, and both accounts, weights, divide, price and credit terms in it", async () => {
    const plain = { ...bill };
    Object.assign(bill, { status: "draft", purchase_account_name: "Dubai Purchase and Sales Account", purchase_account_no: "AE-AEDU-PS-001", supplier_name: "Haji", sales_account_no: "AE-AEDU-C-001", payment_mode: "Credit (Due: 2027-01-30)", quantity_name: "CARTONS",
      purchase_cost: 357000, final_cost: 357000, loading_details: { billDate: "2026-11-14", paymentPlan: { creditDays: 30 } }, line_items: [{ netWeight: 21000, totalGrossWeight: 21525, divideKgs: 1, purchaseRate: 17, rateType: "per_kg" }] });
    openPurchase();
    await screen.findByText(bill.journal_serial_no);
    for (const id of ["lp-reg-summary", "lp-reg-status", "lp-reg-breakdown"]) expect(screen.getByTestId(id)).toBeTruthy();
    expect(screen.getByTestId("lp-account-dr").textContent).toBe("DR Dubai Purchase and Sales AccountAE-AEDU-PS-001");
    expect(screen.getByTestId("lp-account-cr").textContent).toBe("CR HajiAE-AEDU-C-001");
    expect(screen.getByTestId("lp-weights").textContent).toBe("21,525 kg21,000 kg");
    expect(screen.getByTestId("lp-divide").textContent).toBe("21,000÷ 1 kg");
    expect(screen.getByTestId("lp-price").textContent).toBe("17.00AED / kg");
    expect(screen.getByTestId("lp-terms").textContent).toBe("Credit 30 daysDue: 30-Jan-2027");
    expect(document.querySelector("[data-lp-bill-table]")!.textContent).toContain("14-Nov-2026");
    expect(document.querySelector("[data-lp-bill-table] tfoot")).toBeNull();
    fireEvent.click(screen.getByTestId("lp-chip-completed"));
    expect(screen.queryByText(bill.journal_serial_no)).toBeNull();
    expect(screen.getByTestId("lp-reg-status-total").textContent).toContain("1");
    for (const k of Object.keys(bill)) if (!(k in plain)) delete (bill as Record<string, unknown>)[k];
    Object.assign(bill, plain);
  });

  it("counts the bill's tax in what is still owed", async () => {
    const plain = { ...bill };
    Object.assign(bill, { purchase_currency: "AED", local_currency: "AED", exchange_rate: 1, purchase_cost: 1000000, final_cost: 1050000, payment_mode: "Final Payment" });
    openPurchase();
    await screen.findByText(bill.journal_serial_no);
    expect(screen.getByTestId("lp-terms").textContent).toContain("1,050,000.00");
    for (const k of Object.keys(bill)) if (!(k in plain)) delete (bill as Record<string, unknown>)[k];
    Object.assign(bill, plain);
  });

  it("opens a working Reports menu in the voucher top bar", async () => {
    openPurchase();
    await screen.findByText(bill.journal_serial_no);
    fireEvent.click(screen.getByRole("button", { name: /new purchase/i }));
    expect(screen.queryByTestId("lpw-reports-menu")).toBeNull();
    fireEvent.click(screen.getByTestId("lpw-reports-button"));
    const menu = within(screen.getByTestId("lpw-reports-menu"));
    expect(menu.getByText("Local Purchase Journal")).toBeTruthy();
    expect(menu.getByText("Loading Report")).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByTestId("lpw-reports-menu")).toBeNull();
  });

  it("keeps the global branch-selection gate behind New, not on initial load", async () => {
    openPurchase(true);
    await screen.findByText(bill.journal_serial_no);
    expect(screen.queryByText(/Select Working Location Scope/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /new purchase/i }));
    expect(screen.getByText(/Select Working Location Scope/i)).toBeTruthy();
    fireEvent.change(screen.getByRole("option", { name: "United Arab Emirates" }).closest("select")!, { target: { value: "country-a" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /confirm scope/i })); });
    expect(screen.getByTitle("Back to Registry")).toBeTruthy();
    expect(screen.queryByText(bill.journal_serial_no)).toBeNull();
  });

  it("keeps an explicit create link working without changing the default route", async () => {
    window.history.replaceState(null, "", "/dashboard/purchase/local-purchase?create=true");
    await act(async () => { openPurchase(); });
    expect(screen.getByTitle("Back to Registry")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /new purchase/i })).toBeNull();
  });

  it("shows request failure distinctly from an empty register and can retry", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    unavailable = true;
    openPurchase();
    const error = await screen.findByRole("alert");
    expect(error.textContent).toContain("Purchase records could not be loaded.");
    expect(error.textContent).not.toContain("Internal upstream detail");

    unavailable = false;
    fireEvent.click(within(error).getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText(bill.journal_serial_no)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("loading waits for the transfer; nothing is invented", () => {
  const openMenu = async (row: Record<string, unknown>) => {
    const before = { ...bill }; Object.assign(bill, row);
    openPurchase();
    await screen.findAllByText("Walnut Kernels");
    const cell = document.querySelector("[data-row-menu] button") as HTMLElement;
    fireEvent.click(cell);
    const b = screen.queryByTestId("lp-menu-loading") as HTMLButtonElement | null;
    Object.assign(bill, before);
    return b;
  };
  it("is open on a transferred bill", async () => { expect((await openMenu({}))?.disabled).toBe(false); });
  it("is not offered on a bill that is not transferred, and shows no made-up port, brand or weight", async () => {
    expect(await openMenu({ status: "draft" })).toBeNull();
    const items = [...screen.getByTestId("lp-row-menu").querySelectorAll("button")];
    expect(items.map((x) => x.textContent)).toEqual(["Transfer to Loading", "View full bill", "Edit Purchase", "Invoice Template", "Delete"]);
    expect(items.some((x) => x.disabled)).toBe(false);
    const table = document.querySelector("[data-lp-bill-table]")!.textContent || "";
    for (const v of ["New York", "Jebel Ali", "32/34", "DGT"]) expect(table).not.toContain(v);
  });
});
