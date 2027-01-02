import { randomUUID } from "crypto";
import { saveDocumentBlob } from "@/lib/documents/document-storage";
import { safeFileName } from "@/lib/whatsapp/files";

/** "audio/ogg; codecs=opus" → "audio/ogg" */
export const plainMime = (mime: string) => mime.split(";")[0].trim().toLowerCase();

/** A file a customer sent, fetched from Meta. */
export async function fetchMetaMedia(mediaId: string, token: string): Promise<{ bytes: Buffer; mime: string | null } | null> {
  const headers = { Authorization: `Bearer ${token}` };
  const info = await fetch(`https://graph.facebook.com/v19.0/${encodeURIComponent(mediaId)}`, { headers, signal: AbortSignal.timeout(30_000) })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  if (!info?.url || new URL(info.url).protocol !== "https:") return null;
  const file = await fetch(info.url, { headers, signal: AbortSignal.timeout(60_000) }).catch(() => null);
  if (!file?.ok) return null;
  return { bytes: Buffer.from(await file.arrayBuffer()), mime: info.mime_type ?? null };
}

/** Meta deletes a customer's file after a while, so the ERP keeps its own copy. Never stops the message itself. */
export async function keepCopy(supabase: any, message: { id: string; raw_payload: Record<string, unknown>; media_filename?: string | null }, file: { bytes: Buffer; mime: string }) {
  try {
    const name = safeFileName(message.media_filename ?? `file.${file.mime.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "bin"}`);
    const saved = await saveDocumentBlob({ storageKey: `whatsapp/${randomUUID()}/${name}`, buffer: file.bytes, contentType: file.mime });
    await supabase.from("whatsapp_messages").update({ raw_payload: { ...message.raw_payload, storage_key: saved.storageKey } }).eq("id", message.id);
  } catch (error) {
    console.error("[WhatsApp] Could not keep a copy of a file:", error);
  }
}
