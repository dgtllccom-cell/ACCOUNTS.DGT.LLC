import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchMetaNumbers, pickConnection } from "@/lib/whatsapp/meta-connection";

afterEach(() => vi.unstubAllGlobals());

describe("one Meta connection for the whole company", () => {
  it("takes the Super Admin's number first", () => {
    const rows = [{ waba_id: "2", access_token: "b", scope: "city_branch" }, { waba_id: "1", access_token: "a", scope: "super_admin" }];
    expect(pickConnection(rows)?.waba_id).toBe("1");
    expect(pickConnection([])).toBeNull();
  });

  it("lists Meta's numbers and sends the token only to Meta", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ json: async () => ({ data: [{ id: "149", display_phone_number: "+1 555-653-3614", verified_name: "DGT" }] }) });
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchMetaNumbers("269193572", "t")).toEqual([{ id: "149", phone: "+15556533614", verifiedName: "DGT" }]);
    expect(new URL(fetchMock.mock.calls[0][0]).host).toBe("graph.facebook.com");
  });

  it("answers null when Meta refuses or the id is not digits", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ json: async () => ({ error: { message: "Authentication Error" } }) }));
    expect(await fetchMetaNumbers("269193572", "t")).toBeNull();
    expect(await fetchMetaNumbers("../me", "t")).toBeNull();
  });
});
