import React, { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NativeSearchSelect, routeMasterResponse } from "../location-master/route-fixtures";

vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/components/ui/search-select", () => ({ SearchSelect: (p: any) => <div>{NativeSearchSelect(p)}{p.onCreateNew && <button type="button" onClick={p.onCreateNew}>{p.createLabel}</button>}</div> }));

import { BookingRouteFields, resetRouteCountryCache, type RouteLeg } from "@/features/location-master/components/booking-route-fields";
import { addShipType, allShipTypes, cleanShipType, parseShipTypes } from "@/lib/purchases/ship-type-library";
import { legMode, routePatch } from "@/lib/purchases/booking-steps";
import { pickSalesReports, withSalesReports } from "@/lib/sales/booking-reports";

const posts: Array<{ url: string; body: any }> = [];
beforeEach(() => {
  posts.length = 0; resetRouteCountryCache(); vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body)); posts.push({ url: input, body });
      const data = input.includes("/countries") ? { country: { id: "c-new", name: body.name, iso2: body.iso2 } } : { location: { id: "l-new", name: body.name ?? "New place" } };
      return new Response(JSON.stringify({ ok: true, data }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true, data: routeMasterResponse(input) || { countries: [], locations: [] } }), { status: 200 });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("New under the country list opens the management window; the country added there is chosen in the booking and the booking is not submitted", async () => {
  let leg: RouteLeg = { countryId: "", countryName: "", locationId: "", locationName: "" };
  const submit = vi.fn((e: React.FormEvent) => e.preventDefault());
  function Form() {
    const [v, setV] = useState(leg); leg = v;
    return <form onSubmit={submit}><BookingRouteFields side="loading" shippingMode="By Road" value={v} onChange={setV} onModeChange={() => undefined} testId="r" /></form>;
  }
  render(<Form />);
  expect((screen.getByTestId("r-mode") as HTMLSelectElement).value).toBe("By Road");
  fireEvent.click(await screen.findByRole("button", { name: "+ Add New Country" }));
  fireEvent.change(await screen.findByTestId("new-country-name", {}, { timeout: 10000 }), { target: { value: "Oman" } });
  fireEvent.change(screen.getByTestId("new-country-code"), { target: { value: "om" } });
  fireEvent.click(screen.getByTestId("new-country-save"));
  await waitFor(() => expect(leg).toMatchObject({ countryId: "c-new", countryName: "Oman", locationId: "" }));
  expect(posts).toEqual([{ url: "/api/erp/locations/countries", body: { name: "Oman", iso2: "OM" } }]);
  expect(screen.queryByTestId("route-master-window")).toBeNull();
  expect(submit).not.toHaveBeenCalled();
}, 20000);

it("each part keeps its own way; a new ship type starts them again and an old bill follows its ship type", () => {
  expect(legMode({ shippingMode: "By Sea" }, "transit")).toBe("By Sea");
  const form = { shippingMode: "By Sea", loadingMode: "By Road" };
  expect([legMode(form, "loading"), legMode(form, "receiving")]).toEqual(["By Road", "By Sea"]);
  expect(legMode({ ...form, ...routePatch({ name: "By Air", modes: ["By Air"], transit: false }) }, "loading")).toBe("By Air");
});

it("a loading type is kept once, and the built-in names cannot be doubled", () => {
  const type = cleanShipType({ name: " Chaman  truck ", modes: ["By Road", "By Moon"], transit: true })!;
  expect(type).toMatchObject({ modes: ["By Road"], transit: true });
  const first = addShipType([], { ...type, id: "1" } as any); const again = addShipType(first.list, { ...type, name: type.name.toUpperCase(), id: "2" } as any);
  expect([first.list.length, again.list.length, again.added]).toEqual([1, 1, false]);
  expect(parseShipTypes("not json")).toEqual([]);
  const names = allShipTypes(first.list).map((r) => r.name);
  expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(names.length);
});

it("writing the reports of a transferred sales booking can never change its amounts or accounts", () => {
  const saved = { form: { orderTotal: 100, salesAccountNo: "S1", loadingReport: "old" }, goodsEntries: [{ qtyNo: 5 }], workflow: { transferStatus: "transferred" } };
  const next = withSalesReports(saved, pickSalesReports({ loadingReport: "new", orderTotal: 999, salesAccountNo: "X", goodsEntries: [] }));
  expect(next).toEqual({ ...saved, form: { ...saved.form, loadingReport: "new" } });
});
