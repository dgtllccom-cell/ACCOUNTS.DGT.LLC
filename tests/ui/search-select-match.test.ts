import { describe, expect, it } from "vitest";
import { matchesAllWords } from "@/components/ui/search-select";

describe("matchesAllWords", () => {
  it("finds an account when only some of its words are typed", () => {
    expect(matchesAllWords("ACC-000001 Dubai City Branch Investment Account", "Dubai Investment")).toBe(true);
    expect(matchesAllWords("AE-AEDU-C-009 Najeebullah (Najeebullah Business Account)", "najeebullah business")).toBe(true);
  });
  it("matches words in any order and ignores extra spaces", () => {
    expect(matchesAllWords("Dubai City Branch Investment Account", "  investment   dubai ")).toBe(true);
  });
  it("rejects when any word is missing", () => {
    expect(matchesAllWords("Dubai City Branch Investment Account", "Quetta Investment")).toBe(false);
  });
  it("an empty search matches everything", () => {
    expect(matchesAllWords("anything", "")).toBe(true);
  });
});
