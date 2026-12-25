import { describe, it, expect } from "vitest";
import { splitMailBody, mailPreview, newestMailFirst } from "@/lib/email/mail-display";

describe("mail display", () => {
  it("shortens the visible tracking link but preserves its full destination and all surrounding text", () => {
    const url = "https://example.com/register?tracking=" + "a".repeat(120);
    const parts = splitMailBody("Hello\n" + url + ".\nRegards");
    expect(parts).toEqual([
      { kind: "text", text: "Hello\n" },
      { kind: "link", text: "example.com/…", href: url },
      { kind: "text", text: "." },
      { kind: "text", text: "\nRegards" }
    ]);
    expect(mailPreview("Hello " + url + " Regards", "")).toBe("Hello example.com/… Regards");
  });
  it("keeps short links, normal text, and unsafe schemes as inert text", () => {
    expect(splitMailBody("javascript:alert(1) <script>")).toEqual([{kind:"text",text:"javascript:alert(1) <script>"}]);
    expect(splitMailBody("https://example.com")).toEqual([{kind:"link",text:"https://example.com",href:"https://example.com"}]);
    expect(splitMailBody("https://user:secret@example.com")).toEqual([{kind:"text",text:"https://user:secret@example.com"}]);
  });
  it("orders newly loaded and older pages by date without mutating their source", () => {
    const input = [{id:"old",timestamp:100},{id:"new",timestamp:300},{id:"middle",timestamp:200}];
    expect(newestMailFirst(input).map(x=>x.id)).toEqual(["new","middle","old"]);
    expect(input.map(x=>x.id)).toEqual(["old","new","middle"]);
  });
});
