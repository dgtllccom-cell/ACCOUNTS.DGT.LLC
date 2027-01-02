import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NewAccountSetup } from "@/features/accounts/components/new-account-setup";
import { apiPost } from "@/lib/api/client";

const { uae, india, state, city } = vi.hoisted(() => ({
  uae: { id: "ae", name: "United Arab Emirates", iso2: "AE", currency_code: "AED", is_active: true },
  india: { id: "in", name: "India", iso2: "IN", currency_code: "INR", is_active: true },
  state: { id: "mh", name: "Maharashtra", code: "MH", country_id: "in", is_active: true },
  city: { id: "mum", name: "Mumbai", code: "MUM", country_id: "in", state_province_id: "mh", zip_code: "400001", is_active: true },
}));
vi.stubGlobal("React", React);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/lib/hooks/use-erp-scope", () => ({ useErpScope: () => ({
  loading: false, isSuperAdmin: true, roles: [], countryIds: [], mode: "super_admin",
  operationalDomains: ["business", "shipping"], company: null,
}) }));
vi.mock("@/lib/api/client", () => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPatch: vi.fn() }));
vi.mock("@/lib/branding/client", () => ({ fetchBranding: vi.fn().mockResolvedValue({}) }));
vi.mock("@/features/locations/location-api", () => ({
  invalidateLocationCache: vi.fn(),
  listCountries: vi.fn(async (params?: { all?: boolean }) => params?.all ? [uae, india] : [uae]),
  listStates: vi.fn(async ({ countryId }: { countryId: string }) => countryId === "in" ? [state] : []),
  listDistricts: vi.fn(async () => []),
  listCities: vi.fn(async ({ countryId }: { countryId: string }) => countryId === "in" ? [city] : []),
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("keeps Dubai ownership and the draft while selecting foreign Location Management entries inline", async () => {
  vi.stubGlobal("fetch", vi.fn(async (input: string) => ({
    json: async () => input.includes("/branches/city")
      ? { data: { cityBranches: [{ id: "dubai", name: "Dubai City Branch", code: "ARE-AEDU-001" }] } }
      : { ok: true, data: {} },
  })));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  HTMLElement.prototype.scrollIntoView = vi.fn();
  render(<NewAccountSetup initialCountryId="ae" initialBranchId="dubai" initialBranchType="City" />);
  const country = () => screen.getByRole<HTMLButtonElement>("button", { name: "Country" });
  const province = () => screen.getByRole<HTMLButtonElement>("button", { name: /State.*Province/i });
  const cityDropdown = () => screen.getByRole<HTMLButtonElement>("button", { name: "City" });
  const openNew = async (trigger: () => HTMLButtonElement, name: string) => {
    await waitFor(() => expect(trigger().disabled).toBe(false));
    expect(screen.queryByRole("button", { name })).toBeNull();
    // the list reloads after each save: open again when a reload closed the popup in the same moment
    const popup = await waitFor(() => {
      if (!screen.queryByRole("dialog")) fireEvent.click(trigger());
      return screen.getByRole("dialog");
    }, { timeout: 5000 });
    fireEvent.click(within(popup).getByRole("button", { name }));
  };
  const accountName = screen.getByRole("textbox", { name: /^Account Name/i }) as HTMLInputElement;
  fireEvent.change(accountName, { target: { value: "Unfinished draft" } });
  const ownership = screen.getByRole("combobox", { name: /^Country \*/i }) as HTMLSelectElement;
  const branch = screen.getByRole("combobox", { name: /City Branch/i }) as HTMLSelectElement;
  await waitFor(() => expect(branch.value).toBe("dubai"));
  fireEvent.click(screen.getByTestId("account-step-contact")); // the address is the second step
  const postal = screen.getByRole("textbox", { name: /ZIP.*Postal Code/i }) as HTMLInputElement;
  fireEvent.change(postal, { target: { value: "400999" } });
  expect(ownership.value).toBe("ae");
  expect(within(ownership).queryByRole("option", { name: /India/ })).toBeNull();

  await openNew(country, "New Country");
  fireEvent.change(screen.getByLabelText(/Country Name/i), { target: { value: "India" } });
  fireEvent.change(screen.getByLabelText(/ISO2/i), { target: { value: "IN" } });
  fireEvent.click(screen.getByRole("button", { name: /Save Country/i }));
  await waitFor(() => expect(country().textContent).toContain("India (IN)"));

  await openNew(province, "New State");
  fireEvent.change(screen.getByLabelText(/State.*Name/i), { target: { value: "Maharashtra" } });
  fireEvent.change(screen.getByLabelText(/State.*Code/i), { target: { value: "MH" } });
  fireEvent.click(screen.getByRole("button", { name: /Save State/i }));
  await waitFor(() => expect(province().textContent).toContain("Maharashtra (MH)"));

  await openNew(cityDropdown, "New City");
  fireEvent.change(screen.getByLabelText(/City.*Name/i), { target: { value: "Mumbai" } });
  fireEvent.change(screen.getByLabelText(/City.*Code/i), { target: { value: "MUM" } });
  fireEvent.click(screen.getByRole("button", { name: /Save City/i }));
  await waitFor(() => expect(cityDropdown().textContent).toContain("Mumbai (MUM)"));
  expect(accountName.value).toBe("Unfinished draft");
  expect(postal.value).toBe("400999");
  expect(ownership.value).toBe("ae");
  expect(branch.value).toBe("dubai");
  expect(apiPost).not.toHaveBeenCalled();
});

it("opens a kept form with every field and keeps it again without making an account", async () => {
  const form = { primaryType: "customers_trade", operationalDomain: "business", ownershipLevel: "city_branch", country: "ae", branchType: "City", branch: "dubai", tradeKind: "customer", accountTitle: "Customer", subType: "Business Account", category: "AG", selectedCategoryId: "cat-ag",
    accountName: "Sample Agent", accountNameNames: null, contacts: [{ type: "Mobile", value: "+919800000000" }, { type: "WhatsApp", value: "+919800000000" }], addressCountryId: "in", addressStateId: "mh", addressCityId: "mum", addressPostalCode: "400001", fullAddress: "Office 5", companyRequired: true, bankRequired: false, linkedCompanyId: "co", linkedCompanyName: "Sample Co", linkedCompanies: [{ id: "co", name: "Sample Co", isPrimary: true }] };
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async (input: string) => ({ ok: true, json: async () => input.includes("/account-drafts/D1") ? { ok: true, data: { form } }
    : input.includes("/branches/city") ? { data: { cityBranches: [{ id: "dubai", name: "Dubai City Branch", code: "ARE-AEDU-001", country_branch_id: "cb", local_currency: "AED", city_name: "Dubai" }] } } : { ok: true, data: {} } })));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.mocked(apiPost).mockReset().mockResolvedValue({ id: "D1" } as never);
  render(<NewAccountSetup initialDraftId="D1" initialCountryId="ae" />);
  await waitFor(() => expect((screen.getByRole("textbox", { name: /^Account Name/i }) as HTMLInputElement).value).toBe("Sample Agent"));
  await waitFor(() => expect((screen.getByRole("combobox", { name: /City Branch/i }) as HTMLSelectElement).value).toBe("dubai"));
  fireEvent.click(screen.getByTestId("account-step-contact"));
  await waitFor(() => expect(screen.getByRole("button", { name: "City" }).textContent).toContain("Mumbai (MUM)"));
  expect(screen.queryByTestId("save-for-acceptance")).toBeNull();
  await waitFor(() => expect((screen.getByTestId("draft-keep") as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByTestId("draft-keep"));
  await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1));
  const [url, sent] = vi.mocked(apiPost).mock.calls[0] as [string, any];
  expect(url).toBe("/api/erp/accounting/account-drafts"); expect(sent.id).toBe("D1");
  expect(sent.body).toMatchObject({ name: "Sample Agent", category: "AG", categoryId: "cat-ag", cityBranchId: "dubai", addressCityId: "mum", fullAddress: "Office 5", companyId: "co", contacts: form.contacts });
  // the message that it is kept is not shown as an error, the address says what is empty, and there is a way back beside Save
  await waitFor(() => expect(screen.getAllByText(/pending table/i).every((el) => !/rose|ffc9c4/.test(el.className))).toBe(true));
  expect(screen.queryByTestId("address-gaps")).toBeNull();
  expect(screen.getByTestId("save-box-back")).toBeTruthy(); expect(screen.getByTestId("form-back")).toBeTruthy();
  const { accountNameNames: _names, ...fields } = form; // the name box may add its own suggestions meanwhile
  expect(sent.form).toMatchObject(fields);
});

it("says which parts of the address are empty, and still lets the form be kept", async () => {
  const form = { primaryType: "customers_trade", operationalDomain: "business", ownershipLevel: "city_branch", country: "ae", branchType: "City", branch: "dubai", tradeKind: "customer", accountTitle: "Customer", subType: "Business Account", category: "AG", selectedCategoryId: "cat-ag", accountName: "Sample Agent", contacts: [], addressCountryId: "in", fullAddress: "Office 5" };
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async (input: string) => ({ ok: true, json: async () => input.includes("/account-drafts/D2") ? { ok: true, data: { form } }
    : input.includes("/branches/city") ? { data: { cityBranches: [{ id: "dubai", name: "Dubai City Branch", code: "ARE-AEDU-001", country_branch_id: "cb", local_currency: "AED", city_name: "Dubai" }] } } : { ok: true, data: {} } })));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const onBack = vi.fn();
  render(<NewAccountSetup initialDraftId="D2" initialCountryId="ae" onBack={onBack} />);
  await waitFor(() => expect(screen.getByTestId("address-gaps").textContent).toMatch(/State.*City.*ZIP/));
  expect((screen.getByTestId("draft-keep") as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(screen.getByTestId("save-box-back")); expect(onBack).toHaveBeenCalledTimes(1);
});
