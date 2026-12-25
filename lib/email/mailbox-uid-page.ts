/** IMAP UIDs are positive unsigned 32-bit integers, stable within a folder. */
const MAX_UID = 0xffffffff;
export const MAILBOX_PAGE_SIZE = 50;

export function parseMailboxBeforeUid(value: string | null): number | null {
  if (value === null) return null;
  if (!/^\d+$/.test(value)) throw new Error("Invalid mailbox cursor");
  const uid = Number(value);
  if (!Number.isSafeInteger(uid) || uid <= 0 || uid > MAX_UID) throw new Error("Invalid mailbox cursor");
  return uid;
}

export function selectMailboxUidPage(searchResult: number[] | false | undefined, beforeUid: number | null) {
  const ordered = Array.isArray(searchResult)
    ? [...new Set(searchResult.filter(uid => Number.isSafeInteger(uid) && uid > 0 && uid <= MAX_UID && (beforeUid === null || uid < beforeUid)))].sort((a, b) => b - a)
    : [];
  const uids = ordered.slice(0, MAILBOX_PAGE_SIZE);
  return { uids, nextBeforeUid: ordered.length > uids.length ? uids[uids.length - 1] : null };
}
