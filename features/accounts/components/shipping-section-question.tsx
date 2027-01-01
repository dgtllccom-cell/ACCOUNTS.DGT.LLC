"use client";

/** Owner, 1 Jan 2027: choosing Shipping Line on a business account asks first: a business account for shipping / clearing work, or the Shipping Line section itself? */
import { useErpScreen } from "@/lib/i18n/use-erp-screen";

export function ShippingSectionQuestion({ onBusiness, onShipping, onCancel }: { onBusiness: () => void; onShipping: () => void; onCancel: () => void }) {
  const s = useErpScreen("shipq");
  const choice = "w-full rounded-lg border-2 p-4 text-start";
  return (
    <div dir={s.dir} role="dialog" aria-modal="true" aria-labelledby="shipq-title" data-testid="shipping-question" className="fixed inset-0 z-[120] grid place-items-center bg-slate-900/50 p-4" onKeyDown={(e) => { if (e.key === "Escape") onCancel(); }}>
      <div className="w-full max-w-lg space-y-3 rounded-xl bg-white p-5 text-slate-900 shadow-xl">
        <h3 id="shipq-title" className="m-0 text-base font-bold">{s.t("title", "Where should this account be opened?")}</h3>
        <button type="button" autoFocus data-testid="shipq-business" onClick={onBusiness} className={`${choice} border-[#1b2f7a] hover:bg-blue-50`}>
          <b className="block text-sm">{s.t("business", "Business, for shipping and clearing work")}</b>
          <span className="text-xs text-slate-600">{s.t("business_note", "Stays in the Business section with category Clearing Agent. He can also buy and sell.")}</span>
        </button>
        <button type="button" data-testid="shipq-shipping" onClick={onShipping} className={`${choice} border-slate-300 hover:bg-slate-50`}>
          <b className="block text-sm">{s.t("shipping", "Directly in the Shipping Line section")}</b>
          <span className="text-xs text-slate-600">{s.t("shipping_note", "Opened in our Shipping Line ERP, not in Business.")}</span>
        </button>
        <button type="button" onClick={onCancel} className="h-9 rounded-lg border border-slate-300 px-4 text-sm font-bold">{s.t("cancel", "Cancel")}</button>
      </div>
    </div>
  );
}
