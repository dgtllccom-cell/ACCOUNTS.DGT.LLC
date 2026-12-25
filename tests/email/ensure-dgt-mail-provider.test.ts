import { describe, expect, it, vi } from "vitest";
import { DGT_TITAN_PROVIDER, ensureDgtMailProvider } from "@/lib/email/ensure-dgt-mail-provider";

const client = (reads: any[], write?: any) => {
  const maybeSingle = vi.fn();
  reads.forEach(r => maybeSingle.mockResolvedValueOnce(r));
  const limit = vi.fn(() => ({ maybeSingle }));
  const eq = vi.fn(() => ({ limit }));
  const is = vi.fn(() => ({ eq }));
  const ilike = vi.fn(() => ({ is }));
  const select = vi.fn(() => ({ ilike }));
  const single = vi.fn().mockResolvedValue(write);
  const insert = vi.fn(() => ({ select: vi.fn(() => ({ single })) }));
  const from = vi.fn(() => ({ select, insert }));
  return { from, insert, ilike };
};

describe("DGT email provider on explicit mailbox save", () => {
  it("reuses an existing provider without overwriting its settings", async () => {
    const db = client([{ data: { id: "existing" }, error: null }]);
    expect(await ensureDgtMailProvider(db)).toBe("existing");
    expect(db.insert).not.toHaveBeenCalled();
    expect(db.ilike).toHaveBeenCalledWith("domain", "dgt.llc");
  });
  it("registers only the known Titan provider when missing, without credentials", async () => {
    const db = client([{ data: null, error: null }], { data: { id: "created" }, error: null });
    expect(await ensureDgtMailProvider(db)).toBe("created");
    expect(db.insert).toHaveBeenCalledTimes(1);
    expect(db.insert).toHaveBeenCalledWith(DGT_TITAN_PROVIDER);
    expect(DGT_TITAN_PROVIDER).toMatchObject({ domain: "dgt.llc", imap_port: 993, smtp_port: 465, security_mode: "ssl" });
    expect(JSON.stringify(DGT_TITAN_PROVIDER)).not.toContain("password");
  });
  it("reuses the concurrent insert on a unique conflict", async () => {
    const db = client([{ data: null, error: null }, { data: { id: "other-save" }, error: null }],
      { data: null, error: { code: "23505" } });
    expect(await ensureDgtMailProvider(db)).toBe("other-save");
    expect(db.insert).toHaveBeenCalledTimes(1);
  });
  it("fails closed when provider lookup fails", async () => {
    const db = client([{ data: null, error: { message: "unavailable" } }]);
    await expect(ensureDgtMailProvider(db)).rejects.toThrow("Unable to read email provider");
    expect(db.insert).not.toHaveBeenCalled();
  });
  it("does not treat other insertion errors as successful configuration", async () => {
    const db = client([{ data: null, error: null }], { data: null, error: { code: "42501" } });
    await expect(ensureDgtMailProvider(db)).rejects.toThrow("Unable to register the DGT email provider");
  });
});
