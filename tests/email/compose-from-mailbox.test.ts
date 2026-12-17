import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("features/email/components/email-workspace.tsx", "utf8");

describe("compose From list", () => {
  it("sends through the mailbox chosen in From, not the one open in the sidebar", () => {
    const compose = source.slice(source.indexOf("const handleSendCompose"), source.indexOf("const handleSendReply"));
    expect(compose).toContain("/api/erp/email/${composeMailbox.id}/send");
    expect(compose).not.toContain("selectedMailboxId");
  });

  it("uses the mailbox id as the value of each From option", () => {
    expect(source).toContain("<option key={mb.id} value={mb.id}>");
    expect(source).toContain("setComposeFromId(e.target.value)");
  });
});
