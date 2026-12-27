import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { isLostPath, retryLostPath } from "@/lib/db/local-postgres";

const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : []; });

describe("a pooled connection that lost its schema path", () => {
  it("never meets the numbering function without its schema", () => {
    const wrong = ["app", "lib"].flatMap(files).filter((p) => /select\s+allocate_4level_serials\(/i.test(readFileSync(p, "utf8")));
    expect(wrong).toEqual([]);
  });
  it("is tried again, and any other error is not", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let n = 0;
    expect(await retryLostPath(async () => { if (++n < 3) throw Object.assign(new Error("x"), { code: "42883" }); return "ok"; })).toBe("ok");
    expect(n).toBe(3);
    const other = vi.fn(async () => { throw Object.assign(new Error("dup"), { code: "23505" }); });
    await expect(retryLostPath(other)).rejects.toThrow("dup");
    expect(other).toHaveBeenCalledTimes(1);
    expect(isLostPath({ code: "42P01" })).toBe(true);
  }, 20_000);
});
