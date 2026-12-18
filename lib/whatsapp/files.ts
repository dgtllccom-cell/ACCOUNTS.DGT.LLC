/** Which files WhatsApp accepts, and as what. Decided by the file's extension: browsers often send no type for office files. */
export type FileKind = "image" | "document";

const TYPES: Record<string, { kind: FileKind; mime: string }> = {
  jpg: { kind: "image", mime: "image/jpeg" },
  jpeg: { kind: "image", mime: "image/jpeg" },
  png: { kind: "image", mime: "image/png" },
  pdf: { kind: "document", mime: "application/pdf" },
  doc: { kind: "document", mime: "application/msword" },
  docx: { kind: "document", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  xls: { kind: "document", mime: "application/vnd.ms-excel" },
  xlsx: { kind: "document", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  ppt: { kind: "document", mime: "application/vnd.ms-powerpoint" },
  pptx: { kind: "document", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
  txt: { kind: "document", mime: "text/plain" },
  csv: { kind: "document", mime: "text/csv" },
};

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 16 * 1024 * 1024;
export const ACCEPT = Object.keys(TYPES).map((e) => `.${e}`).join(",");

export type FileCheck = { ok: true; kind: FileKind; mime: string } | { ok: false; code: "FILE_TYPE" | "FILE_SIZE" | "FILE_EMPTY" };

export function checkFile(name: string, size: number): FileCheck {
  const found = TYPES[name.split(".").pop()?.toLowerCase() ?? ""];
  if (!found) return { ok: false, code: "FILE_TYPE" };
  if (size <= 0) return { ok: false, code: "FILE_EMPTY" };
  if (size > (found.kind === "image" ? MAX_IMAGE_BYTES : MAX_DOCUMENT_BYTES)) return { ok: false, code: "FILE_SIZE" };
  return { ok: true, kind: found.kind, mime: found.mime };
}

/** A file name that is safe in a storage path and a download header. */
export const safeFileName = (name: string) => name.replace(/[^\p{L}\p{N}._ -]+/gu, "_").replace(/^\.+/, "").slice(-120) || "file";
