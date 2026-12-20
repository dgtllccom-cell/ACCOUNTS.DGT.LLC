import { describe, expect, it } from "vitest";
import { normalizeAccountClass } from "@/lib/accounts/account-class";

describe("normalizeAccountClass", () => {
  it("accepts A-D case-insensitively and rejects everything else", () => {
    expect(normalizeAccountClass("a")).toBe("A");
    expect(normalizeAccountClass(" d ")).toBe("D");
    expect(normalizeAccountClass("E")).toBeNull();
    expect(normalizeAccountClass(null)).toBeNull();
  });
});
