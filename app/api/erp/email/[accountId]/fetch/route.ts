import { canAccessScopedMailbox } from "@/lib/email/mailbox-scope";
import { NextRequest, NextResponse } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { ImapFlow } from "imapflow";
import { resolveMailboxAccount, mailboxUnavailableReason, MAILBOX_NO_PASSWORD_MESSAGE } from "@/lib/email/resolve-mailbox-account";
import { logIncomingMail } from "@/lib/email/log-mail-activity";

export const dynamic = "force-dynamic";

export interface EmailMessage {
  id: string;
  uid: number;
  from: string;
  fromName: string;
  to: string;
  subject: string;
  date: string;
  preview: string;
  body: string;
  isRead: boolean;
  isStarred: boolean;
  hasAttachment: boolean;
  folder: string;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ accountId: string }> }
) {
  try {
    const session = await requireErpSession();
    const { accountId } = await params;
    const { searchParams } = new URL(request.url);
    const folder = (searchParams.get("folder") || "inbox").toLowerCase();

    const account = await resolveMailboxAccount(accountId);
    if (!account) {
      const reason = await mailboxUnavailableReason(accountId, session);
      return reason === "no_password"
        ? NextResponse.json({ error: MAILBOX_NO_PASSWORD_MESSAGE, code: "no_password" }, { status: 400 })
        : NextResponse.json({ error: "Mailbox not found", code: "no_mailbox" }, { status: 404 });
    }

    // Check RBAC - user must have access to this mailbox
    const canAccess = canAccessScopedMailbox(session, account);

    if (!canAccess) {
      return NextResponse.json({ error: "Mailbox not found", code: "no_mailbox" }, { status: 404 });
    }

    // Connect to IMAP (Titan: 993/SSL)
    const client = new ImapFlow({
      host: account.imapHost,
      port: account.imapPort,
      secure: true,
      auth: {
        user: account.imapUser,
        pass: account.imapPass
      },
      logger: false,
      tls: { rejectUnauthorized: false }
    });

    await client.connect();

    // Map folder names — try Titan-specific names first
    const folderMap: Record<string, string[]> = {
      inbox:    ["INBOX"],
      sent:     ["Sent", "Sent Items", "[Gmail]/Sent Mail", "INBOX.Sent"],
      drafts:   ["Drafts", "Draft", "INBOX.Drafts"],
      trash:    ["Trash", "Deleted Items", "Deleted Messages", "INBOX.Trash"],
      archive:  ["Archive", "Archived", "INBOX.Archive"],
      archived: ["Archive", "Archived", "INBOX.Archive"],
      spam:     ["Spam", "Junk", "Junk Email", "INBOX.Spam"],
      starred:  ["INBOX"]
    };

    if (!folderMap[folder]) {
      await client.logout();
      return NextResponse.json({ error: "Unknown folder" }, { status: 400 });
    }
    const candidates = [...folderMap[folder]];
    if (folder === "sent") {
      const providerSent = await client.list().then((list) => list.find((mb) => mb.specialUse === "\\Sent")?.path).catch(() => undefined);
      if (providerSent) candidates.unshift(providerSent);
    }

    let opened = false;
    for (const candidate of candidates) {
      try {
        await client.mailboxOpen(candidate);
        opened = true;
        break;
      } catch {
        // try next candidate
      }
    }
    if (!opened) {
      await client.logout();
      return NextResponse.json({ messages: [] });
    }

    // Fetch recent messages
    const searchCriteria = folder === "starred" ? { flagged: true } : { all: true };
    const searchResult = await client.search(searchCriteria);
    const uids: number[] = Array.isArray(searchResult) ? searchResult.slice(-50).reverse() : [];

    const messages: EmailMessage[] = [];

    for (const uid of uids) {
      try {
        const message = await client.fetchOne(uid, {
          source: true,
          envelope: true,
          flags: true
        });

        if (message && typeof message === "object") {
          const raw = message.source ? message.source.toString() : "";
          const bodyIndex = raw.indexOf("\r\n\r\n") !== -1 ? raw.indexOf("\r\n\r\n") + 4 : raw.indexOf("\n\n") !== -1 ? raw.indexOf("\n\n") + 2 : -1;
          const body = bodyIndex !== -1 ? raw.slice(bodyIndex) : "";

          const subject = message.envelope?.subject || "(no subject)";
          const from = message.envelope?.from?.[0]?.address || "unknown";
          const fromName = message.envelope?.from?.[0]?.name || from.split("@")[0] || "Unknown";
          const to = message.envelope?.to?.[0]?.address || account.emailAddress;
          const dateRaw = message.envelope?.date;
          const date = dateRaw instanceof Date ? dateRaw.toISOString() : typeof dateRaw === "string" ? dateRaw : new Date().toISOString();

          const hasAttachment = raw.toLowerCase().includes("content-disposition: attachment") || raw.toLowerCase().includes("filename=");
          const isRead = message.flags ? !message.flags.has("\\Unseen") : true;
          const isStarred = message.flags ? message.flags.has("\\Flagged") : false;

          messages.push({
            id: `${account.id}-${uid}`,
            uid,
            from,
            fromName,
            to,
            subject,
            date,
            preview: body.slice(0, 140).replace(/\s+/g, " ").trim() || subject,
            body,
            isRead,
            isStarred,
            hasAttachment,
            folder
          });
        }
      } catch (msgErr) {
        console.warn(`Failed to fetch message UID ${uid}:`, msgErr);
      }
    }

    await client.logout();

    // Received box for the Super Admin: remember every inbox message we have seen (once).
    if (folder === "inbox" && messages.length) {
      await logIncomingMail(
        account,
        messages.map(m => ({
          externalId: m.id,
          from: m.from,
          fromName: m.fromName,
          to: m.to,
          subject: m.subject,
          body: m.preview,
          date: m.date
        }))
      );
    }

    return NextResponse.json({ messages });
  } catch (error) {
    console.error("IMAP fetch error:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to fetch emails"
      },
      { status: 500 }
    );
  }
}
