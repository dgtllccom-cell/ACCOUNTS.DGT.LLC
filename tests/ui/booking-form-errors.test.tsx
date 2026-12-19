import React, { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), query: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/x", useSearchParams: () => new URLSearchParams(nav.query) }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
import { FieldErrorGuard } from "@/components/layout/field-error-guard";
import { ShipTypeField } from "@/components/forms/ship-type-field";
import { PurchaseOrderWizard } from "@/features/purchases/components/purchase-order-wizard.jsx";
import { routeOf, routePatch, shipModesOf } from "@/lib/purchases/booking-steps";
import { toneOf } from "@/lib/ui/field-errors";

const posts: any[] = [];
beforeEach(() => {
  posts.length = 0; nav.query = ""; nav.replace.mockClear(); vi.stubGlobal("React", React); window.scrollTo = vi.fn() as any;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: any) => {
    if (init?.method && init.method !== "GET") posts.push([url, JSON.parse(init.body)]);
    const data = /locations\/countries/.test(url) ? { countries: [{ id: "c1", name: "UAE", currency_code: "AED" }] } : {};
    return { ok: true, status: 200, json: async () => ({ ok: true, data, ...data }), text: async () => "" };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("a message turns its field and the other empty required fields red; filling one takes its red away", async () => {
  const Form = () => { const [v, set] = useState(""); return <main data-erp-content=""><FieldErrorGuard /><fieldset>
    <div><label htmlFor="a">Contract No. *</label><input id="a" value={v} onChange={(e) => set(e.target.value)} /></div>
    <div><label>Truck Name *</label><select data-testid="b" defaultValue=""><option value="">Select</option><option>T</option></select></div>
    <div><label>Remarks</label><input data-testid="c" /></div></fieldset></main>; };
  render(<Form />);
  act(() => { window.alert("Please fill in: Contract No."); });
  const a = screen.getByLabelText(/Contract No/);
  expect(screen.getByRole("alert").textContent).toContain("Please fill in: Contract No.");
  expect(a.hasAttribute("data-field-error")).toBe(true); expect(document.activeElement).toBe(a);
  expect(screen.getByTestId("b").hasAttribute("data-field-error")).toBe(true); expect(screen.getByTestId("c").hasAttribute("data-field-error")).toBe(false);
  fireEvent.change(a, { target: { value: "82" } });
  await waitFor(() => expect(a.hasAttribute("data-field-error")).toBe(false));
  expect(screen.getByTestId("b").hasAttribute("data-field-error")).toBe(true);
  // worded differently from the label, in another language: what is still empty is shown
  act(() => { window.alert("براہ کرم ٹرک منتخب کریں۔"); });
  expect(screen.getByTestId("b").hasAttribute("data-field-error")).toBe(true); expect(a.hasAttribute("data-field-error")).toBe(false);
  act(() => { window.alert("Contract No. saved successfully"); });
  expect(a.hasAttribute("data-field-error")).toBe(false);
  expect([toneOf("Could not be saved. Please try again."), toneOf("Saved successfully")]).toEqual(["error", "good"]);
});

it("ship types: direct, transit, road and sea, and one of the user's own; old bills keep their mode", async () => {
  expect(shipModesOf({ shippingMode: "By Road" })).toEqual(["By Road"]);
  expect(routeOf({ shippingMode: "By Sea", hasTransit: "yes" }).name).toBe("By Sea with Transit");
  expect(routeOf({ ...routePatch({ name: "By Road and By Sea", modes: ["By Sea", "By Road"], transit: false }), shippingMode: "By Air" }).name).toBe("By Air");
  let form: any = { shippingMode: "By Sea" };
  const pick = vi.fn((r) => { form = { ...form, ...routePatch(r) }; });
  const view = render(<ShipTypeField form={form} onPick={pick} className="" testId="st" />);
  const open = () => fireEvent.click(screen.getByTestId("st"));
  open();
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["By Sea (direct)", "By Sea with Transit", "By Road", "By Road with Transit", "By Road and By Sea", "By Train", "By Air"]);
  expect(screen.getByRole("option", { name: "By Sea (direct)" }).getAttribute("aria-selected")).toBe("true");
  fireEvent.click(screen.getByRole("option", { name: "By Road and By Sea" }));
  expect(form).toMatchObject({ shippingMode: "By Sea", shipModes: ["By Sea", "By Road"], hasTransit: "no" });
  open();
  fireEvent.click(screen.getByTestId("ship-type-new")); // the last row of the list
  fireEvent.change(screen.getByTestId("ship-type-name"), { target: { value: "Chaman truck" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "By Sea" })); fireEvent.click(screen.getByRole("checkbox", { name: "By Road" })); fireEvent.click(screen.getByRole("checkbox", { name: /transit/i }));
  fireEvent.click(screen.getByTestId("ship-type-save"));
  await waitFor(() => expect(form).toMatchObject({ shippingMode: "By Road", shipRoute: "Chaman truck", shipModes: ["By Road"], hasTransit: "yes" }));
  view.rerender(<ShipTypeField form={form} onPick={pick} className="" testId="st" />);
  expect(screen.getByTestId("st").getAttribute("data-value")).toBe("Chaman truck");
});

it("New keeps a branch login's own country and leaves the opened bill, so saving asks for the account and not for a country", async () => {
  const alerts: string[] = []; window.alert = (m?: any) => { alerts.push(String(m)); };
  const session = { id: "s", scopes: { isSuperAdmin: false, countryIds: ["c1"], countryBranchIds: ["b1"], cityBranchIds: ["cb1"] }, roles: ["city_branch_admin"] };
  const view = render(<PurchaseOrderWizard startOnForm session={session} />);
  await waitFor(() => expect(screen.getByTestId("pbk-step1-save")).toBeTruthy());
  nav.query = "id=ff3102cc-6ce3-4cc0-bb9f-98297f9d8bde&purchaseOrderNo=AE-1"; view.rerender(<PurchaseOrderWizard startOnForm session={session} />);
  fireEvent.click(screen.getAllByRole("button", { name: /\+ New$/ })[0]);
  fireEvent.click(await screen.findByText("Manual Entry"));
  expect(nav.replace).toHaveBeenCalledWith("/dashboard/purchase/new-purchase-booking-order?mode=new");
  nav.query = "mode=new"; view.rerender(<PurchaseOrderWizard startOnForm session={session} />);
  fireEvent.click(screen.getByTestId("pbk-step1-save"));
  expect(alerts.at(-1)).toMatch(/Purchase Account/); expect(posts).toEqual([]);
});

it("Step 1 has four named parts and says its title once", async () => {
  render(<PurchaseOrderWizard startOnForm session={{ id: "s", scopes: { countryIds: ["c1"], countryBranchIds: ["b1"] }, roles: ["city_branch_admin"] }} />);
  await waitFor(() => expect(screen.getByTestId("pbk-part-accounts")).toBeTruthy());
  expect(["accounts", "contract", "shipping", "currency"].map((p) => screen.getByTestId(`pbk-part-${p}`).querySelector("h4")!.textContent)).toEqual(["Accounts", "Contract and payment", "Shipping", "Currency"]);
  expect(screen.getByTestId("pbk-part-shipping").contains(screen.getByTestId("pbk-container-qty"))).toBe(true);
  expect(screen.getAllByText("Payment Condition").length).toBe(1); // the summary card; the form's own label carries a star
});
