import { describe, expect, it } from "vitest";
import { parseMailboxBeforeUid, selectMailboxUidPage } from "@/lib/email/mailbox-uid-page";

describe("mailbox UID pagination", () => {
  it("returns all messages in stable, bounded pages and excludes newly arrived UIDs from older pages", () => {
    const initial = Array.from({ length: 123 }, (_, i) => i + 1);
    const first = selectMailboxUidPage([...initial].reverse(), null);
    expect(first.uids).toEqual(initial.slice(73).reverse());
    expect(first.nextBeforeUid).toBe(74);
    const second = selectMailboxUidPage([...initial, 124, 125, 74, 73], first.nextBeforeUid);
    expect(second.uids).toEqual(initial.slice(23, 73).reverse());
    expect(second.nextBeforeUid).toBe(24);
    const last = selectMailboxUidPage(initial, second.nextBeforeUid);
    expect(last.uids).toEqual(initial.slice(0, 23).reverse());
    expect(last.nextBeforeUid).toBeNull();
    expect(new Set([...first.uids, ...second.uids, ...last.uids]).size).toBe(123);
  });
  it("handles empty results and sparse UID sequences after deletions", () => {
    expect(selectMailboxUidPage(false, null)).toEqual({ uids: [], nextBeforeUid: null });
    expect(selectMailboxUidPage(undefined, null)).toEqual({ uids: [], nextBeforeUid: null });
    expect(selectMailboxUidPage([1, 4, 9, 9, 12], 12)).toEqual({ uids: [9, 4, 1], nextBeforeUid: null });
  });
  it("rejects malformed, zero, negative and out-of-range cursors", () => {
    expect(parseMailboxBeforeUid(null)).toBeNull();
    expect(parseMailboxBeforeUid("4294967295")).toBe(4294967295);
    for (const value of ["", "0", "-1", "1.5", "1e3", "4294967296", "NaN"]) {
      expect(() => parseMailboxBeforeUid(value)).toThrow("Invalid mailbox cursor");
    }
  });
});
