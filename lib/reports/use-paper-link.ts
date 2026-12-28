"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fillDocumentQr, hasDocumentQr } from "@/lib/reports/document-link";

const KEY = "erp-paper-link:";
const kept = (title: string) => { try { return sessionStorage.getItem(KEY + title); } catch { return null; } };
const keep = (title: string, token: string | null) => { try { if (token) sessionStorage.setItem(KEY + title, token); else sessionStorage.removeItem(KEY + title); } catch { /* the next look simply makes a new link */ } };

async function save(html: string, title: string, token: string | null, used: boolean): Promise<{ token: string; url: string } | null> {
  try {
    const res = await fetch("/api/erp/public-document-links", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paper: { html, title, token, used } }) });
    const body = await res.json().catch(() => null);
    return res.ok && body?.data?.url && body.data.token ? { token: String(body.data.token), url: String(body.data.url) } : null;
  } catch { return null; }
}

/**
 * Saves the paper that is open in the print window and gives its html back with the code filled in. `used` is called when it is printed,
 * downloaded or sent: from then on the saved paper stays exactly as it is, and the next look gets a link of its own.
 */
export function usePaperLink(isOpen: boolean, html: string, title: string): { html: string; used: () => void } {
  const [link, setLink] = useState<{ token: string; url: string } | null>(null);
  const now = useRef({ html, title, link }); now.current = { html, title, link };
  const wants = isOpen && hasDocumentQr(html);
  useEffect(() => { if (!isOpen) setLink(null); }, [isOpen]);
  useEffect(() => {
    if (!wants) return;
    let alive = true;
    const wait = window.setTimeout(async () => { const l = await save(html, title, now.current.link?.token ?? kept(title), false); if (l) keep(title, l.token); if (alive && l) setLink((old) => (old?.url === l.url ? old : l)); }, 350);
    return () => { alive = false; window.clearTimeout(wait); };
  }, [wants, html, title]);
  const used = useCallback(() => { const { html: h, title: t, link: l } = now.current; if (!l || !hasDocumentQr(h)) return; keep(t, null); void save(h, t, l.token, true); }, []);
  const shown = useMemo(() => (link && hasDocumentQr(html) ? fillDocumentQr(html, link.url) : html), [html, link]);
  return { html: shown, used };
}
