import { describe, expect, it } from "vitest";
import { lstat, mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { configuredMailboxBackupRoot, getMailboxBackupStatus, stepMailboxBackup, type BackupClient } from "@/lib/email/mailbox-backup";

const account = { id: "00000000-0000-4000-8000-000000000123", emailAddress: "fixture@dgt.llc" };
const raw = Buffer.from("From: fixture@example.test\r\nSubject: Test\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=test\r\n\r\n--test\r\nContent-Type: text/plain\r\n\r\nHello\r\n--test\r\nContent-Type: application/octet-stream\r\nContent-Disposition: attachment; filename=test.bin\r\nContent-Transfer-Encoding: base64\r\n\r\nAAEC/w==\r\n--test--\r\n");
function fakeClient({ count=26, badUid=false, changedValidity=false } = {}): BackupClient {
  let folder = "";
  let openCount = 0;
  return {
    async list() { return [
      { path: "INBOX", flags: new Set<string>() },
      { path: "Sent", flags: new Set<string>() },
      { path: "Container", flags: new Set(["\\Noselect"]) },
    ]; },
    async mailboxOpen(p, options) {
      expect(options.readOnly).toBe(true);
      expect(p).not.toBe("Container");
      folder = p;
      openCount++;
      return { uidValidity: changedValidity && openCount > 2 ? BigInt(200) : BigInt(100) };
    },
    async search() {
      return folder === "INBOX" ? Array.from({ length: count }, (_,i) => i+1) : [1];
    },
    async fetchOne(uid, query, options) {
      expect(options.uid).toBe(true);
      const n = Number(uid);
      return { uid: badUid ? n+1 : n, size: raw.length, ...(query.source ? {
        source: raw, flags: new Set(["\\Seen"]), internalDate: new Date("2026-01-01T00:00:00Z")
      } : {}) };
    }
  };
}

describe("private, resumable ERP mailbox archive", () => {
  it("backs up raw messages and attachments page by page, preserving separate folder UIDs and verified hashes", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(),"dgt-mail-test-"));
    try {
      expect(await configuredMailboxBackupRoot(root)).toBe(root);
      const first = await stepMailboxBackup(root, account, fakeClient(), "start");
      expect(first).toMatchObject({ status:"pending", messages:25, expected:27, folders:2 });
      expect(await getMailboxBackupStatus(root, account.id)).toMatchObject({ id:first.id, messages:25 });
      const second = await stepMailboxBackup(root, account, fakeClient(), "start");
      expect(second).toMatchObject({ id:first.id, status:"complete", messages:27, expected:27 });
      const dir = path.join(root, account.id, second.id);
      const manifest = JSON.parse(await readFile(path.join(dir,"manifest.json"),"utf8"));
      expect(manifest.status).toBe("complete");
      expect(manifest.folders.map((f:any) => f.folder)).toEqual(["INBOX", "Sent"]);
      const entries = manifest.folders.flatMap((f:any) => f.records);
      expect(new Set(entries.map((e:any)=>e.file)).size).toBe(27);
      for (const entry of entries) {
        const file = path.join(dir, entry.file);
        expect(await readFile(file)).toEqual(raw);
        expect(entry.sha256).toBe(createHash("sha256").update(raw).digest("hex"));
        expect((await lstat(file)).mode & 0o077).toBe(0);
        expect(entry.flags).toEqual(["\\Seen"]);
      }
      expect(await stepMailboxBackup(root, account, fakeClient(), "step")).toMatchObject({ id:first.id, status:"complete", messages:27 });
    } finally { await rm(root,{recursive:true,force:true}); }
  });
  it("marks UID or UIDVALIDITY mismatches as incomplete, never reporting a successful archive", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(),"dgt-mail-test-"));
    try {
      await expect(stepMailboxBackup(root, account, fakeClient({ count:1, badUid:true }), "start")).rejects.toMatchObject({code:"incomplete"});
      expect(await getMailboxBackupStatus(root,account.id)).toMatchObject({status:"failed",messages:0});
      await expect(stepMailboxBackup(root, account, fakeClient({ count:1, changedValidity:true }), "start")).rejects.toMatchObject({code:"incomplete"});
      expect(await getMailboxBackupStatus(root,account.id)).toMatchObject({status:"failed"});
    } finally { await rm(root,{recursive:true,force:true}); }
  });
  it("requires a private configured directory and refuses a concurrent export", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(),"dgt-mail-test-"));
    try {
      await expect(configuredMailboxBackupRoot("relative")).rejects.toMatchObject({code:"not_configured"});
      await mkdir(path.join(root,".backup.lock"),{mode:0o700});
      await expect(stepMailboxBackup(root,account,fakeClient(),"start")).rejects.toMatchObject({code:"busy"});
      expect(await getMailboxBackupStatus(root,account.id)).toBe(null);
    } finally { await rm(root,{recursive:true,force:true}); }
  });
});
