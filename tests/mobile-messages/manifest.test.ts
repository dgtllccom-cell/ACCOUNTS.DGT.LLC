import { describe, expect, it } from "vitest";
import { GET } from "@/app/m/messages/manifest.webmanifest/route";

describe("Messages phone app manifest", () => {
  it("opens the small app, not the full ERP", async () => {
    const m = await GET().json();
    expect(m.start_url).toBe("/m/messages");
    expect(m.scope).toBe("/m/messages");
    expect(m.display).toBe("standalone");
    expect(m.icons.length).toBeGreaterThan(0);
  });
});
