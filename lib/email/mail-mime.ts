/** Pure helpers for IMAP body structures (as returned by ImapFlow). */
export interface MimeNode {
  part?: string;
  type?: string;
  size?: number;
  disposition?: string;
  parameters?: Record<string, string>;
  dispositionParameters?: Record<string, string>;
  childNodes?: MimeNode[];
}

export interface MailAttachment {
  part: string;
  filename: string;
  contentType: string;
  /** approximate decoded size in bytes */
  size: number;
}

export function mailParts(root: MimeNode | null | undefined) {
  let textPart: string | null = null;
  let htmlPart: string | null = null;
  const attachments: MailAttachment[] = [];
  const walk = (node: MimeNode) => {
    if (node.childNodes?.length && !String(node.type).startsWith("message/")) {
      node.childNodes.forEach(walk);
      return;
    }
    const part = node.part || "1";
    const contentType = String(node.type || "application/octet-stream").toLowerCase();
    const filename = node.dispositionParameters?.filename || node.parameters?.name || "";
    const isFile = node.disposition === "attachment" || Boolean(filename) || !contentType.startsWith("text/");
    if (!isFile) {
      if (contentType === "text/plain" && !textPart) textPart = part;
      else if (contentType === "text/html" && !htmlPart) htmlPart = part;
      return;
    }
    // inline pictures without a name are decoration (signatures), not files
    if (!filename && node.disposition !== "attachment") return;
    const encoded = node.size || 0;
    attachments.push({
      part,
      filename: filename || `attachment-${part}`,
      contentType,
      size: Math.round(encoded * 0.73)
    });
  };
  if (root) walk(root);
  return { textPart, htmlPart, attachments };
}

/** Readable plain text from an HTML-only mail. The result is only ever rendered as text. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** File types that are safe to show inside the browser; everything else is downloaded. */
export function canPreview(contentType: string): boolean {
  return ["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp"].includes(contentType.toLowerCase());
}
