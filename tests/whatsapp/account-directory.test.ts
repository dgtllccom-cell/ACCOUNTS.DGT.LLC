import { describe, it, expect } from "vitest";
import { buildAccountDirectory, roleWhatsAppGroups, roleRecipientRows, type AccountDirectoryInput } from "@/lib/whatsapp/account-directory";

import { canonicalWhatsAppPhone } from "@/lib/whatsapp/phone";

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

describe("ERP WhatsApp role selection", () => {
  it("keeps E, O and C contacts separate, numbers normalized, and no invented owner number", () => {
    const groups = roleWhatsAppGroups({
      accountContacts: [{type:"WhatsApp",value:"0501112222 / 0501112223"}, {type:"Email",value:"x@example.test"}],
      ownerNumbers: ["03001112222", "+923001112223"],
      companyContacts: [{type:"WhatsApp Number",value:"+971501112222"}, {type:"Mobile",value:"0501112224"}],
      accountCode:"971", ownerCode:"92", companyCode:"971",
    });
    expect(groups).toEqual([
      {role:"E",numbers:["+971501112222","+971501112223"]},
      {role:"O",numbers:["+923001112222","+923001112223"]},
      {role:"C",numbers:["+971501112222","+971501112224"]},
    ]);
    const recipients = roleRecipientRows(groups, "Example (ACC-000044)");
    expect(recipients).toHaveLength(5);
    expect(recipients[0]).toMatchObject({numbers:["+971501112222"],names:["Example (ACC-000044) · E1 / C1"],primaryAccount:true});
    expect(recipients.filter(r => r.primaryAccount).map(r => r.numbers[0])).toEqual(["+971501112222"]);
    expect(roleRecipientRows([{role:"O",numbers:["+923001112222"]},{role:"C",numbers:["+971501112224"]}], "Owner only").some(r => r.primaryAccount)).toBe(false);
    expect(roleRecipientRows([{role:"E",numbers:["+971501112222"]},{role:"O",numbers:["+92501112222"]}], "Example")).toHaveLength(2);
    expect(canonicalWhatsAppPhone("00971 50 111 2222")).toBe("+971501112222");
    expect(canonicalWhatsAppPhone("0501112222")).toBeNull();
  });
  it("shows the linked company owner and company separately from account contacts", () => {
    const rows = buildAccountDirectory(input({
      accounts:[{id:"a",name:"Account",account_number:"ACC-1",company_id:"co",country_id:"ae",contacts:[{type:"WhatsApp",value:"0501112222"}]}],
      companies:[{id:"co",name:"Company",owner_person_id:"o",country_id:"ae",contacts:[{type:"WhatsApp",value:"0501112223"}]}],
      customers:[{id:"o",customer_name:"Owner",country_id:"pk",whatsapp:"03001112222"}],
    }));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({accountWhatsapp:["+971501112222"],ownerName:"Owner",ownerWhatsapp:["+923001112222"],companyName:"Company",companyWhatsapp:["+971501112223"]});
  });
});
