import React, { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
// @ts-expect-error JSX view module
import { PostedAccountCorrection } from "@/features/purchases/components/posted-account-correction.jsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | undefined;
afterEach(() => { if (root) act(() => root?.unmount()); root = undefined; document.body.replaceChildren(); vi.restoreAllMocks(); });

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 350)); });
const ledgers = [{ id: "11111111-1111-4111-8111-111111111111", code: "AE-AEDU-PS-001", name: "Al Ras Purchase & Sales" }];

function mount(onDone = () => {}) {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return String(url).includes("account-correction")
      ? new Response(JSON.stringify({ data: { purchaseOrderNo: "PB-1" } }), { status: 200 })
      : new Response(JSON.stringify({ data: { ledgers } }), { status: 200 });
  }));
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root?.render(<PostedAccountCorrection lang="en" orderId="22222222-2222-4222-8222-222222222222" version="2026-12-18T10:00:00.000Z"
    countryId="33333333-3333-4333-8333-333333333333" debitName="A · Purchase" creditName="B · Payable" onDone={onDone} />));
  return calls;
}

describe("posted bill account correction", () => {
  it("opens, loads the country's ledgers, and only enables Post once a ledger and a reason are given", async () => {
    const calls = mount();
    await act(async () => { (document.querySelector('[data-testid="acc-fix-open"]') as HTMLElement).click(); });
    await flush();
    expect(document.body.textContent).toContain("Correct the accounts of this posted bill");
    expect(calls.some((c) => c.url.includes("/api/erp/ledgers?") && c.url.includes("countryId=33333333"))).toBe(true);
    expect(document.body.textContent).toContain("AE-AEDU-PS-001 · Al Ras Purchase & Sales");
    const save = () => document.querySelector('[data-testid="acc-fix-save"]') as HTMLButtonElement;
    expect(save().disabled).toBe(true);
  });

  it("posts the chosen DR ledger with the reason and the bill's version", async () => {
    const done = vi.fn();
    const calls = mount(done);
    await act(async () => { (document.querySelector('[data-testid="acc-fix-open"]') as HTMLElement).click(); });
    await flush();
    const select = document.querySelector('[data-testid="acc-fix-debit-select"]') as HTMLSelectElement;
    const setValue = (el: HTMLSelectElement | HTMLTextAreaElement, value: string, proto: object) => {
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
    };
    await act(async () => { setValue(select, ledgers[0].id, HTMLSelectElement.prototype); });
    const reason = document.querySelector('[data-testid="acc-fix-reason"]') as HTMLTextAreaElement;
    await act(async () => { setValue(reason, "Wrong supplier account", HTMLTextAreaElement.prototype); });
    await act(async () => { (document.querySelector('[data-testid="acc-fix-save"]') as HTMLButtonElement).click(); });
    await flush();
    const post = calls.find((c) => c.url.includes("account-correction"));
    expect(post).toBeTruthy();
    expect(JSON.parse(String(post?.init?.body))).toEqual({ expectedUpdatedAt: "2026-12-18T10:00:00.000Z", reason: "Wrong supplier account", debitLedgerId: ledgers[0].id, creditLedgerId: null });
    expect(document.querySelector('[data-testid="acc-fix-done"]')).toBeTruthy();
    expect(done).toHaveBeenCalled();
  });
});
