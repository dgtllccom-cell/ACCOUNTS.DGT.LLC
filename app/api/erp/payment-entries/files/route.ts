import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { apiCreated, apiError, handleApiError } from "@/lib/api/response";
import { requireErpSession } from "@/lib/auth/session";
import { saveDocumentBlob } from "@/lib/documents/document-storage";
import { PAYMENT_FILE_MAX_BYTES, PAYMENT_FILE_PREFIX, PAYMENT_FILE_TYPES } from "@/lib/payments/entry-details";

const startsWith = (buffer: Buffer, ...bytes: number[]) => bytes.every((byte, index) => buffer[index] === byte);
/** The content must be what the name says: a renamed script is refused. */
function realType(buffer: Buffer) {
  if (buffer.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (startsWith(buffer, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (startsWith(buffer, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (buffer.subarray(0, 4).toString("latin1") === "RIFF" && buffer.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

/** A slip or an ID picture, uploaded before the payment is saved. It is private until a payment refers to it. */
export async function POST(request: NextRequest) {
  try {
    const session = await requireErpSession();
    const form = await request.formData();
    const file = form.get("file");
    const slot = form.get("slot") === "id" ? "id" : "slip";
    if (!(file instanceof File) || !file.size) return apiError("FILE_REQUIRED", "Choose a file.", 400);
    if (file.size > PAYMENT_FILE_MAX_BYTES) return apiError("FILE_TOO_LARGE", "The file is larger than 10 MB.", 413);
    const buffer = Buffer.from(await file.arrayBuffer());
    const type = realType(buffer);
    if (!type) return apiError("FILE_TYPE", "Only PDF, JPG, PNG or WEBP files can be attached.", 415);
    const key = `${PAYMENT_FILE_PREFIX}${session.userId}/${randomUUID()}.${PAYMENT_FILE_TYPES[type]}`;
    await saveDocumentBlob({ storageKey: key, buffer, contentType: type });
    return apiCreated({ file: { slot, key, name: file.name.slice(0, 200) || "file", type, size: file.size } });
  } catch (error) {
    return handleApiError(error);
  }
}
