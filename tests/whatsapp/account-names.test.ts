import { describe, expect, it } from "vitest";
import { accountNamed, accountsOf, buildBook } from "@/lib/whatsapp/account-names";
import { contactName } from "@/features/whatsapp/utils/contact-name";

const book = buildBook({
  accounts: [
    { id: "1", name: "Dubai Purchase", account_number: "ACC-3", code: "AE-PS-1", contacts: [], customer_id: "p", country_id: "ae", city_branch_id: "dxb" },
    { id: "2", name: "Ajmamat", account_number: "ACC-6", code: "AE-C-2", contacts: [{ type: "whatsapp", value: "0700535565" }], country_id: "ae", address_country_id: "af", city_branch_id: "dxb" },
    { id: "3", name: "Owner's own", account_number: null, code: "AE-9", contacts: [{ type: "WhatsApp", value: "+971 54 481 6664" }], country_id: "ae", city_branch_id: "dxb" },
  ],
  customers: [{ id: "p", whatsapp: "0544816664", country_id: "ae" }],
  companies: [],
  countries: [{ id: "ae", iso2: "AE", phone_code: "+971" }, { id: "af", iso2: "AF", phone_code: "+93" }],
});
const admin = { isSuperAdmin: true, roles: [], countryIds: [], countryBranchIds: [], cityBranchIds: [] };

describe("the account behind a WhatsApp number", () => {
  it("finds the account by its own number, in the party's country", () => {
    expect(accountsOf(book, "+93700535565", admin)).toMatchObject([{ id: "2", name: "Ajmamat", number: "ACC-6", code: "AE-C-2", phones: ["+93700535565"] }]);
  });
  it("puts an account's own number before the owner's", () => {
    expect(accountsOf(book, "+971544816664", admin).map((a) => a.id)).toEqual(["3", "1"]);
  });
  it("keeps the account the chat was started from first", () => {
    expect(accountNamed(book, "+971544816664", "Dubai Purchase (ACC-3) · O1")?.id).toBe("1");
    expect(accountsOf(book, "+971544816664", admin, "1").map((a) => a.id)).toEqual(["1", "3"]);
  });
  it("does not believe an account that does not carry the number", () => {
    expect(accountNamed(book, "+93700535565", "Dubai Purchase (ACC-3)")).toBeNull();
    expect(accountNamed(book, "+971544816664", undefined)).toBeNull();
  });
  it("names no account of another branch", () => {
    expect(accountsOf(book, "+93700535565", { ...admin, isSuperAdmin: false, cityBranchIds: ["other"] })).toEqual([]);
  });
});

describe("the name on a chat", () => {
  const contact = { displayName: "+93700535565", waProfileName: "Ali", phoneNumber: "+93700535565" } as any;
  it("is the account's name and number, not the phone", () => {
    expect(contactName({ contact, erpAccounts: [{ id: "2", name: "Ajmamat", number: "ACC-6", code: "", owner: "", company: "", phones: [] }] }, "?")).toEqual({ name: "Ajmamat", account: "ACC-6", more: 0 });
  });
  it("is the WhatsApp name without an account, and the phone only when nothing else is known", () => {
    expect(contactName({ contact, erpAccounts: [] }, "?").name).toBe("Ali");
    expect(contactName({ contact: { ...contact, waProfileName: null }, erpAccounts: [] }, "?").name).toBe("+93700535565");
  });
});
