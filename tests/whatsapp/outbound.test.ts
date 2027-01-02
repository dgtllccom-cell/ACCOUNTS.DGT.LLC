import { describe, it, expect, vi, afterEach } from "vitest";
import { checkFile } from "@/lib/whatsapp/files";
import { FREE_LIMIT } from "@/lib/whatsapp/free-only";
import { deliver } from "@/lib/whatsapp/outbound";

afterEach(() => vi.unstubAllGlobals());

describe("files WhatsApp accepts", () => {
  it("allows pictures and documents, by extension", () => {
    expect(checkFile("Bill.PDF", 1000)).toEqual({ ok: true, kind: "document", mime: "application/pdf" });
    expect(checkFile("photo.jpeg", 1000)).toMatchObject({ ok: true, kind: "image" });
  });

  it("refuses other types, empty files and files over the limit", () => {
    expect(checkFile("virus.exe", 10)).toEqual({ ok: false, code: "FILE_TYPE" });
    expect(checkFile("page.html", 10)).toEqual({ ok: false, code: "FILE_TYPE" });
    expect(checkFile("a.pdf", 0)).toEqual({ ok: false, code: "FILE_EMPTY" });
    expect(checkFile("a.png", 6 * 1024 * 1024)).toEqual({ ok: false, code: "FILE_SIZE" });
    expect(checkFile("a.pdf", 6 * 1024 * 1024)).toMatchObject({ ok: true });
  });
});

/** `wrote`: when the person last wrote; `used`: free answers already sent this month. */
function database({ wrote = new Date(), used = 0 }: { wrote?: Date | null; used?: number } = {}) {
  const inserted: any[] = [];
  const select = (_: string, options?: { head?: boolean }) => {
    const q: any = { maybeSingle: async () => ({ data: wrote && { sent_at: wrote.toISOString(), created_at: wrote.toISOString() }, error: null }) };
    for (const step of ["eq", "order", "limit", "not"]) q[step] = () => q;
    q.gte = async () => ({ count: options?.head ? used : null, error: null });
    return q;
  };
  const db = { from: () => ({ select, insert: (row: any) => (inserted.push(row), { select: () => ({ single: async () => ({ data: { id: "m1" }, error: null }) }) }) }) };
  return { db, inserted };
}
const account = { id: "a", phone_number_id: "123", access_token: "tok", country_id: null, country_branch_id: null, city_branch_id: null };

describe("sending a message", () => {
  it("records a sent message with the id Meta returned", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ messages: [{ id: "wamid.1" }] }) }));
    const { db, inserted } = database();
    const r = await deliver(db, { account, conversationId: "c", userId: "u", to: "+971544816664", content: { kind: "text", text: "hi" } });
    expect(r).toEqual({ ok: true, messageId: "m1" });
    expect(inserted[0]).toMatchObject({ status: "sent", external_message_id: "wamid.1", body: "hi" });
  });

  it("records a refused message as failed, with Meta's reason, so the chat shows it", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: { message: "Re-engagement message", code: 131047 } }) }));
    const { db, inserted } = database();
    const r = await deliver(db, { account, conversationId: "c", userId: "u", to: "+971544816664", content: { kind: "document", mediaId: "9", filename: "a.pdf", mime: "application/pdf", size: 5, storageKey: "k", caption: "x" } });
    expect(r).toEqual({ ok: false, error: "Re-engagement message", code: 131047 });
    expect(inserted[0]).toMatchObject({ status: "failed", failed_reason: "Re-engagement message", message_type: "document", media_filename: "a.pdf" });
  });

  it("never sends what Meta charges for: nobody wrote, over 24 hours ago, or the free answers are used up", async () => {
    const meta = vi.fn();
    vi.stubGlobal("fetch", meta);
    const hours = (n: number) => new Date(Date.now() - n * 3600_000);
    for (const [state, code] of [[{ wrote: null }, "WINDOW_CLOSED"], [{ wrote: hours(25) }, "WINDOW_CLOSED"], [{ wrote: hours(23.95) }, "WINDOW_CLOSED"], [{ wrote: hours(1), used: FREE_LIMIT }, "FREE_LIMIT"]] as const) {
      const { db, inserted } = database(state);
      const r = await deliver(db, { account, conversationId: "c", userId: "u", to: "+971544816664", content: { kind: "text", text: "hi" } });
      expect(r).toMatchObject({ ok: false, code });
      expect(inserted).toEqual([]);
    }
    expect(meta).not.toHaveBeenCalled();
  });

  it("sends nothing when the check itself fails", async () => {
    const meta = vi.fn();
    vi.stubGlobal("fetch", meta);
    const { db } = database({ used: undefined });
    const broken = { from: () => ({ select: (...a: [string, any]) => { const q = (db.from() as any).select(...a); q.gte = async () => ({ count: null, error: { message: "down" } }); return q; } }) };
    await expect(deliver(broken, { account, conversationId: "c", userId: "u", to: "+971544816664", content: { kind: "text", text: "hi" } })).rejects.toThrow("down");
    expect(meta).not.toHaveBeenCalled();
  });
});
