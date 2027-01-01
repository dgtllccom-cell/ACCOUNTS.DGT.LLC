// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CustomerView } from "@/features/customers/components/customer-view";

vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
const summary = { customerName: "Hamid", partyType: "Employee", accounts: [{ id: "a", code: "AE-1", name: "Hamid AR", currency: "AED", currentBalance: 5, domain: "business", scope: "branch" }], companies: [], employees: [], banks: [], warehouses: [], trucks: [{ id: "t", truckNumber: "DXB 1", role: "Driver" }], clearingAgents: [], transactionsSummary: { totalEntries: 0 } };
const edit = vi.fn(), print = vi.fn(), chat = vi.fn();
const show = (x: unknown, failed = false) => render(<CustomerView lang="en" summary={x as never} summaryFailed={failed} go={vi.fn()} onBack={vi.fn()} onPrint={print} onDossier={vi.fn()}
  c={{ name: "Hamid", number: "PER-1", status: "Active", contacts: [{ type: "Mobile", value: "+971" }], documents: [{ type: "Passport", number: "P1", upload: "scan.pdf" }] }}
  menu={[{ key: "print", label: "Print view", run: print }, { key: "whatsapp", label: "WhatsApp", run: chat }, { key: "edit", label: "Edit customer record", run: edit }]} />);
beforeEach(() => { vi.stubGlobal("React", React); Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows the person, every linked group, and one group after its tile is pressed", () => {
  show(summary);
  for (const k of ["accounts", "companies", "employees", "banks", "warehouses", "trucks", "clearingAgents"]) expect(screen.getByTestId(`party-links-${k}`)).toBeTruthy();
  fireEvent.click(screen.getByTestId("party-tab-trucks"));
  expect(screen.getByTestId("party-links-trucks").textContent).toContain("DXB 1"); expect(screen.queryByTestId("party-links-accounts")).toBeNull();
});
it("keeps the earlier buttons: print, edit and the three-dots items", () => {
  show(summary);
  fireEvent.click(screen.getByTestId("customer-print")); expect(print).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByTestId("customer-edit")); expect(edit).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByTestId("customer-menu")); fireEvent.click(screen.getByTestId("customer-menu-whatsapp")); expect(chat).toHaveBeenCalledTimes(1);
});
it("says so when the linked records cannot be read", () => { show(null, true); expect(screen.getByTestId("customer-view").textContent).toContain("could not be read"); });
