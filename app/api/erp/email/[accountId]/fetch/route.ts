import { canAccessScopedMailbox } from "@/lib/email/mailbox-scope";
import { NextRequest, NextResponse } from "next/server";
import { requireErpSession } from "@/lib/auth/session";
import { ImapFlow } from "imapflow";
import { resolveMailboxAccount, mailboxUnavailableReason, MAILBOX_NO_PASSWORD_MESSAGE } from "@/lib/email/resolve-mailbox-account";
import { logIncomingMail } from "@/lib/email/log-mail-activity";
import { isKnownFolder, openFolder } from "@/lib/email/imap-folders";
import { parseMailboxBeforeUid, selectMailboxUidPage } from "@/lib/email/mailbox-uid-page";
import { htmlToText, mailParts, type MailAttachment } from "@/lib/email/mail-mime";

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
  attachments: MailAttachment[];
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

    if (!isKnownFolder(folder)) {
      return NextResponse.json({ error: "Unknown folder" }, { status: 400 });
    }
    let beforeUid: number | null;
    try {
      beforeUid = parseMailboxBeforeUid(searchParams.get("beforeUid"));
    } catch {
      return NextResponse.json({ error: "Invalid mailbox cursor" }, { status: 400 });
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

    if (!(await openFolder(client, folder))) {
      await client.logout();
      return NextResponse.json({ messages: [], nextBeforeUid: null });
    }

    // Recent messages, addressed by UID so later moves cannot shift onto another mail.
    // Only the text of each mail is read here; files are fetched when someone opens or downloads them.
    const searchResult = await client.search(folder === "starred" ? { flagged: true } : { all: true }, { uid: true });
    const { uids, nextBeforeUid } = selectMailboxUidPage(searchResult ?? false, beforeUid);
    const headers = uids.length
      ? await client.fetchAll(uids.join(","), { envelope: true, flags: true, bodyStructure: true }, { uid: true })
      : [];

    const messages: EmailMessage[] = [];

    for (const message of headers.sort((a, b) => b.uid - a.uid)) {
      const uid = message.uid;
      try {
        const { textPart, htmlPart, attachments } = mailParts(message.bodyStructure);
        let body = "";
        const part = textPart ?? htmlPart;
        if (part) {
          try {
            const { content } = await client.download(String(uid), part, { uid: true, maxBytes: 100_000 });
            if (content) {
              const chunks: Buffer[] = [];
              for await (const chunk of content) chunks.push(chunk as Buffer);
              body = Buffer.concat(chunks).toString("utf8");
              if (!textPart) body = htmlToText(body);
            }
          } catch {
            // A temporarily unavailable message body must not hide the email header.
            console.warn(`Failed to read body for message UID ${uid}`);
          }
        }

        const subject = message.envelope?.subject || "(no subject)";
        const from = message.envelope?.from?.[0]?.address || "unknown";
        const fromName = message.envelope?.from?.[0]?.name || from.split("@")[0] || "Unknown";
        const to = message.envelope?.to?.[0]?.address || account.emailAddress;
        const dateRaw = message.envelope?.date;
        const date = dateRaw instanceof Date ? dateRaw.toISOString() : typeof dateRaw === "string" ? dateRaw : new Date().toISOString();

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
          isRead: message.flags ? message.flags.has("\\Seen") : true,
          isStarred: message.flags ? message.flags.has("\\Flagged") : false,
          hasAttachment: attachments.length > 0,
          attachments,
          folder
        });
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

    return NextResponse.json({ messages, nextBeforeUid });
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
