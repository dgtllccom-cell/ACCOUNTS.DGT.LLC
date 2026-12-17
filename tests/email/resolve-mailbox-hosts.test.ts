import { describe, it, expect, vi } from "vitest";

let row: any;
vi.mock("@/lib/supabase/admin", () => {
  const chain: any = {
    select: () => chain,
    eq: () => chain,
    ilike: () => chain,
    is: () => chain,
    maybeSingle: async () => ({ data: row })
  };
  return { createSupabaseAdminClient: () => ({ from: () => chain }) };
});
vi.mock("@/lib/crypto", () => ({ decrypt: (v: string) => v.replace("enc:", ""), encrypt: (v: string) => `enc:${v}` }));

import { resolveMailboxAccount } from "@/lib/email/resolve-mailbox-account";

const base = {
  id: "11111111-1111-1111-1111-111111111111",
  email_address: "quetta@dgt.llc",
  display_name: "Quetta",
  smtp_password_encrypted: "enc:pw",
  imap_password_encrypted: "enc:pw",
  settings: { smtpHost: "smtp.gmail.com", smtpPort: 465 },
  smtp_host: null,
  smtp_port: null
};

describe("resolveMailboxAccount hosts", () => {
  it("ignores stale legacy Gmail settings once the mailbox has a provider", async () => {
    row = { ...base, provider_id: "p1", erp_email_providers: null };
    const a = await resolveMailboxAccount(base.id);
    expect(a?.smtpHost).toBe("smtp.titan.email");
  });

  it("still honours legacy settings for old mailboxes without a provider", async () => {
    row = { ...base, provider_id: null, erp_email_providers: null };
    const a = await resolveMailboxAccount(base.id);
    expect(a?.smtpHost).toBe("smtp.gmail.com");
  });

  it("uses the SMTP port remembered on the mailbox", async () => {
    row = { ...base, provider_id: "p1", smtp_port: 587, erp_email_providers: null };
    const a = await resolveMailboxAccount(base.id);
    expect(a?.smtpPort).toBe(587);
    expect(a?.smtpSecure).toBe(false);
  });
});
