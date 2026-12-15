import { describe, it, expect, vi, beforeEach } from "vitest";

const inserts: any[] = [];
let failFirstWithUserId = false;

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({
      insert: async (row: any) => {
        inserts.push(row);
        if (failFirstWithUserId && !Array.isArray(row) && row.sender_user_id) return { error: { message: "fk" } };
        return { error: null };
      },
      select: () => ({ eq: () => ({ eq: () => ({ in: async () => ({ data: [{ external_message_id: "acc-1" }] }) }) }) })
    })
  })
}));

import { logMailActivity, logIncomingMail } from "@/lib/email/log-mail-activity";

const account = { id: "acc", emailAddress: "dubai@dgt.llc", displayName: "Dubai", countryId: "c1", cityBranchId: "b1" };

describe("mail activity log", () => {
  beforeEach(() => {
    inserts.length = 0;
    failFirstWithUserId = false;
  });

  it("records who sent what and when for outgoing mail", async () => {
    await logMailActivity({
      direction: "outgoing", account, senderUserId: "u1", senderName: "Ali", senderEmail: "dubai@dgt.llc",
      to: "x@y.com", subject: "Hi", body: "Body", actorName: "Ali"
    });
    expect(inserts[0]).toMatchObject({ direction: "outgoing", sender_user_id: "u1", recipient_to: "x@y.com", city_branch_id: "b1", delivery_status: "sent" });
    expect(inserts[0].sent_at).toBeTruthy();
  });

  it("retries without the user id when the profile foreign key rejects it", async () => {
    failFirstWithUserId = true;
    await logMailActivity({
      direction: "outgoing", account, senderUserId: "ghost", senderName: "Ali", senderEmail: "dubai@dgt.llc",
      to: "x@y.com", subject: "Hi", body: "B"
    });
    expect(inserts).toHaveLength(2);
    expect(inserts[1].sender_user_id).toBeNull();
    expect(inserts[1].audit_payload.actorUserId).toBe("ghost");
  });

  it("logs only incoming messages not seen before", async () => {
    await logIncomingMail(account, [
      { externalId: "acc-1", from: "a@b.com", fromName: "A", to: "dubai@dgt.llc", subject: "old", body: "", date: "2026-01-01T00:00:00Z" },
      { externalId: "acc-2", from: "c@d.com", fromName: "C", to: "dubai@dgt.llc", subject: "new", body: "", date: "2026-01-02T00:00:00Z" }
    ]);
    const rows = inserts[0];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ direction: "incoming", external_message_id: "acc-2", sender_email: "c@d.com" });
  });
});
