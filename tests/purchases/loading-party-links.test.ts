import { describe, expect, it } from "vitest";
import {
  bookingAccountNumbers, bookingTransitStops, partyNamesFromLinks, readPartyLinks, readTransitStops, routeText, transitPayload,
} from "@/lib/purchases/loading-party-links";
import { sanitizeLoadingPartyPayload } from "@/lib/purchases/loading-party-links-server";

const A1 = "11111111-1111-4111-8111-111111111111";
const A2 = "22222222-2222-4222-8222-222222222222";
const DR = "33333333-3333-4333-8333-333333333333";
const CR = "44444444-4444-4444-8444-444444444444";
const C1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const C2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const CDR = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
const CCR = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4";
const PO = "55555555-5555-4555-8555-555555555555";

describe("Issue #672 — booking route and parties of one loading", () => {
  it("defaults the transit from the booking and keeps the flat keys older readers use", () => {
    const form = { hasTransit: "yes", transitCountry: "Iran", transitCountryId: "ir", transitPort: "Bandar Abbas", transitLocationId: "ba", transitDate: "2026-12-20T00:00:00Z" };
    const stops = bookingTransitStops(form);
    expect(stops).toEqual([{ countryId: "ir", countryName: "Iran", locationId: "ba", locationName: "Bandar Abbas", date: "2026-12-20" }]);
    expect(bookingTransitStops({ hasTransit: "no" })).toEqual([]);
    const two = [...stops, { countryId: "", countryName: "Afghanistan", locationId: "", locationName: "Islam Qala", date: "" }];
    const payload = transitPayload(two);
    expect(payload.transitStops).toHaveLength(2);
    expect(payload).toMatchObject({ transitCountry: "Iran", transitPort: "Bandar Abbas", transitDate: "2026-12-20" });
    expect(readTransitStops(payload)).toHaveLength(2);
    // an older entry saved with the flat transit only
    expect(readTransitStops({ transitCountry: "Iran", transitPort: "Bandar Abbas" })).toHaveLength(1);
    expect(routeText("Shanghai", two, "Jebel Ali")).toBe("Shanghai → Bandar Abbas → Islam Qala → Jebel Ali");
  });

  it("reads the DR / CR account numbers of a booking (form, else the goods line)", () => {
    expect(bookingAccountNumbers({ form: { purchaseAccountNumber: "AE-1", salesAccountNumber: "AE-2" } })).toEqual({ dr: "AE-1", cr: "AE-2" });
    expect(bookingAccountNumbers(JSON.stringify({ form: { salesAccountNo: "AE-2" }, goodsEntries: [{ purchaseAccountNo: "AE-9" }] }))).toEqual({ dr: "AE-9", cr: "AE-2" });
  });

  it("drops a party without a real account / company id and writes the names old prints read (Exporter replaces Shipper)", () => {
    const links = readPartyLinks({
      notifyParty: { accountId: A1, accountNo: "AE-C-1", accountName: "Haji", companyId: C1, companyName: "Haji Trading LLC" },
      importer: { accountId: "x", companyId: C2 },
      exporter: { accountId: A2, accountNo: "AE-C-2", accountName: "Dalian", companyId: C2, companyName: "Dalian Goodluck" },
    });
    expect(links.importer).toBeNull();
    const names = partyNamesFromLinks(links, { consignee: "Typed earlier" });
    expect(names).toMatchObject({ notifyParty: "Haji Trading LLC", notifyPartyCompanyId: C1, consignee: "Typed earlier", shipper: "Dalian Goodluck" });
  });
});

/** A tiny fake of postgres.js: purchase_orders + the account → company links. */
function fakeSql() {
  const companiesOf: Record<string, string[]> = { [A1]: [C1], [A2]: [C2], [DR]: [CDR], [CR]: [CCR] };
  return (strings: TemplateStringsArray, ...values: any[]) => {
    const text = strings.join("?");
    if (/from public\.purchase_orders/.test(text)) return Promise.resolve([{ form_data: { form: { purchaseAccountNumber: "DR-1", salesAccountNumber: "CR-1" } } }]);
    if (/from public\.enterprise_accounts ea\s+left join/.test(text)) {
      const no = values[0];
      return Promise.resolve(no === "DR-1" ? [{ id: DR, name: "Warehouse", company_id: null, branch: "" }] : no === "CR-1" ? [{ id: CR, name: "Al Ras", company_id: null, branch: "" }] : []);
    }
    if (/account_companies/.test(text)) {
      const ids: string[] = values[0];
      return Promise.resolve(ids.flatMap((id) => (companiesOf[id] ?? []).map((c) => ({ account_id: id, id: c, name: c, country: "", city: "" }))));
    }
    return Promise.resolve([]);
  };
}

describe("Issue #672 — the server re-checks every company against its account", () => {
  const link = (accountId: string, companyId: string) => ({ accountId, accountNo: "N", accountName: "A", companyId, companyName: "Co" });

  it("stores two independent loadings with their own parties and the booking's DR / CR companies", async () => {
    const first = await sanitizeLoadingPartyPayload(fakeSql(), PO, { partyLinks: { purchaseCompanyId: CDR, salesCompanyId: CCR, notifyParty: link(A1, C1) } });
    const second = await sanitizeLoadingPartyPayload(fakeSql(), PO, { partyLinks: { exporter: link(A2, C2) } });
    expect((first as any).partyLinks).toMatchObject({ purchaseCompanyId: CDR, salesCompanyId: CCR, notifyParty: { companyId: C1 } });
    expect((second as any).partyLinks.notifyParty).toBeNull();
    expect((second as any).parties.shipper).toBe("Co");
  });

  it.each([
    ["a notify party company of another account", { notifyParty: link(A1, C2) }],
    ["a DR company that is not under the booking's purchase account", { purchaseCompanyId: C1 }],
    ["a CR company that is not under the booking's sales account", { salesCompanyId: CDR }],
  ])("refuses %s", async (_name, partyLinks) => {
    await expect(sanitizeLoadingPartyPayload(fakeSql(), PO, { partyLinks })).rejects.toMatchObject({ status: 400, code: "COMPANY_NOT_IN_ACCOUNT" });
  });

  it("leaves a payload without parties or transit exactly as it was", async () => {
    const payload = { loadedQuantity: 5 };
    expect(await sanitizeLoadingPartyPayload(fakeSql(), PO, payload)).toBe(payload);
  });
});
