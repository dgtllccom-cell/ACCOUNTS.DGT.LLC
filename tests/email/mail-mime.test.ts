import { describe, expect, it } from "vitest";
import { canPreview, htmlToText, mailParts } from "@/lib/email/mail-mime";

describe("mailParts", () => {
  it("separates the message text from the attached files", () => {
    const result = mailParts({
      type: "multipart/mixed",
      childNodes: [
        { part: "1", type: "multipart/alternative", childNodes: [
          { part: "1.1", type: "text/plain" },
          { part: "1.2", type: "text/html" }
        ] },
        { part: "2", type: "application/pdf", size: 1000, disposition: "attachment", dispositionParameters: { filename: "statement.pdf" } },
        { part: "3", type: "image/png", disposition: "inline" }
      ]
    });
    expect(result.textPart).toBe("1.1");
    expect(result.htmlPart).toBe("1.2");
    expect(result.attachments).toEqual([{ part: "2", filename: "statement.pdf", contentType: "application/pdf", size: 730 }]);
  });

  it("reads a single-part message as part 1", () => {
    expect(mailParts({ type: "text/plain" }).textPart).toBe("1");
    expect(mailParts({ type: "application/pdf", parameters: { name: "a.pdf" } }).attachments[0].part).toBe("1");
  });
});

describe("htmlToText / canPreview", () => {
  it("keeps readable text and drops markup and scripts", () => {
    expect(htmlToText("<style>a{}</style><p>Hello &amp; welcome</p><script>x()</script><div>Bye</div>")).toBe("Hello & welcome\nBye");
  });

  it("never previews HTML or SVG inside the app", () => {
    expect(canPreview("application/pdf")).toBe(true);
    expect(canPreview("text/html")).toBe(false);
    expect(canPreview("image/svg+xml")).toBe(false);
  });
});
