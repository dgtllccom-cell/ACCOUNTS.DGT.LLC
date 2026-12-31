"use client";

import { useCallback, useEffect, useState } from "react";

export type SourceDocument = { jobId: string; jobNo: string; filename: string; downloadUrl: string };

/**
 * Owner rule (31-Dec-2026): a Purchase Booking entered from a scanned contract cannot be transferred until the original
 * contract has been downloaded once. Bookings without a source document are not affected. Shared by Step 5 and the
 * transfer window so both doors behave the same.
 */
export function useContractDownloadGate(orderId: string | null | undefined, enabled = true) {
  const [documents, setDocuments] = useState<SourceDocument[]>([]);
  const key = orderId ? `pbk_contract_downloaded_${orderId}` : "";
  const [downloaded, setDownloaded] = useState(false);

  useEffect(() => {
    if (!orderId || !enabled) { setDocuments([]); return; }
    let alive = true;
    try { setDownloaded(window.localStorage.getItem(key) === "1"); } catch { /* storage unavailable */ }
    fetch(`/api/erp/purchases/orders/${encodeURIComponent(orderId)}/source-documents`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive) setDocuments(Array.isArray(j?.data?.documents) ? j.data.documents : []); })
      .catch(() => { if (alive) setDocuments([]); });
    return () => { alive = false; };
  }, [orderId, key, enabled]);

  const download = useCallback(() => {
    for (const doc of documents) {
      const a = document.createElement("a");
      a.href = doc.downloadUrl;
      a.download = doc.filename || "contract";
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setDownloaded(true);
    try { if (key) window.localStorage.setItem(key, "1"); } catch { /* storage unavailable */ }
  }, [documents, key]);

  return { documents, downloaded, download, required: documents.length > 0 && !downloaded };
}
