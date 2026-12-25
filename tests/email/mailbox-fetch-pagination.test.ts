import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mock = vi.hoisted(() => ({
  connect: vi.fn(), logout: vi.fn(), search: vi.fn(), fetchAll: vi.fn(),
  download: vi.fn(), log: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ requireErpSession: async () => ({ isSuperAdmin: true }) }));
vi.mock("@/lib/email/resolve-mailbox-account", () => ({
  resolveMailboxAccount: async () => ({
    id: "fixture-mailbox", emailAddress: "fixture@example.invalid", imapHost: "imap.example.invalid",
    imapPort: 993, imapUser: "fixture@example.invalid", imapPass: "fixture",
    scope: "super_admin",
  }),
  mailboxUnavailableReason: async () => "no_mailbox",
  MAILBOX_NO_PASSWORD_MESSAGE: "No password",
}));
vi.mock("imapflow", () => ({
  ImapFlow: class {
    connect = mock.connect;
    logout = mock.logout;
    search = mock.search;
    fetchAll = mock.fetchAll;
    download = mock.download;
  },
}));
vi.mock("@/lib/email/imap-folders", () => ({
  isKnownFolder: () => true, openFolder: async () => true,
}));
vi.mock("@/lib/email/mail-mime", () => ({
  mailParts: () => ({ textPart: "1", attachments: [] }),
  htmlToText: (html: string) => html,
}));
vi.mock("@/lib/email/log-mail-activity", () => ({ logIncomingMail: mock.log }));

import { GET } from "@/app/api/erp/email/[accountId]/fetch/route";
const params = { params: Promise.resolve({ accountId: "fixture-mailbox" }) };
const call = (before?: string) => GET(new NextRequest("http://localhost/x?folder=inbox" + (before === undefined ? "" : "&beforeUid=" + before)), params);

beforeEach(() => {
  vi.clearAllMocks();
  mock.search.mockResolvedValue(Array.from({ length: 55 }, (_, i) => i + 1));
  mock.fetchAll.mockImplementation(async (range: string) => range.split(",").map(Number).reverse().map(uid => ({
    uid, envelope: { subject: "Fixture " + uid, date: new Date("2026-01-01T00:00:00Z") }, flags: new Set(),
  })));
  mock.download.mockRejectedValue(new Error("Fixture body unavailable"));
});

describe("live IMAP fetch pagination (mock server only)", () => {
  it("keeps message headers visible when body retrieval fails, and returns stable older pages", async () => {
    const first = await call();
    expect(first.status).toBe(200);
    const data = await first.json();
    expect(data.messages.map((m: any) => m.uid)).toEqual(Array.from({ length: 50 }, (_, i) => 55 - i));
    expect(data.messages[0].subject).toBe("Fixture 55");
    expect(data.nextBeforeUid).toBe(6);
    const next = await call(String(data.nextBeforeUid));
    expect(next.status).toBe(200);
    const older = await next.json();
    expect(older.messages.map((m: any) => m.uid)).toEqual([5, 4, 3, 2, 1]);
    expect(older.nextBeforeUid).toBeNull();
    expect(mock.logout).toHaveBeenCalledTimes(2);
  });
  it("rejects an invalid UID cursor before contacting IMAP", async () => {
    expect((await call("0")).status).toBe(400);
    expect(mock.connect).not.toHaveBeenCalled();
  });
});
