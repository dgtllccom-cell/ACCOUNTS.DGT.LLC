import { ImapFlow } from "imapflow";
import { apiOk, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { canAccessScopedMailbox, mailboxOrganization } from "@/lib/email/mailbox-scope";
import { resolveMailboxAccount, type ResolvedMailboxAccount } from "@/lib/email/resolve-mailbox-account";
import { folderPaths } from "@/lib/email/imap-folders";

export const dynamic = "force-dynamic";

export interface MailboxStats {
  id: string;
  state: "ok" | "no_password" | "error";
  received: number;
  unread: number;
  sent: number;
}

const TIMEOUT_MS = 15_000;

async function countMailbox(account: ResolvedMailboxAccount): Promise<Omit<MailboxStats, "id">> {
  const client = new ImapFlow({
    host: account.imapHost,
    port: account.imapPort,
    secure: true,
    auth: { user: account.imapUser, pass: account.imapPass },
    logger: false,
    tls: { rejectUnauthorized: false }
  });
  client.on("error", () => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const work = async () => {
    await client.connect();
    const inbox = await client.status("INBOX", { messages: true, unseen: true });
    let sent = 0;
    for (const path of await folderPaths(client, "sent")) {
      const found = await client.status(path, { messages: true }).catch(() => null);
      if (found) {
        sent = found.messages ?? 0;
        break;
      }
    }
    await client.logout();
    return { state: "ok" as const, received: inbox.messages ?? 0, unread: inbox.unseen ?? 0, sent };
  };
  try {
    return await Promise.race([
      work(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS); })
    ]);
  } catch {
    client.close();
    return { state: "error", received: 0, unread: 0, sent: 0 };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** GET — how many mails each mailbox in the caller's scope has received and sent (live, from the mail server). */
export async function GET() {
  try {
    const session = await requireErpSession();
    const admin = createSupabaseAdminClient() as any;
    const { data, error } = await admin
      .from("erp_email_accounts")
      .select("id, country_id, country_branch_id, city_branch_id, scope")
      .is("deleted_at", null)
      .eq("is_active", true);
    if (error) throw new Error(error.message);

    const rows = (data ?? []).filter((row: any) => canAccessScopedMailbox(session, mailboxOrganization(row)));
    const mailboxes: MailboxStats[] = await Promise.all(rows.map(async (row: any) => {
      const account = await resolveMailboxAccount(row.id);
      if (!account?.imapPass) return { id: row.id, state: "no_password", received: 0, unread: 0, sent: 0 };
      return { id: row.id, ...(await countMailbox(account)) };
    }));
    return apiOk({ mailboxes });
  } catch (error) {
    return handleApiError(error);
  }
}
