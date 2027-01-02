import { NextRequest } from "next/server";
import { z } from "zod";
import { apiError, apiOk, handleApiError } from "@/lib/api/response";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { requireErpSession } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { canonicalWhatsAppPhone } from "@/lib/whatsapp/phone";
import { checkFile } from "@/lib/whatsapp/files";
import { ChatElsewhereError, deliver, openChat, pickAccount, storeSentFile, uploadMetaMedia, type Content } from "@/lib/whatsapp/outbound";

// One message to several people. Each gets it in their own chat; WhatsApp has no group for business numbers.
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_PEOPLE = 10; // per request; the screen sends the rest in further requests
const numbers = z.array(z.string().trim().regex(/^\+?[\d\s()-]{8,20}$/)).min(1).max(MAX_PEOPLE);

export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "whatsapp", action: "create" });

    const form = await request.formData();
    let list: unknown = [];
    let names: unknown = [];
    try {
      list = JSON.parse(String(form.get("numbers") ?? "[]"));
      names = JSON.parse(String(form.get("names") ?? "[]"));
    } catch {
      // falls through to the same refusal as a wrong list
    }
    const parsed = numbers.safeParse(list);
    if (!parsed.success) return apiError("BAD_NUMBERS", `Choose 1 to ${MAX_PEOPLE} numbers`, 422);
    const canonical = parsed.data.map(canonicalWhatsAppPhone);
    if (canonical.some(phone => !phone)) return apiError("BAD_NUMBERS", "Choose valid international WhatsApp numbers", 422);
    const text = String(form.get("text") ?? "").trim().slice(0, 4096);
    const file = form.get("file");
    const hasFile = file instanceof File && file.size > 0;
    if (!text && !hasFile) return apiError("EMPTY", "Write a message or choose a file", 422);

    const supabase = createSupabaseAdminClient() as any;
    const account = await pickAccount(supabase, session);
    if (!account) return apiError("NO_ACCOUNT", "No active WhatsApp number for your branch", 422);

    let content: Content = { kind: "text", text };
    if (hasFile) {
      const checked = checkFile(file.name, file.size);
      if (!checked.ok) return apiError(checked.code, "This file cannot be sent on WhatsApp", 422);
      const bytes = Buffer.from(await file.arrayBuffer());
      const [mediaId, storageKey] = await Promise.all([uploadMetaMedia(account, bytes, checked.mime, file.name), storeSentFile(bytes, checked.mime, file.name)]);
      content = { kind: checked.kind, mediaId, filename: file.name, mime: checked.mime, size: file.size, storageKey, caption: text.slice(0, 1024) || undefined };
    }

    const nameAt = (i: number) => { const n = Array.isArray(names) ? names[i] : null; return typeof n === "string" && /\p{L}/u.test(n) ? n.slice(0, 200) : undefined; };
    const results: Array<{ phone: string; ok: boolean; error?: string; code?: number | string }> = [];
    const seen = new Set<string>();
    for (const [index, phone] of parsed.data.entries()) {
      const key = canonicalWhatsAppPhone(phone)!;
      if (seen.has(key)) continue; // the same person is never sent the message twice
      seen.add(key);
      try {
        const chat = await openChat(supabase, account, key, session, nameAt(index));
        const sent = await deliver(supabase, { account: { ...account, ...chat.scope }, conversationId: chat.conversationId, userId: session.userId, to: chat.phone, content });
        results.push(sent.ok ? { phone, ok: true } : { phone, ok: false, error: sent.error, code: sent.code });
      } catch (err) {
        results.push({ phone, ok: false, code: err instanceof ChatElsewhereError ? err.code : undefined, error: err instanceof Error ? err.message : String(err) });
      }
    }
    return apiOk({ results });
  } catch (error) {
    return handleApiError(error);
  }
}
