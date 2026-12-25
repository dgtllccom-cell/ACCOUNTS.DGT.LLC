/** Presentation only: never change the stored mail, reply body or attachment data. */
export type MailBodyToken = { kind: "text"; text: string } | { kind: "link"; text: string; href: string };

export function splitMailBody(body: string): MailBodyToken[] {
  const result: MailBodyToken[] = [];
  const pattern = /https?:\/\/[^\s<>"']+/gi;
  let previous = 0;
  for (const match of body.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > previous) result.push({ kind: "text", text: body.slice(previous, start) });
    const raw = match[0];
    const href = raw.replace(/[.,;!?]+$/, "");
    const suffix = raw.slice(href.length);
    try {
      const url = new URL(href);
      if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password) throw new Error("invalid link");
      // Keep the complete destination on a user-activated link, not in the visible paragraph.
      const text = href.length <= 72 ? href : url.hostname + "/…";
      result.push({ kind: "link", text, href });
      if (suffix) result.push({ kind: "text", text: suffix });
    } catch {
      result.push({ kind: "text", text: raw });
    }
    previous = start + raw.length;
  }
  if (previous < body.length) result.push({ kind: "text", text: body.slice(previous) });
  return result;
}

export function mailPreview(body: string, fallback: string): string {
  return splitMailBody(body).map(part => part.text).join("").replace(/\s+/g, " ").trim().slice(0, 140) || fallback;
}

export function newestMailFirst<T extends { timestamp: number }>(items: readonly T[]): T[] {
  return [...items].sort((a,b) => b.timestamp - a.timestamp);
}
