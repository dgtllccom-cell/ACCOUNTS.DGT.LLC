import { describe, expect, it } from "vitest";
import { canEditAccountContacts, checkContacts } from "@/lib/whatsapp/account-contacts";

describe("account contacts", () => {
  it("keeps good numbers and emails and drops repeats", () => {
    const r = checkContacts([
      { type: "WhatsApp", value: "+971 54 481 6664" },
      { type: "WhatsApp", value: "+971544816664" },
      { type: "Email", value: "A@B.com" },
      { type: "Email", value: "a@b.com" },
      { type: "Mobile", value: "  " },
    ]);
    expect(r.ok && r.contacts).toEqual([
      { type: "WhatsApp", value: "+971 54 481 6664" },
      { type: "Email", value: "A@B.com" },
    ]);
  });
  it("refuses bad input", () => {
    expect(checkContacts("x").ok).toBe(false);
    expect(checkContacts([{ type: "Email", value: "nope" }]).ok).toBe(false);
    expect(checkContacts([{ type: "Mobile", value: "abc" }]).ok).toBe(false);
    expect(checkContacts([{ type: "Fax", value: "+971544816664" }]).ok).toBe(false);
  });
  it("keeps custom labels from existing accounts", () => {
    expect(checkContacts([{ type: "Custom: Store", value: "+92 300 1234567" }]).ok).toBe(true);
  });
  it("lets admins change numbers, not ordinary users", () => {
    expect(canEditAccountContacts({ isSuperAdmin: false, roles: ["country_admin"] })).toBe(true);
    expect(canEditAccountContacts({ isSuperAdmin: false, roles: ["shipping_line_admin"] })).toBe(true);
    expect(canEditAccountContacts({ isSuperAdmin: true, roles: [] })).toBe(true);
    expect(canEditAccountContacts({ isSuperAdmin: false, roles: ["staff_user", "cashier"] })).toBe(false);
  });
});
