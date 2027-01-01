"use client";

/**
 * Print view of a bill (owner, 1 Jan 2027): one window for everything that is printed or sent. It is the ERP's own invoice window (DGT
 * invoice, office designs, colours, document names, language, Print → PDF / WhatsApp / e-mail), and it opens the transfer paper and the
 * two receipts as well. On a phone the whole A4 invoice is shown, only smaller. Read only.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { InvoiceDocumentView } from "@/components/invoices/invoice-document-view";
import { readRealBill } from "@/lib/invoices/real-bill";
import type { BoardKind } from "@/lib/transfer-board/model";

export function BillPrintView({ kind, id, title, busyText, actions, onClose, onMissing }: { kind: BoardKind; id: string; title: string; busyText: string; actions?: ReactNode; onClose: () => void; /** the bill's record could not be read */ onMissing: () => void }) {
  const [found, setFound] = useState<Awaited<ReturnType<typeof readRealBill>>>(null), missing = useRef(onMissing);
  missing.current = onMissing;
  useEffect(() => {
    let live = true;
    readRealBill(kind, id).then((x) => { if (!live) return; if (x) setFound(x); else missing.current(); }).catch(() => { if (live) missing.current(); });
    return () => { live = false; };
  }, [kind, id]);
  if (typeof document === "undefined") return null;
  return createPortal(found
    ? <InvoiceDocumentView isOpen onClose={onClose} title={title} source={found.source} record={found.bill.record} scope={found.bill.scope} companyId={found.bill.companyId} actions={actions} fullScreen />
    : <p role="status" className="fixed inset-0 z-[200] grid place-items-center bg-[#1e293b] text-sm font-semibold text-white">{busyText}</p>, document.body);
}
