import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, open, readFile, realpath, rename, rm, rmdir, statfs } from "node:fs/promises";
import path from "node:path";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_MESSAGES = 50_000;
const MAX_MESSAGE_BYTES = 50 * 1024 * 1024;
const MAX_SNAPSHOT_BYTES = 20 * 1024 * 1024 * 1024;
const DISK_RESERVE_BYTES = 256 * 1024 * 1024;
const PAGE_MESSAGES = 25;
const PAGE_MS = 15_000;

type MailboxIdentity = { id: string; emailAddress: string };
export interface BackupClient {
  list(): Promise<Array<{ path: string; flags?: Set<string> }>>;
  mailboxOpen(folder: string, options: { readOnly: true }): Promise<{ uidValidity?: bigint | number }>;
  search(query: { all: true }, options: { uid: true }): Promise<number[] | false | undefined>;
  fetchOne(uid: string, query: Record<string, boolean>, options: { uid: true }): Promise<any>;
}
type MailRecord = { uid: number; file: string; sha256: string; bytes: number; flags: string[]; internalDate: string | null };
type FolderState = { folder: string; directory: string; uidValidity: string; uids: number[]; records: MailRecord[]; newArrivals?: number };
type Snapshot = {
  format: "dgt-eml-v1"; id: string; accountId: string; email: string;
  status: "pending" | "complete" | "failed"; startedAt: string; completedAt?: string;
  folders: FolderState[]; bytes: number;
};
export type BackupSummary = {
  status: Snapshot["status"]; id: string; startedAt: string; completedAt?: string;
  messages: number; expected: number; bytes: number; folders: number; newArrivals: number;
};
export class MailboxBackupError extends Error {
  constructor(public readonly code: "not_configured" | "busy" | "invalid" | "incomplete") {
    super(code);
  }
}

const assert = (condition: unknown, code: MailboxBackupError["code"] = "incomplete") => {
  if (!condition) throw new MailboxBackupError(code);
};
const hash = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
const missing = (e: unknown) => (e as NodeJS.ErrnoException)?.code === "ENOENT";
const exists = (e: unknown) => (e as NodeJS.ErrnoException)?.code === "EEXIST";

async function privateDirectory(dir: string, create = false): Promise<void> {
  if (create) {
    try { await mkdir(dir, { mode: 0o700 }); } catch (err) { if (!exists(err)) throw err; }
  }
  const info = await lstat(dir);
  assert(info.isDirectory() && !info.isSymbolicLink() && (info.mode & 0o077) === 0, "not_configured");
  if (typeof process.getuid === "function") assert(info.uid === process.getuid(), "not_configured");
}

