import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ContactCell, entryMessage } from "@/components/ledger/contact-cell";
import { accountReach } from "@/lib/accounts/account-contact";

beforeEach(() => vi.stubGlobal("React", React)); afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const pk = { phone_code: "+92", iso2: "PK" };

it("reads the numbers saved on the account and writes them the international way", () => {
  expect(accountReach([{ type: "Mobile", value: "0333 7764088" }, { type: "Email", value: "a@b.co" }], null, pk)).toEqual({ whatsapp: "+923337764088", phone: "+923337764088", email: "a@b.co" });
  expect(accountReach([{ type: "WhatsApp", value: "+971 50 1234567" }, { type: "Landline", value: "042 1234567" }], null, { iso2: "AE" })).toMatchObject({ whatsapp: "+971501234567", phone: "+971421234567" });
  expect(accountReach('[{"type":"WhatsApp","value":"00971501234567"}]')).toMatchObject({ whatsapp: "+971501234567", phone: "+971501234567" });
  expect(accountReach({ mobile: "+971501234567" })).toMatchObject({ phone: "+971501234567" });
});
it("takes the customer's numbers when the account has none, and invents nothing", () => {
  expect(accountReach([], { mobile: "0333 7764088", whatsapp: null, email: "c@d.co" }, pk)).toEqual({ whatsapp: "+923337764088", phone: "+923337764088", email: "c@d.co" });
  expect(accountReach(null)).toEqual({ whatsapp: null, phone: null, email: null });
  expect(accountReach([{ type: "Mobile", value: "00000000" }], null, pk)).toEqual({ whatsapp: null, phone: null, email: null });
});
it("opens WhatsApp with the entry written, calls, and leaves a missing way grey", () => {
  const message = entryMessage("en", { name: "Sample", code: "AE-1", date: "2026-12-28", no: "DRV-58", amount: "DR 1,200 AED", balance: "5,000 DR AED" });
  render(<ContactCell lang="en" reach={{ whatsapp: "+971501234567", phone: "+971501234567", email: null }} message={message} />);
  const wa = screen.getByTestId("contact-whatsapp").getAttribute("href")!;
  expect(wa.startsWith("https://wa.me/971501234567?text=")).toBe(true); expect(decodeURIComponent(wa)).toContain("No.: DRV-58"); expect(decodeURIComponent(wa)).toContain("Balance: 5,000 DR AED");
  expect(screen.getByTestId("contact-call").getAttribute("href")).toBe("tel:+971501234567");
  expect(screen.queryByTestId("contact-email")).toBeNull(); expect(screen.getByRole("img", { name: /Email: Not saved/ })).toBeTruthy();
});
