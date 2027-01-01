import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LoadingPartyLinksFields, BookingCompanySelect } from "@/features/purchases/components/loading-party-pickers";

vi.stubGlobal("React", React);
vi.mock("@/features/companies/components/company-picker", () => ({ CompanyPicker: (p: { onValueChange: (id: string) => void }) => <button data-testid="pick-company" onClick={() => p.onValueChange("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2")} /> }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.stubGlobal("React", React); });

const ACC = "11111111-1111-4111-8111-111111111111";
const CO1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const CO2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";

describe("Issue #672 — Purchase Loading parties", () => {
  it("shows Notify Party, Importer and Exporter only — no separate Shipper field", () => {
    render(<LoadingPartyLinksFields lang="en" value={{}} onChange={() => undefined} />);
    expect(screen.getByTestId("party-notifyParty")).toBeTruthy();
    expect(screen.getByTestId("party-importer")).toBeTruthy();
    expect(screen.getByTestId("party-exporter")).toBeTruthy();
    expect(screen.queryByText(/shipper/i)).toBeNull();
  });

  it("searches an account and then picks one of ITS companies", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      json: async () => ({ data: { accounts: [{ id: ACC, no: "AE-C-1", name: "Haji Abdullah", companies: [{ id: CO1, name: "Haji Trading", country: "UAE", city: "Dubai" }, { id: CO2, name: "Haji Logistics", country: "", city: "" }] }] } }),
    })));
    const onChange = vi.fn();
    render(<LoadingPartyLinksFields lang="en" value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByTestId("party-importer-search"), { target: { value: "haji" } });
    const hit = await screen.findByTestId("party-importer-hit", {}, { timeout: 2000 });
    fireEvent.click(hit);
    // two companies → the user chooses
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("party-importer-company"), { target: { value: CO2 } });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("importer", { accountId: ACC, accountNo: "AE-C-1", accountName: "Haji Abdullah", companyId: CO2, companyName: "Haji Logistics" }));
  });

  it("an account without a company takes one right here: it is saved on the account and becomes the party at once", async () => {
    const fetchMock = vi.fn(async (_u: string, init?: RequestInit) => ({ ok: true, json: async () => ({ data: init?.method === "POST" ? { companies: [{ id: CO2, name: "Damaan", country: "", city: "" }] } : { accounts: [] } }) }));
    vi.stubGlobal("fetch", fetchMock);
    const onChange = vi.fn();
    render(<LoadingPartyLinksFields lang="en" value={{}} onChange={onChange} bookingAccounts={[{ account: { id: ACC, no: "AE-1", name: "Dalian" }, companies: [], defaultCompanyId: null }]} />);
    fireEvent.click(screen.getByTestId("party-exporter-booking-accounts").querySelector("button")!);
    expect(screen.getByTestId("party-exporter-no-company").textContent).toMatch(/saved on the account/);
    fireEvent.click(screen.getByTestId("pick-company"));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("exporter", { accountId: ACC, accountNo: "AE-1", accountName: "Dalian", companyId: CO2, companyName: "Damaan" }));
    expect(JSON.parse(String(fetchMock.mock.calls.find(([, i]) => i?.method === "POST")![1]!.body))).toEqual({ accountId: ACC, companyId: CO2 });
  });

  it("lists only the companies of the booking's DR account and says so when there are none", () => {
    const onChange = vi.fn();
    const { rerender } = render(<BookingCompanySelect lang="en" testId="dr" value="" onChange={onChange}
      side={{ account: { id: ACC, no: "AE-WH-1", name: "Warehouse" }, companies: [{ id: CO1, name: "Damaan", country: "", city: "" }], defaultCompanyId: CO1 }} />);
    fireEvent.change(screen.getByTestId("dr"), { target: { value: CO1 } });
    expect(onChange).toHaveBeenCalledWith(CO1, "Damaan");
    rerender(<BookingCompanySelect lang="en" testId="dr" value="" onChange={onChange} side={{ account: { id: ACC, no: "AE-WH-1", name: "Warehouse" }, companies: [], defaultCompanyId: null }} />);
    expect(screen.getByTestId("dr-none")).toBeTruthy();
  });
});
