import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AccountsTable } from "@/components/accounts/accounts-table";
import { AccountAcceptanceBar, waitingFirst } from "@/features/accounts/components/account-acceptance";

(globalThis as any).React = React;
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const reply = (data: any) => ({ ok: true, json: async () => ({ ok: true, data }) });

describe("accounts that wait to be accepted", () => {
  it("come first, the others keep their order", () => {
    expect(waitingFirst([{ id: 1, status: "active" }, { id: 2, status: "pending_approval" }, { id: 3, status: null }, { id: 4, status: "pending_approval" }] as any[]).map((r: any) => r.id)).toEqual([2, 4, 1, 3]);
  });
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
  it("an active account shows no bar", async () => {
    const f = vi.fn(async () => reply({ waiting: false })); vi.stubGlobal("fetch", f);
    const { container } = render(<AccountAcceptanceBar accountId="x" />);
    await waitFor(() => expect(f).toHaveBeenCalled()); expect(container.textContent).toBe("");
  });
});
