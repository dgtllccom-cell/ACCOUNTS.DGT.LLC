import { NextRequest, NextResponse } from "next/server";
import { ImapFlow } from "imapflow";
import { getErpSessionForApi } from "@/lib/auth/session";
import { resolveMailboxAccount } from "@/lib/email/resolve-mailbox-account";
import {
  configuredMailboxBackupRoot, getMailboxBackupStatus, MailboxBackupError, stepMailboxBackup,
  type BackupClient,
} from "@/lib/email/mailbox-backup";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context = { params: Promise<{ accountId: string }> };
function fail(code: string, status: number) {
  return NextResponse.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });
}
function reply(data: unknown) {
  return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
}
function backupError(error: unknown) {
  const code = error instanceof MailboxBackupError ? error.code : "incomplete";
  return fail(code, code === "not_configured" ? 503 : code === "busy" ? 409 : code === "invalid" ? 400 : 502);
}

/** Owner/Super Admin only. Historical archive remains private on the VPS. */
export async function GET(_request: NextRequest, { params }: Context) {
  const session = await getErpSessionForApi();
  if (!session?.isSuperAdmin) return fail("forbidden", 403);
  const { accountId } = await params;
  if (!UUID.test(accountId)) return fail("invalid", 400);
  try {
    const root = await configuredMailboxBackupRoot();
    return reply(await getMailboxBackupStatus(root, accountId));
  } catch (error) {
    return backupError(error);
  }
}

/** Start or resume a read-only archive. The browser requests another bounded
 * page until complete; it never downloads mailbox data or handles passwords. */
export async function POST(request: NextRequest, { params }: Context) {
  const session = await getErpSessionForApi();
  if (!session?.isSuperAdmin) return fail("forbidden", 403);
  const { accountId } = await params;
  if (!UUID.test(accountId)) return fail("invalid", 400);
  const body = await request.json().catch(() => null);
  if (body?.action !== "start" && body?.action !== "step") return fail("invalid", 400);
  let client: ImapFlow | null = null;
  try {
    const root = await configuredMailboxBackupRoot();
    const account = await resolveMailboxAccount(accountId);
    if (!account || account.id !== accountId || !account.imapPass) return fail("no_mailbox", 404);
    // DGT corporate Titan only: never send saved credentials to a user-
    // supplied hostname. Validate the configured TLS certificate.
    if (!/@dgt\.llc$/i.test(account.emailAddress) ||
        account.imapHost.toLowerCase() !== "imap.titan.email" || account.imapPort !== 993) {
      return fail("invalid", 400);
    }
    client = new ImapFlow({
      host: "imap.titan.email",
      port: 993,
      secure: true,
      auth: { user: account.imapUser, pass: account.imapPass },
      logger: false,
      tls: { rejectUnauthorized: true },
    });
    await client.connect();
    return reply(await stepMailboxBackup(root, account, client as unknown as BackupClient, body.action));
  } catch (error) {
    return backupError(error);
  } finally {
    if (client) {
      try { await client.logout(); } catch { client.close(); }
    }
  }
}
