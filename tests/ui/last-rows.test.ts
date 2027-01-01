import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetRows, keepRows, lastRows } from "@/lib/api/last-rows";

afterEach(() => { forgetRows(); vi.useRealTimers(); });

describe("last rows of a table", () => {
  it("returns what was kept, per key", () => {
    keepRows("a", [1]);
    expect(lastRows("a")).toEqual([1]);
    expect(lastRows("b")).toBeNull();
  });
  it("forgets everything on log out", () => {
    keepRows("a", [1]);
    forgetRows();
    expect(lastRows("a")).toBeNull();
  });
  it("drops rows older than ten minutes", () => {
    vi.useFakeTimers();
    keepRows("a", [1]);
    vi.advanceTimersByTime(11 * 60_000);
    expect(lastRows("a")).toBeNull();
  });
});
