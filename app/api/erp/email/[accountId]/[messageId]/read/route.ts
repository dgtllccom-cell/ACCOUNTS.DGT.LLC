import { canAccessScopedMailbox } from "@/lib/email/mailbox-scope";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireErpSession } from "@/lib/auth/session";
import { ImapFlow } from "imapflow";
import { resolveMailboxAccount } from "@/lib/email/resolve-mailbox-account";

export const dynamic = "force-dynamic";

const markReadSchema = z.object({
  isRead: z.boolean(),
  folder: z.string().default("inbox")
});

/**
 * PATCH /api/erp/email/[accountId]/[messageId]/read
 * Mark email as read/unread and sync with IMAP
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ accountId: string; messageId: string }> }
) {
  try {
    const session = await requireErpSession();
    const { accountId, messageId } = await params;
    const body = await request.json();

    const validation = markReadSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: validation.error.issues[0]?.message || "Validation failed" },
        { status: 400 }
      );
    }

    const account = await resolveMailboxAccount(accountId);

    if (!account) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    // RBAC check
    const canAccess = canAccessScopedMailbox(session, account);

    if (!canAccess) {
      return NextResponse.json({ error: "Mailbox not found", code: "no_mailbox" }, { status: 404 });
    }

    if (!account.imapPass) {
      return NextResponse.json(
        { error: "IMAP password not configured" },
        { status: 400 }
      );
    }

    const imapHost = account.imapHost;
    const imapPort = account.imapPort;
    const imapUser = account.imapUser;
    const imapPass = account.imapPass;

    // Connect to IMAP and mark as read/unread
    const client = new ImapFlow({
      host: imapHost,
      port: imapPort,
      secure: true,
      auth: { user: imapUser, pass: imapPass }
    });

    try {
      await client.connect();

      // Map folder name to IMAP mailbox (Titan uses simple folder names)
      const folderMap: Record<string, string> = {
        inbox: "INBOX",
        sent: "Sent",
        drafts: "Drafts",
        trash: "Trash",
        archived: "Archive",
        spam: "Spam"
      };

      const mailboxName = folderMap[validation.data.folder] || "INBOX";

      // Open mailbox
      await client.mailboxOpen(mailboxName).catch(() =>
        // Fallback for non-Gmail servers
        client.mailboxOpen(validation.data.folder)
      );

      // Extract UID from message ID (assumes format: accountId-uid)
      const uid = parseInt(messageId.split('-').pop() || '0', 10);

      if (uid > 0) {
        // Mark flag
        if (validation.data.isRead) {
          await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
        } else {
          await client.messageFlagsRemove(String(uid), ["\\Seen"], { uid: true });
        }
      }

      await client.logout();

      return NextResponse.json({
        success: true,
        messageId,
        isRead: validation.data.isRead
      });

    } catch (imapError) {
      console.error("IMAP operation failed:", imapError);
      throw imapError;
    } finally {
      if (client.mailbox) {
        await client.logout();
      }
    }

  } catch (error) {
    console.error("Mark read error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to update read status"
      },
      { status: 500 }
    );
  }
}
