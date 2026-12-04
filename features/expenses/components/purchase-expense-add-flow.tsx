"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, ReceiptText, Ship, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SimpleModal } from "@/components/ui/simple-modal";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import {
  PURCHASE_EXPENSE_KINDS,
  PURCHASE_EXPENSE_NAME_SUGGESTIONS,
  purchaseExpenseKindKey,
  type PurchaseExpenseKind
} from "@/lib/finance/purchase-expense-bill";

export const KIND_ICON: Record<PurchaseExpenseKind, typeof ReceiptText> = {
  clearing_agent: ReceiptText,
  shipping_line: Ship,
  other: FileText
};

export const KIND_FALLBACK: Record<PurchaseExpenseKind, string> = {
  clearing_agent: "Clearing Agent Expenses Bill",
  shipping_line: "Shipping Line Expenses Bill",
  other: "Other Expenses Bill"
};

/** Builds the bill page URL of the Purchase Expenses bill flow. */
export function purchaseExpenseBillHref(billExpenseId: string, opts: { kind?: PurchaseExpenseKind; name?: string; expenseBillId?: string }) {
  const qs = new URLSearchParams();
  if (opts.kind) qs.set("kind", opts.kind);
  if (opts.name) qs.set("name", opts.name);
  if (opts.expenseBillId) qs.set("expenseBillId", opts.expenseBillId);
  return `/dashboard/expenses/purchase/bill/${billExpenseId}${qs.toString() ? `?${qs.toString()}` : ""}`;
}

/**
 * Purchase Expenses — "Add Expense" flow (steps 3–4 of the owner brief):
 * choose the bill type → write / choose the bill name → the bill page opens by itself.
 */
export function PurchaseExpenseAddFlow({
  billExpenseId,
  billNo,
  lang,
  onClose
}: {
  billExpenseId: string;
  billNo: string | null;
  lang?: string;
  onClose: () => void;
}) {
  const s = useErpScreen("pexp", lang);
  const router = useRouter();
  const [kind, setKind] = useState<PurchaseExpenseKind | null>(null);
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const kindTitle = (k: PurchaseExpenseKind) => s.t(purchaseExpenseKindKey(k), KIND_FALLBACK[k]);

  function pickKind(k: PurchaseExpenseKind) {
    setKind(k);
    setName(s.t(PURCHASE_EXPENSE_NAME_SUGGESTIONS[k][0][0], PURCHASE_EXPENSE_NAME_SUGGESTIONS[k][0][1]));
    setErr(null);
  }

  function add() {
    if (!kind) return;
    const clean = name.trim();
    if (!clean) {
      setErr(s.t("v_bill_name", "Write the bill name first."));
      return;
    }
    router.push(purchaseExpenseBillHref(billExpenseId, { kind, name: clean }));
  }

  if (!kind) {
    return (
      <SimpleModal onClose={onClose} title={`${s.t("add_expense_title", "Add Expense")} — ${billNo ?? ""}`} className="max-w-4xl w-[95vw]">
        <div dir={s.dir} className="space-y-3 p-4" data-testid="pexp-choose-type">
          <p className="text-xs text-slate-500">{s.t("choose_type_hint", "What is this bill for? Choose the type.")}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {PURCHASE_EXPENSE_KINDS.map((k) => {
              const Icon = KIND_ICON[k];
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => pickKind(k)}
                  className="flex flex-col items-center gap-2 rounded-xl border border-t-4 border-slate-200 border-t-blue-500 bg-white px-4 py-6 text-center shadow-sm transition hover:border-blue-400 hover:shadow-md dark:border-slate-700 dark:bg-slate-900"
                >
                  <Icon className="h-8 w-8 text-blue-600" />
                  <span className="text-sm font-bold text-slate-800 dark:text-slate-100">{kindTitle(k)}</span>
                  <span className="text-[11px] text-slate-400">{s.t("next_bill_name", "Next: bill name")}</span>
                </button>
              );
            })}
          </div>
          <div className="flex justify-start border-t pt-3 dark:border-slate-800">
            <Button variant="outline" size="sm" onClick={onClose}>{s.t("cancel", "Cancel")}</Button>
          </div>
        </div>
      </SimpleModal>
    );
  }

  const listId = `pexp-names-${kind}`;
  return (
    <SimpleModal onClose={onClose} title={`${kindTitle(kind)} — ${s.t("bill_name_title", "bill name")}`} className="max-w-lg w-[95vw]">
      <div dir={s.dir} className="space-y-3 p-4" data-testid="pexp-bill-name">
        <p className="text-xs text-slate-500">{s.t("bill_name_hint", "Write the name of this bill (or choose), then press Add. The bill opens by itself.")}</p>
        <label className="block text-xs">
          <span className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">{s.t("bill_name", "Bill name")}</span>
          <input
            autoFocus
            list={listId}
            value={name}
            onChange={(e) => { setName(e.target.value); setErr(null); }}
            onKeyDown={(e) => e.key === "Enter" && add()}
            className="w-full rounded-md border-2 border-slate-800 bg-white px-3 py-2 text-sm dark:border-slate-500 dark:bg-slate-950"
          />
          <datalist id={listId}>
            {PURCHASE_EXPENSE_NAME_SUGGESTIONS[kind].map(([key, en]) => <option key={key} value={s.t(key, en)} />)}
          </datalist>
        </label>
        {err && <p className="rounded-md bg-rose-50 px-2 py-1.5 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{err}</p>}
        <div className="flex items-center justify-between border-t pt-3 dark:border-slate-800">
          <Button variant="outline" size="sm" onClick={() => setKind(null)}>
            <ArrowLeft className="me-1 h-3.5 w-3.5 rtl:rotate-180" /> {s.t("back", "Back")}
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>{s.t("cancel", "Cancel")}</Button>
            <Button size="sm" onClick={add} className="bg-blue-600 text-white hover:bg-blue-700">
              <Plus className="me-1 h-3.5 w-3.5" /> {s.t("add", "Add")}
            </Button>
          </div>
        </div>
      </div>
    </SimpleModal>
  );
}
