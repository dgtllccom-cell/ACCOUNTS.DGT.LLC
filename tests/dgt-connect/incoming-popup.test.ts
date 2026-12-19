import { describe, expect, it } from "vitest";
import { newlyUnread } from "@/features/dgt-connect/incoming-popup";

describe("chat popup", () => {
  it("shows unread chats on first load, then only the ones that receive more", () => {
    expect(newlyUnread({}, { a: 2 })).toEqual(["a"]);
    expect(newlyUnread({ a: 2 }, { a: 2 })).toEqual([]);
    expect(newlyUnread({ a: 2 }, { a: 3, b: 1 })).toEqual(["a", "b"]);
    expect(newlyUnread({ a: 3 }, {})).toEqual([]);
  });
});
