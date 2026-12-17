import type { ImapFlow } from "imapflow";

const CANDIDATES: Record<string, string[]> = {
  inbox: ["INBOX"],
  sent: ["Sent", "Sent Items", "[Gmail]/Sent Mail", "INBOX.Sent"],
  drafts: ["Drafts", "Draft", "INBOX.Drafts"],
  trash: ["Trash", "Deleted Items", "Deleted Messages", "INBOX.Trash"],
  archive: ["Archive", "Archived", "INBOX.Archive"],
  archived: ["Archive", "Archived", "INBOX.Archive"],
  spam: ["Spam", "Junk", "Junk Email", "INBOX.Spam"],
  starred: ["INBOX"]
};

export function isKnownFolder(folder: string): boolean {
  return Object.hasOwn(CANDIDATES, folder);
}

/** Server paths to try for a folder, the provider's own "Sent" first. */
export async function folderPaths(client: ImapFlow, folder: string): Promise<string[]> {
  const paths = [...(CANDIDATES[folder] ?? [])];
  if (folder === "sent") {
    const own = await client.list().then((l) => l.find((m) => m.specialUse === "\\Sent")?.path).catch(() => undefined);
    if (own) paths.unshift(own);
  }
  return paths;
}

export async function openFolder(client: ImapFlow, folder: string): Promise<boolean> {
  for (const path of await folderPaths(client, folder)) {
    try {
      await client.mailboxOpen(path);
      return true;
    } catch {
      // try the next name
    }
  }
  return false;
}
