import { describe, expect, it } from "vitest";
import { contactHref } from "@/features/whatsapp/components/whatsapp-directory";

describe("WhatsApp contacts: what a click opens", () => {
  it("opens the ERP WhatsApp inbox on a chat with the number, digits only", () => {
    expect(contactHref("whatsapp", "+971 54 481 6664")).toBe("/dashboard/messages/whatsapp?phone=971544816664");
  });
  it("starts a phone call with the international number", () => {
    expect(contactHref("call", "+97142278608")).toBe("tel:+97142278608");
  });
  it("opens the ERP e-mail compose to the address", () => {
    expect(contactHref("email", "contacts@dgt.llc")).toBe("/dashboard/messages/email?to=contacts%40dgt.llc");
  });
  it("makes no link out of something that is not a number or address", () => {
    expect(contactHref("call", "12")).toBeNull();
    expect(contactHref("email", "not an email")).toBeNull();
    expect(contactHref("text", "+971544816664")).toBeNull();
  });
});
