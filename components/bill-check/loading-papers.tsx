"use client";

/**
 * The Print of the four loading pages (owner, 31 Dec 2026): the same print window as the bills, with every paper (Proforma, Contract,
 * Packing List, Invoice, Import / Export Invoice …) and its own Settings, for one loading, a loading of several containers, or the
 * whole bill. The loading documents the page already had stay inside this window. The ⋮ menus of the pages are unchanged.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import type { BoardKind } from "@/lib/transfer-board/model";
import { oneLoading, type BillCheck } from "@/lib/bill-check/model";
import { hiddenOf } from "./journal-bill-check";
import { PrintDocuments } from "./print-documents";

export type LoadingPapersRequest = { kind: BoardKind; billId: string; /** the loading records to print; empty = the whole bill */ ids?: string[]; /** place in the bill's list, for old entries without an id */ index?: number };

export function LoadingPapers({ request, onClose, more, fallback }: {
  request: LoadingPapersRequest; onClose: () => void;
  /** documents this page printed before, offered inside the window */ more?: ReactNode;
  /** shown when the bill cannot be read, so printing never stops working */ fallback: ReactNode;
}) {
  const s = useErpScreen("jbc");
  const { kind, billId, index } = request, ids = (request.ids ?? []).join(",");
  const [bill, setBill] = useState<BillCheck | null | undefined>(undefined);
  useEffect(() => {
    let live = true; setBill(undefined);
    apiGet<{ check: BillCheck }>(`/api/erp/transfer-board/check?kind=${kind}&id=${encodeURIComponent(billId)}&lang=${s.lang}`)
      .then((r) => { if (live) setBill(r?.check ?? null); }).catch(() => { if (live) setBill(null); });
    return () => { live = false; };
  }, [kind, billId, s.lang]);
  const part = useMemo(() => (bill ? oneLoading(bill, ids ? ids.split(",") : [], index) : null), [bill, ids, index]);
  if (bill === undefined) return <div role="status" dir={s.dir} className="fixed inset-0 z-[80] grid place-items-center bg-slate-900/45 text-white"><span className="inline-flex items-center gap-2 rounded-lg bg-[#1b2660] px-4 py-2 text-sm font-semibold"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{s.t("loading_bill", "Loading the bill…")}</span></div>;
  if (!part) return <>{fallback}</>;
  return <PrintDocuments check={part.check} load={part.load} onClose={onClose} reportHidden={hiddenOf(part.check)} more={more} />;
}
