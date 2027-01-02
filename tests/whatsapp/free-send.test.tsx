// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ownWhatsAppLink } from "@/lib/whatsapp/in-app-chat";
import { sendProblem } from "@/features/whatsapp/utils/send-problem";
import { SendMessageForm } from "@/features/whatsapp/components/send-message-form";

(globalThis as any).React = React;
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot>, host: HTMLElement;
const onSend = vi.fn(async () => {});
beforeEach(() => { onSend.mockClear(); host = document.body.appendChild(document.createElement("div")); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const show = (free: any) => act(async () => root.render(<SendMessageForm onSend={onSend} onSendFile={async () => {}} isSending={false} conversationStatus="open" phone="+971501234567" free={free} initialText="Bill 5 & thanks" />));
const own = () => host.querySelector<HTMLAnchorElement>("a[data-whatsapp-outside]")!;
const send = () => host.querySelector('button[title^="Send"]');
const enter = () => act(async () => { host.querySelector("textarea")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); });
const later = new Date(Date.now() + 3600_000).toISOString();

it("opens WhatsApp Web on a computer and the app on a phone, with the message written", () => {
  expect(ownWhatsAppLink("+971 50", "a & b", false)).toBe("https://web.whatsapp.com/send?phone=97150&text=a%20%26%20b");
  expect(ownWhatsAppLink("+971 50", "a & b", true)).toBe("https://wa.me/97150?text=a%20%26%20b");
});

it("while an answer is free, Enter sends it from the ERP", async () => {
  await show({ reason: null, freeUntil: later, used: 3, limit: 950 });
  expect(send()).not.toBeNull();
  expect(host.textContent).toContain("3 / 950");
  await enter();
  expect(onSend).toHaveBeenCalledWith({ type: "text", body: "Bill 5 & thanks" });
});

it("when it would cost money, only the person's own WhatsApp is offered, also for Enter", async () => {
  for (const free of [{ reason: "WINDOW_CLOSED", freeUntil: null, used: 0, limit: 950 }, { reason: "FREE_LIMIT", freeUntil: later, used: 950, limit: 950 }, { reason: null, freeUntil: new Date(0).toISOString(), used: 0, limit: 950 }]) {
    await show(free);
    expect(send()).toBeNull();
    expect(host.querySelector('[data-testid="wa-paid-stop"]')).not.toBeNull();
    expect(own().href).toBe("https://web.whatsapp.com/send?phone=971501234567&text=Bill%205%20%26%20thanks");
    const clicked = vi.fn((e: Event) => e.preventDefault());
    own().addEventListener("click", clicked, { once: true });
    await enter();
    expect(clicked).toHaveBeenCalled();
  }
  expect(onSend).not.toHaveBeenCalled();
});

it("says why in words", () => {
  expect(sendProblem("WINDOW_CLOSED")?.[0]).toBe("wa.free_window");
  expect(sendProblem(null, "FREE_LIMIT")?.[0]).toBe("wa.free_limit");
});

it("a message written for one person is gone when the next chat opens", async () => {
  const { ChatPanel } = await import("@/features/whatsapp/components/chat-panel");
  Element.prototype.scrollIntoView = () => {};
  const open = (id: string) => act(async () => root.render(
    <ChatPanel conversation={null} messages={[]} isLoading={false} isSending={false} error={null} onSend={onSend} onSendFile={async () => {}} onLoadMore={() => {}} onToggleContact={() => {}} showContact={false}
      detail={{ conversation: { id, status: "open", contact: { phoneNumber: "+971501234567" } } as any, erpCustomer: null, activity: [] }} />));
  const box = () => host.querySelector("textarea")!;
  await open("a");
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box(), "for A only"); box().dispatchEvent(new Event("input", { bubbles: true })); });
  await open("a");
  expect(box().value).toBe("for A only");
  await open("b");
  expect(box().value).toBe("");
});
