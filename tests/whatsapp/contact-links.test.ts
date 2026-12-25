import { describe, expect, it } from "vitest";
import { contactHref, directoryChatName, singleContactHref } from "@/features/whatsapp/components/whatsapp-directory";

describe("WhatsApp contacts: what a click opens", () => {
  it("opens the ERP inbox with the number, digits only", () => {
    expect(contactHref("whatsapp", "+971 54 481 6664")).toBe("/dashboard/messages/whatsapp?phone=971544816664");
  });
  it("retains the account name and number in the ERP chat handoff", () => {
    const name = directoryChatName({ accountName: "A & B", accountNo: "ACC-000044", ownerName: "Owner" });
    const url = new URL(contactHref("whatsapp", "+971544816664", name)!, "https://example.test");
    expect(url.pathname).toBe("/dashboard/messages/whatsapp");
    expect(url.searchParams.get("name")).toBe("A & B (ACC-000044)");
    expect(url.searchParams.get("phone")).toBe("971544816664");
    expect(directoryChatName({ accountName: "", accountNo: "", ownerName: "Owner" })).toBe("Owner");
  });
  it("opens an account name only for an unambiguous recipient", () => {
    expect(singleContactHref(["+971544816664", "971 54 481 6664"])).toBe("/dashboard/messages/whatsapp?phone=971544816664");
    expect(singleContactHref(["+971544816664", "+971544816665"])).toBeNull();
    expect(singleContactHref([])).toBeNull();
    expect(contactHref("whatsapp", "123456")).toBeNull();
    expect(contactHref("whatsapp", "1234567890123456")).toBeNull();
  });
  it("starts a phone call with the international number", () => {
    expect(contactHref("call", "+97142278608")).toBe("tel:+97142278608");
  });
  it("opens a new e-mail to the address", () => {
    expect(contactHref("email", "contacts@dgt.llc")).toBe("mailto:contacts@dgt.llc");
  });
  it("makes no link out of something that is not a number or address", () => {
    expect(contactHref("call", "12")).toBeNull();
    expect(contactHref("email", "not an email")).toBeNull();
    expect(contactHref("text", "+971544816664")).toBeNull();
  });
});
