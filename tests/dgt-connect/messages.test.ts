import { describe, expect, it } from "vitest";
import { findPeople, mergeLatest, messageTime, nextLook } from "@/features/dgt-connect/messages";
import { typedMatches } from "@/lib/channels/typed-confirmation";

const m = (id: string, at: number, x: any = {}) => ({ id, createdAt: new Date(at * 1000).toISOString(), readCount: 0, deliveredCount: 1, deletedAt: null, translated: null, ...x }) as any;

describe("chat thread", () => {
  it("keeps earlier pages and a message sent a moment ago", () => {
    const shown = [m("old", 1), m("a", 5), m("mine", 9)];
    expect(mergeLatest(shown, [m("a", 5), m("b", 7)]).map((x) => x.id)).toEqual(["old", "a", "b", "mine"]);
  });
  it("changes nothing when nothing is new, and shows a read tick", () => {
    const shown = [m("a", 5)];
    expect(mergeLatest(shown, [m("a", 5)])).toBe(shown);
    expect(mergeLatest(shown, [])).toBe(shown);
    expect(mergeLatest(shown, [m("a", 5, { readCount: 1 })])[0].readCount).toBe(1);
  });
  it("finds people by name and branch", () => {
    const u = (id: string, name: string) => ({ id, name });
    const dir = { globalUsers: [u("1", "Boss")], countries: [{ name: "Land", countryUsers: [], branches: [{ name: "North", users: [u("2", "Gul Khan")] }, { name: "South", users: [u("3", "Gul Khan")] }] }] } as any;
    expect(findPeople(dir, "gul").map((p) => p.place)).toEqual(["North", "South"]);
    expect(findPeople(dir, "gul south").map((p) => p.id)).toEqual(["3"]);
    expect(findPeople(dir, " ")).toEqual([]);
    expect(findPeople(null, "gul")).toEqual([]);
  });
  it("shows the day for an older message and looks more often while open", () => {
    const now = new Date(2027, 0, 2, 15, 0);
    expect(messageTime(new Date(2027, 0, 2, 9, 5).toISOString(), now)).toBe("09:05");
    expect(messageTime(new Date(2027, 0, 1, 9, 5).toISOString(), now)).toBe("01 Jan 09:05");
    expect(nextLook({ hidden: false, open: true })).toBeLessThan(nextLook({ hidden: false, open: false }));
  });
});

describe("removing a number or mailbox", () => {
  it("needs the whole number or address", () => {
    expect(typedMatches("+1 555-000-1111", "+15550001111")).toBe(true);
    expect(typedMatches("+15550001111", "0015550001111")).toBe(true);
    expect(typedMatches("Office@Example.com", "office@example.com")).toBe(true);
    for (const wrong of ["", "yes", "+1555000111", "office@example.co"]) expect(typedMatches(wrong.includes("@") ? "office@example.com" : "+15550001111", wrong)).toBe(false);
    expect(typedMatches(undefined, undefined)).toBe(false);
  });
});
