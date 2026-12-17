/** A password saved in Mail Management makes the mailbox usable in the "From" list, and is never sent to the browser. */
import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const rows: Record<string, any[]> = {
  erp_email_accounts: [
    { id: "a", email_address: "one@dgt.llc", is_active: true, settings: {}, smtp_password_encrypted: "SECRET", provider: { smtp_host: "smtp.x" } },
    { id: "b", email_address: "two@dgt.llc", is_active: true, settings: {}, smtp_password_encrypted: null, provider: null },
  ],
};
const query = (table: string) => { const q: any = { then: (ok: any) => ok({ data: rows[table] ?? [], error: null }) }; for (const m of ["select", "is", "order"]) q[m] = () => q; return q; };
vi.mock("@/lib/auth/session", () => ({ requireErpSession: async () => ({ isSuperAdmin: true, assignments: [] }) }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ from: query }) }));

it("reads the encrypted password column", async () => {
  const { GET } = await import("@/app/api/erp/email/accounts/route");
  const text = await (await GET(new NextRequest("http://localhost/x"))).text();
  expect(JSON.parse(text).data.accounts.map((a: any) => a.hasPassword)).toEqual([true, false]);
  expect(text).not.toContain("SECRET");
});
