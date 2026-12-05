import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/lib/i18n/ui";

/**
 * Owner instruction (item 3): USD / exchange rate in International Sales Booking follow role-based permissions.
 * Super Admin and logins with financial access (`canViewFinancials`) see the real rate; everyone else sees it
 * masked in the UI (the server already strips the values for them — see tests/sales/fx-visibility.test.ts).
 * Checked across all five languages so the masking never regresses into a raw key or English fallback.
 */
type FakeSession = { scopes: { isSuperAdmin: boolean }; roles: string[]; canViewFinancials: boolean };
const session = vi.hoisted(() => ({ current: { scopes: { isSuperAdmin: false }, roles: [], canViewFinancials: false } as FakeSession }));
vi.mock("@/lib/api/client", () => ({
  apiGet: vi.fn(async (url: string) => (String(url).includes("/auth/session") ? session.current : (() => { throw new Error("n/a"); })())),
  apiPost: vi.fn(async () => { throw new Error("This test denies writes"); }),
}));

import { InternationalSalesBookingView } from "@/features/sales/components/international-sales-booking-view";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});

describe("International Sales Booking: USD / exchange-rate visibility is role-based", () => {
  it("Super Admin sees a live, editable exchange-rate field", async () => {
    session.current = { scopes: { isSuperAdmin: true }, roles: ["super_admin"], canViewFinancials: true };
    render(<InternationalSalesBookingView lang="en" />);
    await screen.findAllByText("USD", { exact: false });
    expect(screen.queryByTestId("fx-hidden")).toBeNull();
    expect(screen.getAllByText("1 USD = 3.68 AED", { exact: false }).length).toBeGreaterThan(0);
  });

  it("a financially-scoped Country/Branch Admin sees the rate too", async () => {
    session.current = { scopes: { isSuperAdmin: false }, roles: ["country_admin"], canViewFinancials: true };
    render(<InternationalSalesBookingView lang="en" />);
    await screen.findAllByText("USD", { exact: false });
    expect(screen.queryByTestId("fx-hidden")).toBeNull();
    expect(screen.getAllByText("1 USD = 3.68 AED", { exact: false }).length).toBeGreaterThan(0);
  });

  it.each(["en", "ur", "ar", "fa", "ps"] as const)("%s: a login without financial access sees the rate masked, never the real number", async (lang) => {
    session.current = { scopes: { isSuperAdmin: false }, roles: ["staff_user"], canViewFinancials: false };
    render(<InternationalSalesBookingView lang={lang} />);
    const hidden = await screen.findByTestId("fx-hidden");
    expect((hidden as HTMLInputElement).disabled).toBe(true);
    expect((hidden as HTMLInputElement).value).toBe("••••");
    expect(document.body.textContent).not.toMatch(/3\.675|3\.68/); // the real rate never reaches the DOM
    expect(screen.getByText(t(lang, "isb.currency", "Currency"))).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/isb\./);
  });
});