// Deliberately no public/static path fallback. The owner supplies a private,
// persistent directory on the VPS and sizes its backup volume.
export async function configuredMailboxBackupRoot(value = process.env.DGT_MAIL_BACKUP_DIR): Promise<string> {
  assert(value && path.isAbsolute(value), "not_configured");
  const root = path.resolve(value!);
  assert(root !== path.parse(root).root && root !== process.cwd() && !root.startsWith(process.cwd() + path.sep), "not_configured");
  try {
    await privateDirectory(root);
    assert(await realpath(root) === root, "not_configured");
  } catch { throw new MailboxBackupError("not_configured"); }
  return root;
}
async function accountDirectory(root: string, accountId: string, create = false): Promise<string> {
  assert(UUID.test(accountId), "invalid");
  const dir = path.join(root, accountId);
  await privateDirectory(dir, create);
  return dir;
}
async function atomicJson(file: string, value: unknown): Promise<void> {
  const tmp = file + "." + randomUUID() + ".tmp";
  const fd = await open(tmp, "wx", 0o600);
  try {
    await fd.writeFile(JSON.stringify(value, null, 2));
    await fd.sync();
    await fd.close();
    await rename(tmp, file);
  } catch (err) {
    await fd.close().catch(() => {});
    await rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}
async function readSnapshot(dir: string): Promise<Snapshot | null> {
  let pointer: { id: string };
  try { pointer = JSON.parse(await readFile(path.join(dir, "latest.json"), "utf8")); }
  catch (err) { if (missing(err)) return null; throw err; }
  assert(UUID.test(pointer.id));
  const snapshotDir = path.join(dir, pointer.id);
  await privateDirectory(snapshotDir);
  const s = JSON.parse(await readFile(path.join(snapshotDir, "manifest.json"), "utf8")) as Snapshot;
  assert(s.id === pointer.id && s.accountId === path.basename(dir) && s.format === "dgt-eml-v1");
  return s;
}
export function backupSummary(s: Snapshot): BackupSummary {
  return {
    status: s.status, id: s.id, startedAt: s.startedAt, completedAt: s.completedAt,
    messages: s.folders.reduce((n, f) => n + f.records.length, 0),
    expected: s.folders.reduce((n, f) => n + f.uids.length, 0),
    bytes: s.bytes, folders: s.folders.length,
    newArrivals: s.folders.reduce((n, f) => n + (f.newArrivals ?? 0), 0),
  };
}
export async function getMailboxBackupStatus(root: string, accountId: string): Promise<BackupSummary | null> {
  try {
    const dir = await accountDirectory(root, accountId);
    const s = await readSnapshot(dir);
    return s ? backupSummary(s) : null;
  } catch (err) { if (missing(err)) return null; throw err; }
}
function validUids(values: number[] | false | undefined): number[] {
  assert(Array.isArray(values) && values.every(n => Number.isSafeInteger(n) && n > 0));
  return [...new Set(values as number[])].sort((a,b) => a-b);
}
async function openReadOnly(client: BackupClient, folder: string): Promise<string> {
  const box = await client.mailboxOpen(folder, { readOnly: true });
  const validity = box.uidValidity?.toString();
  assert(validity && /^\d+$/.test(validity));
  return validity!;
}
async function saveMessage(root: string, accountDir: string, snapshot: Snapshot, folder: FolderState, uid: number, client: BackupClient): Promise<void> {
  const sizeInfo = await client.fetchOne(String(uid), { uid: true, size: true }, { uid: true });
  assert(sizeInfo && sizeInfo.uid === uid && Number.isSafeInteger(sizeInfo.size) &&
    sizeInfo.size >= 0 && sizeInfo.size <= MAX_MESSAGE_BYTES && snapshot.bytes + sizeInfo.size <= MAX_SNAPSHOT_BYTES);
  const free = await statfs(root);
  assert(free.bavail * free.bsize >= DISK_RESERVE_BYTES + sizeInfo.size);
  const message = await client.fetchOne(String(uid), { uid: true, size: true, source: true, flags: true, internalDate: true }, { uid: true });
  assert(message && message.uid === uid && Buffer.isBuffer(message.source) &&
    message.source.length === sizeInfo.size && message.size === sizeInfo.size);
  const bytes: Buffer = message.source;
  const snapshotDir = path.join(accountDir, snapshot.id);
  const folderDir = path.join(snapshotDir, folder.directory);
  await privateDirectory(folderDir, true);
  const file = path.join(folderDir, String(uid) + ".eml");
  const sha = hash(bytes);
  // If a process died after writing the EML but before the manifest was
  // updated, resume only if the exact same file is already on disk.
  try {
    const fd = await open(file, "wx", 0o600);
    try { await fd.writeFile(bytes); await fd.sync(); } finally { await fd.close(); }
  } catch (err) { if (!exists(err)) throw err; }
  const fileStat = await lstat(file);
  assert(fileStat.isFile() && !fileStat.isSymbolicLink() && fileStat.size === bytes.length &&
    (fileStat.mode & 0o077) === 0 && hash(await readFile(file)) === sha);
  folder.records.push({
    uid, file: folder.directory + "/" + uid + ".eml", sha256: sha, bytes: bytes.length,
    flags: message.flags ? [...message.flags].map(String) : [],
    internalDate: message.internalDate instanceof Date ? message.internalDate.toISOString() : null,
  });
  snapshot.bytes += bytes.length;
}
async function beginSnapshot(dir: string, account: MailboxIdentity, client: BackupClient): Promise<Snapshot> {
  const listed = await client.list();
  const folders = [...new Set(listed.filter(f => ![...(f.flags ?? [])].some(flag => ["noselect", "nonexistent"].includes(flag.toLowerCase().slice(1))))
    .map(f => f.path).filter(Boolean))];
  assert(folders.some(f => f.toUpperCase() === "INBOX") && folders.length <= 1000);
  const s: Snapshot = {
    format: "dgt-eml-v1", id: randomUUID(), accountId: account.id, email: account.emailAddress.toLowerCase(),
    status: "pending", startedAt: new Date().toISOString(), folders: [], bytes: 0,
  };
  let total = 0;
  for (const folder of folders) {
    const uidValidity = await openReadOnly(client, folder);
    const uids = validUids(await client.search({ all: true }, { uid: true }));
    total += uids.length;
    assert(total <= MAX_MESSAGES);
    s.folders.push({ folder, directory: "folder-" + hash(folder).slice(0, 32), uidValidity, uids, records: [] });
  }
  await privateDirectory(path.join(dir, s.id), true);
  await atomicJson(path.join(dir, s.id, "manifest.json"), s);
  await atomicJson(path.join(dir, "latest.json"), { id: s.id });
  return s;
}

/** One bounded, resumable, read-only page. No email mutations, database
 * writes, credentials in manifests, public paths, or background jobs. */
export async function stepMailboxBackup(
  root: string, account: MailboxIdentity, client: BackupClient, action: "start" | "step"
): Promise<BackupSummary> {
  const lock = path.join(root, ".backup.lock");
  try { await mkdir(lock, { mode: 0o700 }); }
  catch (err) { if (exists(err)) throw new MailboxBackupError("busy"); throw err; }
  let snapshot: Snapshot | null = null;
  let dir: string | null = null;
  try {
    dir = await accountDirectory(root, account.id, true);
    snapshot = await readSnapshot(dir);
    if (!snapshot || snapshot.status !== "pending") {
      if (action !== "start") {
        assert(snapshot);
        return backupSummary(snapshot!);
      }
      snapshot = await beginSnapshot(dir, account, client);
    }
    assert(snapshot.email === account.emailAddress.toLowerCase());
    const manifest = path.join(dir, snapshot.id, "manifest.json");
    const started = Date.now();
    let pageCount = 0;
    for (const folder of snapshot.folders) {
      if (folder.newArrivals !== undefined) continue; // completed and verified
      assert(await openReadOnly(client, folder.folder) === folder.uidValidity);
      for (const uid of folder.uids.slice(folder.records.length)) {
        if (pageCount > 0 && (pageCount >= PAGE_MESSAGES || Date.now() - started >= PAGE_MS)) {
          await atomicJson(manifest, snapshot);
          return backupSummary(snapshot);
        }
        await saveMessage(root, dir, snapshot, folder, uid, client);
        pageCount++;
      }
      // Verify this folder did not disappear or reuse message UIDs. New
      // arrivals after the snapshot are explicitly reported, not silently
      // included in a moving target.
      assert(await openReadOnly(client, folder.folder) === folder.uidValidity);
      const ending = new Set(validUids(await client.search({ all: true }, { uid: true })));
      assert(folder.uids.every(uid => ending.has(uid)));
      folder.newArrivals = ending.size - folder.uids.length;
      await atomicJson(manifest, snapshot);
      if (pageCount >= PAGE_MESSAGES || Date.now() - started >= PAGE_MS) return backupSummary(snapshot);
    }
    snapshot.status = "complete";
    snapshot.completedAt = new Date().toISOString();
    await atomicJson(manifest, snapshot);
    return backupSummary(snapshot);
  } catch (err) {
    if (snapshot?.status === "pending" && dir) {
      snapshot.status = "failed";
      snapshot.completedAt = new Date().toISOString();
      await atomicJson(path.join(dir, snapshot.id, "manifest.json"), snapshot).catch(() => {});
    }
    throw err instanceof MailboxBackupError ? err : new MailboxBackupError("incomplete");
  } finally {
    await rmdir(lock).catch(() => {});
  }
}
