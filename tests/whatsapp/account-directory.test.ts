import { describe, it, expect } from "vitest";
import { buildAccountDirectory, type AccountDirectoryInput } from "@/lib/whatsapp/account-directory";

const input = (over: Partial<AccountDirectoryInput> = {}): AccountDirectoryInput => ({
  accounts: [], customers: [], companies: [],
  countries: new Map([["ae", { name: "United Arab Emirates", code: "971" }], ["af", { name: "Afghanistan", code: "93" }], ["pk", { name: "Pakistan", code: "92" }]]),
  mainBranches: new Map([["m1", "UAE Main"]]), cityBranches: new Map([["c1", "Dubai City Branch"]]),
  states: new Map([["s1", "Kandahar"]]), cities: new Map([["k1", "Guldak"]]),
  categoriesById: new Map(), categoriesByCode: new Map([["C", "Customer Account"]]), customerLabel: "Customer", ...over,
});

describe("WhatsApp contacts by account", () => {
  it("shows the account, its owner, where it was opened and where the party is", () => {
    const rows = buildAccountDirectory(input({
      accounts: [{
        id: "a1", account_number: "ACC-000075", name: "Ajmomat Batam Wala", category: "C", customer_id: "u1", company_id: null,
        country_id: "ae", country_branch_id: "m1", city_branch_id: "c1", address_country_id: "af", address_state_id: "s1", address_city_id: "k1",
        full_address: "Ajmomat Mundi, Wesh Border", contacts: [{ type: "Mobile", value: "070 053 5565" }, { type: "Office", value: "+971 4 227 8608" }, { type: "Email", value: "a@x.com" }],
      }],
      customers: [{ id: "u1", customer_name: "Haji Mohammad", mobile: "+93 70 053 5565", whatsapp: null, email: "haji@x.com", country_id: "af" }],
    }));
    expect(rows).toHaveLength(1);
    const r = rows[0];
    expect(r.accountWhatsapp).toEqual(["+93700535565"]);
    expect(r.accountPhones).toEqual(["+97142278608"]);
    expect(r.accountEmails).toEqual(["a@x.com"]);
    expect(r.ownerName).toBe("Haji Mohammad");
    expect(r.ownerWhatsapp).toEqual(["+93700535565"]);
    expect(r.ownerEmails).toEqual(["haji@x.com"]);
    // opened in the UAE (country + main + city branch), the party itself is in Afghanistan
    expect([r.country, r.mainBranch, r.cityBranch]).toEqual(["United Arab Emirates", "UAE Main", "Dubai City Branch"]);
    expect(r.locationShort).toBe("Guldak, Kandahar, Afghanistan");
    expect(r.locationFull).toContain("Ajmomat Mundi, Wesh Border");
    expect(r.category).toBe("Customer Account");
  });

  it("keeps a customer no account points to, and drops an account with nothing to contact", () => {
    const rows = buildAccountDirectory(input({
      accounts: [{ id: "a2", name: "Empty", contacts: [], country_id: "ae" }],
      customers: [{ id: "u2", customer_name: "Sara", mobile: "0501112222", country_id: "ae" }],
    }));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ customerOnly: true, ownerName: "Sara", ownerWhatsapp: ["+971501112222"], category: "Customer" });
  });
});
