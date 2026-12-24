import { afterEach, describe, expect, it, vi } from "vitest";
import { newUuid } from "@/lib/client/new-uuid";

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("newUuid", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("uses crypto.randomUUID when the browser has it", () => {
    vi.stubGlobal("crypto", { randomUUID: () => "11111111-2222-4333-8444-555555555555" });
    expect(newUuid()).toBe("11111111-2222-4333-8444-555555555555");
  });
  it("still returns a valid v4 UUID on a plain-http page where randomUUID is missing", () => {
    vi.stubGlobal("crypto", { getRandomValues: (a: Uint8Array) => { for (let i = 0; i < a.length; i++) a[i] = (i * 37 + 11) & 255; return a; } });
    expect(newUuid()).toMatch(V4);
  });
  it("falls back to Math.random when there is no crypto at all, and keys differ", () => {
    vi.stubGlobal("crypto", undefined);
    const a = newUuid(), b = newUuid();
    expect(a).toMatch(V4);
    expect(a).not.toBe(b);
  });
});
