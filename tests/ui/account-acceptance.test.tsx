import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AccountsTable } from "@/components/accounts/accounts-table";
import { AccountAcceptanceBar, WaitingAccountsPanel } from "@/features/accounts/components/account-acceptance";

(globalThis as any).React = React;
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const reply = (data: any) => ({ ok: true, json: async () => ({ ok: true, data }) });

describe("accounts that wait to be accepted", () => {
  it("are red in the list, the active ones are not", () => {
    const row = (accountId: string, status: string) => ({ accountId, accountCode: accountId, accountName: accountId, status });
    render(<AccountsTable kind="setup" role="super" rows={[row("W-1", "pending_approval"), row("A-1", "active")]} total={2} title="t" loading={false} empty="" onOpen={() => undefined} actions={() => null} testId="list" />);
    const [w, a] = [...screen.getByTestId("list").querySelectorAll("tbody tr")];
    expect((w.querySelector("td") as HTMLElement).style.background).not.toBe(""); expect(w.textContent).toContain("To accept");
    expect((a.querySelector("td") as HTMLElement).style.background).toBe("");
  });
  it("the opened account shows Accept and sends it", async () => {
    const calls: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: any) => { calls.push([url, init?.body]); return reply(init?.method === "POST" ? { status: "active" } : { waiting: true, inChain: false, canDecide: true, preparedBy: "Claude", code: "W-1", name: "Sample" }); }));
    render(<AccountAcceptanceBar accountId="x" />);
    fireEvent.click(await screen.findByTestId("account-accept"));
    await waitFor(() => screen.getByTestId("account-accepted"));
    expect(calls.at(-1)).toEqual(["/api/erp/accounting/accounts/x/acceptance", JSON.stringify({ action: "accept" })]);
  });
  it("the first approval of a shipping account is not called active", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: any) => reply(init?.method === "POST" ? { status: "pending_approval" } : { waiting: true, inChain: true, canDecide: true, preparedBy: "N", code: "W-1", name: "Sample" })));
    render(<AccountAcceptanceBar accountId="x" />);
    fireEvent.click(await screen.findByTestId("account-accept"));
    expect((await screen.findByTestId("account-accepted")).textContent).toContain("waits for the next approver");
  });
  it("an active account shows no bar", async () => {
    const f = vi.fn(async () => reply({ waiting: false })); vi.stubGlobal("fetch", f);
    const { container } = render(<AccountAcceptanceBar accountId="x" />);
    await waitFor(() => expect(f).toHaveBeenCalled()); expect(container.textContent).toBe("");
  });
  it("the opened account shows country, branch, section and numbers before it is accepted", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ waiting: true, inChain: false, canDecide: true, preparedBy: "N", code: "W-1", name: "Sample", country: "Pakistan", branch: "Chaman", domain: "shipping", contacts: [{ type: "Mobile", value: "+971500000000" }] })));
    render(<AccountAcceptanceBar accountId="x" />);
    const facts = await screen.findByTestId("acceptance-facts");
    for (const text of ["Pakistan", "Chaman", "Shipping Line", "+971500000000"]) expect(facts.textContent).toContain(text);
  });
  it("accept all sends only the ticked waiting accounts, after a question", async () => {
    const urls: string[] = [], changed = vi.fn(), view = vi.fn();
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { if (url.includes("account-drafts?")) return reply({ rows: [] }); urls.push(url); return reply({ status: "active" }); }));
    const ask = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    const row = (accountId: string, status: string) => ({ accountId, accountCode: accountId, accountName: `Name ${accountId}`, status, countryName: "Pakistan" });
    render(<WaitingAccountsPanel rows={[row("W1", "pending_approval"), row("W2", "pending_approval"), row("A1", "active")]} onView={view} onChanged={changed} />);
    fireEvent.click(screen.getAllByTestId("waiting-view")[1]); expect(view).toHaveBeenCalledWith("W2", undefined);
    expect(screen.getByTestId("waiting-accounts").textContent).not.toContain("Name A1");
    fireEvent.click(screen.getByLabelText("Tick all")); fireEvent.click(screen.getByLabelText("Name W2"));
    fireEvent.click(screen.getByTestId("accept-all")); expect(urls).toEqual([]);
    fireEvent.click(screen.getByTestId("accept-all"));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(urls).toEqual(["/api/erp/accounting/accounts/W1/acceptance"]); expect(ask.mock.calls[1][0]).toContain("Name W1");
    ask.mockRestore();
  });
  it("a filled form stands in the pending table, opens as a form and is accepted through its own way", async () => {
    const urls: string[] = [], view = vi.fn(); vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { if (url.includes("account-drafts?")) return reply({ rows: [{ id: "D1", name: "Form One", country_name: "UAE", branch_name: "Dubai", contacts: [] }] }); urls.push(url); return reply({ status: "active" }); }));
    render(<WaitingAccountsPanel rows={[]} onView={view} onChanged={() => undefined} />);
    fireEvent.click(await screen.findByTestId("waiting-view")); expect(view).toHaveBeenCalledWith("D1", true);
    fireEvent.click(screen.getByLabelText("Form One")); fireEvent.click(screen.getByTestId("accept-all"));
    await waitFor(() => expect(urls).toEqual(["/api/erp/accounting/account-drafts/D1"]));
  });
});
