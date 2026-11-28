import React, { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocationHierarchySelect, type LocationHierarchyValue } from "@/features/locations/components/location-hierarchy-select";
import { invalidateLocationCache, listCountries } from "@/features/locations/location-api";

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ apiGet, apiPost: vi.fn() }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));

const pakistan = { id: "pk", name: "Pakistan", iso2: "PK" };
const india = { id: "in", name: "India", iso2: "IN" };
const balochistan = { id: "bal", name: "Balochistan", code: "BAL", country_id: "pk" };
const district = { id: "qtd", name: "Quetta District", code: "QTD", state_province_id: "bal" };
const quetta = { id: "qta", name: "Quetta", code: "QTA", zip_code: "87300", district_id: "qtd", state_province_id: "bal" };

function Picker() {
  const [value, setValue] = useState<LocationHierarchyValue>({ countryId: "", stateProvinceId: "", districtId: "", cityId: "" });
  return (
    <>
      <LocationHierarchySelect lang="en" value={value} onChange={setValue} refreshFromMaster showDistrict />
      <output data-testid="selected-address">{JSON.stringify(value)}</output>
    </>
  );
}

beforeEach(() => {
  apiGet.mockReset();
  invalidateLocationCache();
  vi.stubGlobal("React", React);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

async function choose(field: string, label: string) {
  const select = await screen.findByRole("button", { name: field });
  await waitFor(() => expect((select as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(select);
  fireEvent.click(await screen.findByRole("option", { name: label }));
}

describe("Customer address using the Location Management master", () => {
  it("reloads newly added countries even when an older master response was cached", async () => {
    apiGet.mockResolvedValueOnce({ countries: [pakistan] });
    await listCountries({ all: true, lang: "en" });
    apiGet.mockResolvedValue({ countries: [pakistan, india] });
    render(<Picker />);
    await choose("Country", "India");
    expect(screen.getByTestId("selected-address").textContent).toContain('"countryId":"in"');
    expect(apiGet).toHaveBeenCalledWith("/api/erp/locations/countries?all=true&lang=en");
  });

  it("selects a real city from the master district and keeps their different IDs", async () => {
    apiGet.mockImplementation(async (path: string) => {
      if (path.includes("/countries?")) return { countries: [pakistan] };
      if (path.includes("/states?")) return { states: [balochistan] };
      if (path.includes("/districts?")) return { districts: [district] };
      if (path.includes("/cities?")) return { cities: path.includes("districtId=qtd") ? [quetta] : [] };
      throw Error("Unexpected URL");
    });
    render(<Picker />);
    await choose("Country", "Pakistan");
    await choose("State / Province", "Balochistan (BAL)");
    await choose("District", "Quetta District (QTD)");
    await choose("City / Town", "Quetta (QTA)");
    expect(apiGet).toHaveBeenCalledWith("/api/erp/locations/cities?countryId=pk&stateProvinceId=bal&districtId=qtd&lang=en");
    expect(JSON.parse(screen.getByTestId("selected-address").textContent!)).toMatchObject({
      countryId: "pk", stateProvinceId: "bal", districtId: "qtd", cityId: "qta",
    });
  });

  it("shows a lookup error and can recover through Refresh without a save", async () => {
    apiGet.mockRejectedValueOnce(Error("504")).mockImplementation(async (path: string) =>
      path.includes("/countries?") ? { countries: [pakistan] } : {});
    render(<Picker />);
    expect((await screen.findByRole("alert")).textContent).toBe("Unable to load locations");
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    await choose("Country", "Pakistan");
  });
});
