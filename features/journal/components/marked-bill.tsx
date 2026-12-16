import { AlertTriangle } from "lucide-react";
import { t } from "@/lib/i18n/ui";

/** The bill a payment page was opened from: first in the list, in red. Shared by the payment register and its tables. */
export const MARKED_ROW = "bg-red-100 outline outline-2 -outline-offset-2 outline-red-700 dark:bg-red-950/60";

export function isMarkedBill(row: any, billNo: string): boolean {
  return Boolean(billNo) && [row?.purchase_order_no, row?.billNo, row?.bill_no].some((v) => String(v ?? "").trim() === billNo);
}

export function markFirst<T>(rows: T[], billNo: string): T[] {
  return billNo && rows.some((r) => isMarkedBill(r, billNo)) ? [...rows.filter((r) => isMarkedBill(r, billNo)), ...rows.filter((r) => !isMarkedBill(r, billNo))] : rows;
}

export function MarkedBillNotice({ lang, billNo, found, onOpen }: { lang: any; billNo: string; found: boolean; onOpen?: () => void }) {
  return (
    <div role="status" data-testid="marked-bill-notice" className="mx-2 mb-3 flex flex-wrap items-center gap-3 sm:mx-6 rounded-lg border border-red-700 bg-white px-4 py-3 text-[14px] font-bold text-red-800 dark:bg-slate-900 dark:text-red-300">
      <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden />
      <span>{t(lang, "btr.marked_from", "You came here from bill")} <bdi dir="ltr">{billNo}</bdi>. {found ? t(lang, "btr.marked_red", "It is marked in red below.") : t(lang, "btr.marked_missing", "It is not in this list.")}</span>
      {onOpen && <button type="button" data-testid="marked-bill-open" onClick={onOpen} className="ms-auto min-h-[36px] rounded-lg bg-red-700 px-4 text-[13px] font-bold text-white hover:bg-red-800">{t(lang, "btr.open_entry", "Open payment entry")}</button>}
    </div>
  );
}
