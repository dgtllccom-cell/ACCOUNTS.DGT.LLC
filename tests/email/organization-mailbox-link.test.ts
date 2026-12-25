import { describe, it, expect, vi } from "vitest";
import { linkOrganizationMailbox, type OrganizationMailboxLinkOptions } from "@/lib/api/email-link";

const base: OrganizationMailboxLinkOptions = {
  countryId: "AE",
  countryBranchId: "AE-MAIN",
  cityBranchId: "DUBAI",
  scope: "city_branch",
  displayName: "Dubai",
  emailAddress: " DuBai@dgt.llc ",
};
const existing = { id: "mailbox", scope: "city_branch", country_id: "AE", country_branch_id: "AE-MAIN", city_branch_id: "DUBAI" };
const result = (data: any, error: any = null) => ({ data, error });

function mockDb(reads: any[], write: any = result({ id: "new" }), provider: any = result(null)) {
  const lookup = vi.fn();
  reads.forEach(r => lookup.mockResolvedValueOnce(r));
  const ilike = vi.fn(() => ({ is: vi.fn(() => ({ maybeSingle: lookup })) }));
  const insert = vi.fn((_row: any) => ({ select: vi.fn(() => ({ single: vi.fn().mockResolvedValue(write) })) }));
  const select = vi.fn(() => ({ ilike }));
  const providerLookup = vi.fn().mockResolvedValue(provider);
  const domainEq = vi.fn(() => ({ is: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: providerLookup })) })) }));
  const update = vi.fn(() => { throw new Error("Existing mailbox must not be modified"); });
  const db = { from: vi.fn((table: string) => table === "erp_email_accounts"
    ? { select, insert, update } : { select: vi.fn(() => ({ eq: domainEq })) }) };
  return { db, insert, update, ilike, domainEq, providerLookup };
}

describe("organization mailbox registration", () => {
  it("registers a new DGT city mailbox with its exact hierarchy and canonical provider, without generated passwords", async () => {
    const { db, insert } = mockDb([result(null)]);
    const ensure = vi.fn().mockResolvedValue("titan-provider");
    expect(await linkOrganizationMailbox(db, base, ensure)).toEqual({ status: "registered", accountId: "new" });
    expect(ensure).toHaveBeenCalledWith(db);
    expect(insert.mock.calls[0][0]).toMatchObject({
      provider_id: "titan-provider", email_address: "dubai@dgt.llc",
      scope: "city_branch", country_id: "AE", country_branch_id: "AE-MAIN", city_branch_id: "DUBAI", settings: {}
    });
    expect(insert.mock.calls[0][0]).not.toHaveProperty("imap_password_encrypted");
    expect(insert.mock.calls[0][0]).not.toHaveProperty("smtp_password_encrypted");
  });
  it("keeps existing same-scope credentials and settings untouched on repeated branch saves", async () => {
    const { db, insert, update } = mockDb([result(existing)]);
    const ensure = vi.fn();
    expect(await linkOrganizationMailbox(db, { ...base, settings: {} }, ensure)).toEqual({ status: "already_linked", accountId: "mailbox" });
    expect(insert).not.toHaveBeenCalled(); expect(update).not.toHaveBeenCalled(); expect(ensure).not.toHaveBeenCalled();
  });
  it.each([
    { ...existing, city_branch_id: "SHARJAH" },
    { ...existing, country_id: "PK", city_branch_id: "QUETTA" },
    { ...existing, scope: "super_admin", country_id: null, country_branch_id: null, city_branch_id: null },
    { ...existing, scope: "country_branch", city_branch_id: null },
  ])("never claims an existing mailbox belonging to any other scope", async (row) => {
    const { db, insert, update } = mockDb([result(row)]);
    expect(await linkOrganizationMailbox(db, base, vi.fn())).toEqual({ status: "conflict" });
    expect(insert).not.toHaveBeenCalled(); expect(update).not.toHaveBeenCalled();
  });
  it("does not route an external address via an unrelated DGT provider", async () => {
    const { db, insert, domainEq } = mockDb([result(null)]);
    const ensure = vi.fn();
    expect(await linkOrganizationMailbox(db, { ...base, emailAddress: "office@example.com" }, ensure)).toEqual({ status: "provider_required" });
    expect(domainEq).toHaveBeenCalledWith("domain", "example.com");
    expect(ensure).not.toHaveBeenCalled(); expect(insert).not.toHaveBeenCalled();
  });
  it("allows an explicitly configured external-domain provider without inventing credentials", async () => {
    const { db, insert } = mockDb([result(null)], result({ id:"new" }), result({ id:"external" }));
    expect(await linkOrganizationMailbox(db, { ...base, emailAddress:"office@example.com" }, vi.fn())).toEqual({status:"registered", accountId:"new"});
    expect(insert.mock.calls[0][0]).toMatchObject({ provider_id:"external" });
  });
  it("handles concurrent registration without duplicate rows or cross-scope takeover", async () => {
    const same = mockDb([result(null), result(existing)], result(null,{code:"23505"}));
    expect(await linkOrganizationMailbox(same.db, base, vi.fn().mockResolvedValue("provider"))).toEqual({ status:"already_linked", accountId:"mailbox" });
    const other = mockDb([result(null), result({...existing, city_branch_id:"SHARJAH"})], result(null,{code:"23505"}));
    expect(await linkOrganizationMailbox(other.db, base, vi.fn().mockResolvedValue("provider"))).toEqual({ status:"conflict" });
  });
  it("does not turn a saved organization into a false failed save when email infrastructure is unavailable", async () => {
    const { db, insert } = mockDb([result(null,{code:"NETWORK"})]);
    expect(await linkOrganizationMailbox(db, base, vi.fn())).toEqual({status:"unavailable"});
    expect(insert).not.toHaveBeenCalled();
  });
  it("escapes LIKE wildcard characters so one branch cannot claim a lookalike email", async () => {
    const { db, ilike } = mockDb([result(existing)]);
    await linkOrganizationMailbox(db, { ...base, emailAddress:"branch_one@dgt.llc" }, vi.fn());
    expect(ilike).toHaveBeenCalledWith("email_address", "branch\\_one@dgt.llc");
  });
  it("does not fabricate a missing address or accept invalid organizational scope", async () => {
    const { db } = mockDb([]);
    expect(await linkOrganizationMailbox(db, {...base, emailAddress:""}, vi.fn())).toEqual({status:"not_requested"});
    expect(await linkOrganizationMailbox(db, {...base, countryBranchId:null}, vi.fn())).toEqual({status:"invalid"});
    expect(db.from).not.toHaveBeenCalled();
  });
});
