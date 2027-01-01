import { beforeEach, expect, it, vi } from "vitest";

const AE = "11111111-1111-4111-8111-111111111111", PK = "22222222-2222-4222-8222-222222222222", CB = "33333333-3333-4333-8333-333333333333", CITY = "44444444-4444-4444-8444-444444444444", CITY2 = "55555555-5555-4555-8555-555555555555", WHO = "66666666-6666-4666-8666-666666666666";
const h = vi.hoisted(() => ({ country: "" }));
const at = (country_id: string, country_branch_id: string | null = null, city_branch_id: string | null = null) => ({ country_id, country_branch_id, city_branch_id });
vi.mock("@/lib/db/local-postgres", () => ({ withLocalPg: (run: (sql: unknown) => unknown) => run((parts: TemplateStringsArray) => {
  const q = parts.join("?");
  if (/FROM public\.customers c/.test(q)) return Promise.resolve([{ id: WHO, customer_name: "Hamid", country_id: h.country, person_code: "PER-1" }]);
  if (/FROM public\.companies/.test(q)) return Promise.resolve([{ id: "c1", name: "A", owner_person_id: WHO, ...at(AE) }, { id: "c2", name: "B", owner_person_id: WHO, ...at(PK) }]);
  if (/FROM public\.employees/.test(q)) return Promise.resolve([{ id: "e1", employee_code: "E1", person_master_id: WHO, customer_name: "Hamid", ...at(AE, CB, CITY2) }]);
  if (/FROM public\.banks/.test(q)) return Promise.resolve([{ id: "b1", bank_name: "X", owner_person_id: WHO, country_id: PK }]);
  if (/FROM public\.enterprise_accounts/.test(q)) return Promise.resolve([{ id: "a1", code: "1", name: "one", ...at(AE, CB, CITY) }, { id: "a2", code: "2", name: "two", ...at(AE, CB, CITY2) }, { id: "a3", code: "3", name: "three", ...at(PK) }]);
  return Promise.resolve([]);
}) }));
vi.mock("@/lib/i18n/localize-records", () => ({ localizeRecordNames: async (x: unknown) => x, localizeRecordFields: async (x: unknown) => x, translationMatchSet: async () => null }));
import { party360Service } from "@/lib/services/party-360-service";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const user = (x: Record<string, unknown>) => ({ isSuperAdmin: false, roles: [], permissions: [], assignments: [], countryIds: [], countryBranchIds: [], cityBranchIds: [], ...x }) as any;
const read = (session: unknown) => party360Service.getParty360Summary({ customerId: WHO, lang: "en", session: session as never });
beforeEach(() => { h.country = AE; });

it("Super Admin sees every linked record", async () => {
  const s = await read(user({ isSuperAdmin: true, roles: ["super_admin"] }));
  expect(s?.accounts.map((a) => a.id)).toEqual(["a1", "a2", "a3"]); expect(s?.companies).toHaveLength(2); expect(s?.banks).toHaveLength(1); expect(s?.customerCode).toBe("PER-1");
});
it("a country user sees the records of the own country only", async () => {
  const s = await read(user({ roles: ["country_admin"], countryIds: [AE] }));
  expect(s?.accounts.map((a) => a.id)).toEqual(["a1", "a2"]); expect(s?.companies.map((c) => c.id)).toEqual(["c1"]); expect(s?.banks).toHaveLength(0); expect(s?.employees).toHaveLength(1);
});
it("a branch user sees the accounts and staff of the own branch only", async () => {
  const s = await read(user({ roles: ["city_branch_user"], countryIds: [AE], countryBranchIds: [CB], cityBranchIds: [CITY] }));
  expect(s?.accounts.map((a) => a.id)).toEqual(["a1"]); expect(s?.employees).toHaveLength(0); expect(s?.companies.map((c) => c.id)).toEqual(["c1"]);
});
it("a customer of another country is not shown", async () => {
  h.country = PK; expect(await read(user({ roles: ["country_admin"], countryIds: [AE] }))).toBeNull();
});
