import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/dashboard/messages/email", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/voice-dictate-button", () => ({ VoiceDictateButton: () => null }));

import { EmailWorkspace } from "@/features/email/components/email-workspace";
import { dayGroupOf } from "@/features/email/components/outlook/outlook-ui";

const mailbox = (id: string, emailAddress: string, countryName: string | null) => ({
  id, emailAddress, displayName: emailAddress, countryName, cityBranchName: null, countryBranchName: null,
  scope: "city_branch", isActive: true, emailStatus: "ok", smtpStatus: "ok",
});
const now = new Date();
const messages = [
  { id: "mb1-2", from: "port@agency.test", fromName: "Port Agency", to: "dubai.city@dgt.llc", subject: "B/L sailed", date: now.toISOString(), body: "Containers sailed today", isRead: false, hasAttachment: true, attachments: [] },
  { id: "mb1-1", from: "wh@store.test", fromName: "Warehouse", to: "dubai.city@dgt.llc", subject: "Goods received", date: new Date(now.getTime() - 3 * 86_400_000).toISOString(), body: "Received", isRead: true },
];

let calls: Array<{ url: string; init?: RequestInit }> = [];

beforeEach(() => {
  calls = [];
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const json = url.includes("/accounts")
      ? { data: { accounts: [mailbox("mb1", "dubai.city@dgt.llc", "United Arab Emirates"), mailbox("mb2", "kabul@dgt.llc", "Afghanistan")] } }
      : url.includes("/fetch") ? { messages, nextBeforeUid: null }
      : url.includes("/stats") ? { data: { mailboxes: [{ id: "mb2", state: "ok", received: 3, unread: 2, sent: 1 }] } }
      : url.includes("/recipients") ? { data: { recipients: [] } }
      : { success: true };
    return { ok: true, status: 200, json: async () => json };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Outlook-style DGT Mail", () => {
  it("groups mailboxes by country and lists live mail by day", async () => {
    render(<EmailWorkspace session={{ isSuperAdmin: true, roles: ["super_admin"], fullName: "Super Admin" } as never} />);
    await waitFor(() => expect(screen.getAllByText("B/L sailed").length).toBeGreaterThan(0));
    expect(screen.getByText("United Arab Emirates")).toBeTruthy();
    expect(screen.getByText("Afghanistan")).toBeTruthy();
    const list = screen.getByTestId("outlook-message-list");
    expect(within(list).getByText("Today")).toBeTruthy();
    expect(within(list).getByText("Earlier")).toBeTruthy();
    // Super Admin may delete; actions the backend lacks are not shown.
    expect(screen.getByTestId("email-delete")).toBeTruthy();
    expect(screen.queryByText("Pin")).toBeNull();
    expect(screen.queryByText("Link to ERP bill")).toBeNull();
  });

  it("hides Delete for non Super Admins and archives through the move route", async () => {
    render(<EmailWorkspace session={{ isSuperAdmin: false, roles: ["branch_admin"], fullName: "Branch" } as never} />);
    await waitFor(() => expect(screen.getAllByText("B/L sailed").length).toBeGreaterThan(0));
    expect(screen.queryByTestId("email-delete")).toBeNull();
    fireEvent.click(within(screen.getByRole("toolbar")).getByRole("button", { name: "Archive" }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/move") && c.init?.method === "PATCH")).toBe(true));
    const move = calls.find((c) => c.url.endsWith("/move"))!;
    expect(JSON.parse(String(move.init?.body))).toMatchObject({ action: "archive", fromFolder: "inbox" });
  });

  it("opens the floating compose panel and sends from the chosen mailbox with Cc", async () => {
    render(<EmailWorkspace session={{ isSuperAdmin: true, roles: ["super_admin"], fullName: "Super Admin" } as never} />);
    await waitFor(() => expect(screen.getAllByText("B/L sailed").length).toBeGreaterThan(0));
    fireEvent.click(screen.getByTestId("mail-new"));
    const panel = screen.getByTestId("mail-compose");
    fireEvent.change(within(panel).getByLabelText("From"), { target: { value: "mb2" } });
    fireEvent.change(within(panel).getByLabelText("To"), { target: { value: "a@b.test" } });
    fireEvent.change(within(panel).getByLabelText("Cc"), { target: { value: "c@d.test" } });
    fireEvent.change(within(panel).getByLabelText("Subject"), { target: { value: "Hello" } });
    fireEvent.change(panel.querySelector("textarea")!, { target: { value: "Body" } });
    fireEvent.click(within(panel).getByRole("button", { name: /Send/ }));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/erp/email/mb2/send")).toBe(true));
    const send = calls.find((c) => c.url === "/api/erp/email/mb2/send")!;
    expect(JSON.parse(String(send.init?.body))).toMatchObject({ to: "a@b.test", cc: "c@d.test", subject: "Hello" });
  });
});

describe("dayGroupOf", () => {
  it("puts mail into Today / Yesterday / Earlier", () => {
    const ref = new Date(2026, 11, 27, 12, 0);
    expect(dayGroupOf(new Date(2026, 11, 27, 1, 0).getTime(), ref)).toBe("today");
    expect(dayGroupOf(new Date(2026, 11, 26, 23, 0).getTime(), ref)).toBe("yesterday");
    expect(dayGroupOf(new Date(2026, 11, 20).getTime(), ref)).toBe("earlier");
    expect(dayGroupOf(0, ref)).toBe("earlier");
  });
});
