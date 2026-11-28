export type CustomerDocument = {
  type: string;
  number: string;
  upload: string;
  uploadName?: string;
  issue?: string;
  expiry?: string;
};

export const customerDocumentTypes = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

export function hasCustomerDocumentFile(document: CustomerDocument) {
  return typeof document.upload === "string"
    && customerDocumentTypes.some((type) => document.upload.startsWith(`data:${type};base64,`));
}

/** Keep scans in the scoped detail response and out of list responses and audit copies. */
export function customerNotesWithoutScans(notes: string | null | undefined) {
  if (!notes?.includes("data:")) return notes;
  try {
    const profile = JSON.parse(notes);
    if (!Array.isArray(profile?.documents)) return notes;
    let changed = false;
    const documents = profile.documents.map((document: CustomerDocument) => {
      if (!document || !hasCustomerDocumentFile(document)) return document;
      changed = true;
      return { ...document, upload: document.uploadName || "" };
    });
    return changed ? JSON.stringify({ ...profile, documents }) : notes;
  } catch {
    return notes;
  }
}
