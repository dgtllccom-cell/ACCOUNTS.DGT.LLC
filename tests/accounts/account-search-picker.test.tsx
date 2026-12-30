// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AccountSearchPicker } from "@/components/erp/account-search-picker";

it("lists the accounts register, with the account number", async () => {
  Object.assign(globalThis as any, { IS_REACT_ACT_ENVIRONMENT: true, React, ResizeObserver: class { observe() {} unobserve() {} disconnect() {} } });
  Element.prototype.scrollIntoView = () => {};
  const asked: string[] = [];
  globalThis.fetch = vi.fn(async (u: any) => { asked.push(String(u)); return new Response(JSON.stringify({ ok: true, data: { accounts: [{ id: "a1", account_number: "ACC-000050", code: "AE-1", name: "Clearing Agent One" }] } }), { headers: { "content-type": "application/json" } }); }) as never;
  const host = document.createElement("div"); document.body.append(host);
  await act(async () => { createRoot(host).render(<AccountSearchPicker label="Account" value="" onValueChange={() => {}} />); });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(asked.some((u) => u.includes("/api/erp/accounting/accounts"))).toBe(true);
  await act(async () => { host.querySelector("button")!.click(); });
  expect(document.body.textContent).toContain("Clearing Agent One");
  expect(document.body.textContent).toContain("ACC-000050");
});
