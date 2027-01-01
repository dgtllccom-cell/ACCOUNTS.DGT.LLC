import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const CITY = "7d1205f5-77cd-47e6-a9cc-ff5c9ce1726d", SURAT = "7bc3798d-1a2f-4c94-8f9d-11168d6f9942", KUTCH = "31f599e3-3c08-40ef-9f2e-34ea2ce4d610";
const { updateCity, getDistrictById } = vi.hoisted(() => ({ updateCity: vi.fn(async (i: any) => ({ id: i.cityId })), getDistrictById: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ ErpAuthError: class extends Error {}, requireErpSession: async () => ({ isSuperAdmin: true, countryIds: [], userId: "actor" }) }));
vi.mock("@/lib/repositories/locations-repository", () => ({
  locationsRepository: { updateCity, getDistrictById, getCityById: async () => ({ id: CITY, country_id: "in", state_province_id: "gj", district_id: SURAT }) },
}));
vi.mock("@/lib/i18n/localize-records", () => ({ localizeRecordFields: vi.fn(), wantsRawRecord: () => true }));

import { PATCH } from "@/app/api/erp/locations/cities/[id]/route";
const patch = (body: object) => PATCH(new NextRequest(`http://localhost/api/erp/locations/cities/${CITY}`, { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id: CITY }) });
beforeEach(() => vi.clearAllMocks());

it("moves a city to the chosen district of its own state", async () => {
  getDistrictById.mockResolvedValue({ id: KUTCH, country_id: "in", state_province_id: "gj" });
  expect((await patch({ name: "Mundra", districtId: KUTCH })).status).toBe(200);
  expect(updateCity).toHaveBeenCalledWith(expect.objectContaining({ districtId: KUTCH }));
});
it("refuses a district of another state", async () => {
  getDistrictById.mockResolvedValue({ id: KUTCH, country_id: "in", state_province_id: "mh" });
  expect((await patch({ districtId: KUTCH })).status).toBeGreaterThanOrEqual(400);
  expect(updateCity).not.toHaveBeenCalled();
});
it("leaves the district alone when it is not sent or unchanged", async () => {
  await patch({ name: "Mundra", districtId: SURAT });
  expect(getDistrictById).not.toHaveBeenCalled();
  expect(updateCity).toHaveBeenCalledWith(expect.objectContaining({ districtId: undefined }));
});
