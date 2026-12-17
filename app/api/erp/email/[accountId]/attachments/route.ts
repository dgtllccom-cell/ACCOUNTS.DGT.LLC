import { NextRequest, NextResponse } from "next/server";
import { ImapFlow } from "imapflow";
import { requireErpSession } from "@/lib/auth/session";
import { canAccessScopedMailbox } from "@/lib/email/mailbox-scope";
import { resolveMailboxAccount } from "@/lib/email/resolve-mailbox-account";
import { isKnownFolder, openFolder } from "@/lib/email/imap-folders";
import { canPreview, mailParts } from "@/lib/email/mail-mime";

export const dynamic = "force-dynamic";

const MAX_BYTES = 30 * 1024 * 1024;

/**
 * GET ?folder&messageId            → list the files of one message
 * GET ?folder&messageId&part[&inline=1] → the file itself (inline only for PDF and pictures)
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ accountId: string }> }) {
  let client: ImapFlow | null = null;
  try {
    const session = await requireErpSession();
    const { accountId } = await params;
    const search = new URL(request.url).searchParams;
    const folder = (search.get("folder") || "inbox").toLowerCase();
    const messageId = search.get("messageId");
    const part = search.get("part");

    if (!messageId) return NextResponse.json({ error: "messageId required" }, { status: 400 });

    const account = await resolveMailboxAccount(accountId);
    if (!account || !canAccessScopedMailbox(session, account)) {
      return NextResponse.json({ error: "Mailbox not found", code: "no_mailbox" }, { status: 404 });
    }
    if (!account.imapPass) return NextResponse.json({ error: "IMAP password not configured" }, { status: 400 });

    const uid = parseInt(messageId.split("-").pop() || "0", 10);
    if (!(uid > 0) || !isKnownFolder(folder)) return NextResponse.json({ error: "Invalid message ID" }, { status: 400 });

    client = new ImapFlow({
      host: account.imapHost,
      port: account.imapPort,
      secure: true,
      auth: { user: account.imapUser, pass: account.imapPass },
      logger: false,
      tls: { rejectUnauthorized: false }
    });
    await client.connect();
    if (!(await openFolder(client, folder))) return NextResponse.json({ error: "Message not found" }, { status: 404 });

    const message = await client.fetchOne(String(uid), { bodyStructure: true }, { uid: true });
    if (!message) return NextResponse.json({ error: "Message not found" }, { status: 404 });
    const { attachments } = mailParts(message.bodyStructure);

    if (!part) return NextResponse.json({ attachments });

    const file = attachments.find((a) => a.part === part);
    if (!file) return NextResponse.json({ error: "Attachment not found" }, { status: 404 });

    const { content } = await client.download(String(uid), file.part, { uid: true, maxBytes: MAX_BYTES });
    if (!content) return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
    const chunks: Buffer[] = [];
    for await (const chunk of content) chunks.push(chunk as Buffer);

    const inline = search.get("inline") === "1" && canPreview(file.contentType);
    const ascii = file.filename.replace(/[^\x20-\x7e]|["\\]/g, "_");
    return new NextResponse(new Uint8Array(Buffer.concat(chunks)), {
      headers: {
        "Content-Type": canPreview(file.contentType) ? file.contentType : "application/octet-stream",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store"
      }
    });
  } catch (error) {
    console.error("Attachment fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch attachments" }, { status: 500 });
  } finally {
    await client?.logout().catch(() => undefined);
  }
}
