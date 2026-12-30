// @vitest-environment jsdom
import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { outsideWhatsAppLink, parsePhoneLink, parseWhatsAppLink, takeHandover } from "@/lib/whatsapp/in-app-chat";
import { WhatsAppInAppLinks } from "@/components/whatsapp-in-app-links";

(globalThis as any).React = React;
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot>, host: HTMLElement;
const native = vi.fn(() => ({}) as Window);
beforeEach(async () => {
  localStorage.clear(); native.mockClear(); window.open = native as any;
  host = document.body.appendChild(document.createElement("div")); root = createRoot(host);
  await act(async () => root.render(<><WhatsAppInAppLinks /><a id="wa" href="https://wa.me/971501234567?text=Hi%20there">w</a><a id="tel" href="tel:+971 50 123 4567">t</a><a id="out" data-whatsapp-outside href="https://wa.me/971501234567">o</a><a id="web" href="https://example.com/">x</a></>));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const click = (id: string) => { const e = new MouseEvent("click", { bubbles: true, cancelable: true }); document.getElementById(id)!.addEventListener("click", (x) => { if (!x.defaultPrevented) (x as any).untouched = true; x.preventDefault(); }, { once: true }); document.getElementById(id)!.dispatchEvent(e); return e as any; };

it("reads WhatsApp and phone links only", () => {
  expect(parseWhatsAppLink("https://api.whatsapp.com/send?phone=+92 300&text=a%26b")).toEqual({ phone: "92300", text: "a&b" });
  expect(parseWhatsAppLink("https://wa.me/?text=x")).toEqual({ phone: "", text: "x" });
  expect(parseWhatsAppLink("https://wa.me.evil.com/1")).toBeNull();
  expect(parseWhatsAppLink("/dashboard")).toBeNull();
  expect(parsePhoneLink("tel:12")).toBeNull();
  expect(outsideWhatsAppLink({ phone: "971", text: "a b" })).toBe("https://wa.me/971?text=a%20b");
});
it("a WhatsApp link opens the ERP inbox with number and message", () => {
  click("wa");
  expect(native).toHaveBeenCalledWith("/dashboard/messages/whatsapp", "erp-whatsapp");
  expect(takeHandover()).toEqual({ phone: "971501234567", text: "Hi there" });
  expect(takeHandover()).toBeNull();
});
it("a phone number opens it too", () => { click("tel"); expect(takeHandover()?.phone).toBe("971501234567"); });
it("window.open with a WhatsApp link stays inside; every other address is untouched", () => {
  window.open("https://wa.me/92300?text=ok", "_blank");
  expect(native).toHaveBeenLastCalledWith("/dashboard/messages/whatsapp", "erp-whatsapp");
  window.open("https://example.com/", "_blank", "noopener");
  expect(native).toHaveBeenLastCalledWith("https://example.com/", "_blank", "noopener");
});
it("leaves the outside link and other links alone", () => {
  expect(click("out").untouched).toBe(true); expect(click("web").untouched).toBe(true); expect(native).not.toHaveBeenCalled();
});
it("an old handover is not used", () => { click("wa"); expect(takeHandover(Date.now() + 6 * 60 * 1000)).toBeNull(); });
