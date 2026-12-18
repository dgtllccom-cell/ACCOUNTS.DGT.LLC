import { NextRequest } from "next/server";
import { authorizeApiScope } from "@/lib/api/scope-middleware";
import { handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { readDocumentFileBuffer } from "@/lib/documents/document-storage";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { safeFileName } from "@/lib/whatsapp/files";
import { canSeeWhatsAppRow } from "@/lib/whatsapp/visibility";

// A picture or document of a chat message: the copy we sent, or the file the customer sent, fetched from Meta.
export const dynamic = "force-dynamic";
type Params = { params: Promise<{ messageId: string }> };

const SHOWN = /^(image\/(jpeg|png|webp|gif)|application\/pdf|audio\/[\w.+-]+|video\/(mp4|3gpp))$/;
const notFound = () => new Response("Not found", { status: 404 });

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const session = await requireErpSession();
    authorizeApiScope(session, { resource: "whatsapp", action: "read" });
    const { messageId } = await params;

    const supabase = createSupabaseAdminClient() as any;
    const { data: row } = await supabase
      .from("whatsapp_messages")
      .select("message_type, media_mime_type, media_filename, raw_payload, country_id, country_branch_id, city_branch_id, whatsapp_accounts:whatsapp_account_id(access_token)")
      .eq("id", messageId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!row || !canSeeWhatsAppRow(session, row)) return notFound();

    let bytes: Buffer | null = null;
    let mime: string = row.media_mime_type ?? "application/octet-stream";
    const storageKey = row.raw_payload?.storage_key;
    if (storageKey) {
      bytes = await readDocumentFileBuffer(storageKey);
    } else {
      const mediaId = row.raw_payload?.[row.message_type]?.id;
      const token = row.whatsapp_accounts?.access_token;
      if (mediaId && token) {
        const headers = { Authorization: `Bearer ${token}` };
        const info = await fetch(`https://graph.facebook.com/v19.0/${encodeURIComponent(mediaId)}`, { headers, signal: AbortSignal.timeout(30_000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        if (info?.url && new URL(info.url).protocol === "https:") {
          const file = await fetch(info.url, { headers, signal: AbortSignal.timeout(60_000) }).catch(() => null);
          if (file?.ok) {
            bytes = Buffer.from(await file.arrayBuffer());
            mime = info.mime_type ?? mime;
          }
        }
      }
    }
    if (!bytes) return notFound();

    const inline = SHOWN.test(mime) && request.nextUrl.searchParams.get("download") !== "1";
    const name = safeFileName(row.media_filename ?? `${row.message_type}.${mime.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "bin"}`);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": SHOWN.test(mime) ? mime : "application/octet-stream",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`,
        "X-Content-Type-Options": "nosniff",
        // The browser's PDF viewer does not run inside a sandboxed response; every other type stays sandboxed.
        "Content-Security-Policy": mime === "application/pdf" ? "default-src 'none'" : "default-src 'none'; sandbox",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
