/** Direct API requests against another branch's mailbox: refused before any mail server is contacted. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const connect = vi.fn();
const createTransport = vi.fn();
let session: any;
let account: any;

vi.mock("imapflow", () => ({ ImapFlow: class { constructor() { connect(); } } }));
vi.mock("nodemailer", () => ({ default: { createTransport: (...a: unknown[]) => createTransport(...a) } }));
vi.mock("@/lib/auth/session", () => ({ requireErpSession: async () => session }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({}) }));
vi.mock("@/lib/email/resolve-mailbox-account", () => ({
  resolveMailboxAccount: async () => account,
  mailboxUnavailableReason: async () => "no_mailbox",
  MAILBOX_NO_PASSWORD_MESSAGE: ""
}));

const branchAdmin = (countryId: string, cityBranchId: string) => ({
  isSuperAdmin: false, userId: "u", assignments: [{ role: "city_branch_admin", countryId, countryBranchId: "PK-1", cityBranchId }]
});
const quetta = { id: "a", emailAddress: "quetta@dgt.llc", countryId: "PK", countryBranchId: "PK-1", cityBranchId: "Quetta", scope: "city_branch" };
const superBox = { id: "s", emailAddress: "dgtllc@dgt.llc", countryId: null, scope: "super_admin" };

const params = { params: Promise.resolve({ accountId: "a", messageId: "a-1" }) };
const post = (body: unknown) => new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify(body) });
const patch = (body: unknown) => new NextRequest("http://localhost/x", { method: "PATCH", body: JSON.stringify(body) });
const get = () => new NextRequest("http://localhost/x?folder=inbox&query=a");

const calls: Array<[string, () => Promise<Response>]> = [
  ["fetch", async () => (await import("@/app/api/erp/email/[accountId]/fetch/route")).GET(get(), params)],
  ["search", async () => (await import("@/app/api/erp/email/[accountId]/search/route")).GET(get(), params)],
  ["attachments", async () => (await import("@/app/api/erp/email/[accountId]/attachments/route")).GET(new NextRequest("http://localhost/x?messageId=a-1"), params)],
  ["drafts", async () => (await import("@/app/api/erp/email/[accountId]/drafts/route")).GET(get(), params)],
  ["send", async () => (await import("@/app/api/erp/email/[accountId]/send/route")).POST(post({ to: "x@dgt.llc", subject: "s", body: "b" }), params)],
  ["flag", async () => (await import("@/app/api/erp/email/[accountId]/[messageId]/flag/route")).PATCH(patch({ isFlagged: true }), params)],
  ["read", async () => (await import("@/app/api/erp/email/[accountId]/[messageId]/read/route")).PATCH(patch({ isRead: true }), params)],
  ["move", async () => (await import("@/app/api/erp/email/[accountId]/[messageId]/move/route")).PATCH(patch({ action: "archive", fromFolder: "inbox", toFolder: "archived" }), params)]
];

beforeEach(() => { connect.mockClear(); createTransport.mockClear(); });

describe.each([
  ["another branch", () => branchAdmin("PK", "Chaman"), quetta],
  ["another country", () => branchAdmin("AE", "Dubai"), quetta],
  ["the Super Admin mailbox", () => branchAdmin("PK", "Quetta"), superBox]
])("direct API request for %s", (_label, who, box) => {
  it.each(calls)("%s is refused without contacting the mail server", async (_name, call) => {
    session = who();
    account = box;
    const res = await call();
    expect(res.status).toBe(404);
    expect(connect).not.toHaveBeenCalled();
    expect(createTransport).not.toHaveBeenCalled();
  });
});

describe("Delete", () => {
  it("is refused for a branch admin even on their own mailbox", async () => {
    session = branchAdmin("PK", "Quetta");
    account = quetta;
    const { PATCH } = await import("@/app/api/erp/email/[accountId]/[messageId]/move/route");
    expect((await PATCH(patch({ action: "trash", fromFolder: "inbox", toFolder: "trash" }), params)).status).toBe(403);
    expect(connect).not.toHaveBeenCalled();
  });
});
