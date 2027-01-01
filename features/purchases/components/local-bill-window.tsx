"use client";

/** A Local Purchase opened full: its bill, its transfer or its payment statement (lib/purchases/local-bill-view.ts). Read-only; the button that writes belongs to the list. */
import React, { useEffect, useMemo, useState } from "react";
import { RecordWindow, type RecordSide } from "@/components/design/record-view";
import { TransferWindow } from "@/components/bill-check/transfer-window";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { translateValue } from "@/lib/i18n/table-values";
import { translateHeader } from "@/lib/i18n/table-headers";
import { fetchLocalPurchasePaymentStatement, openLocalPurchasePaymentStatement } from "@/lib/reports/local-purchase-payment-statement-sheet";
import { localBillView, type LocalBillKind } from "@/lib/purchases/local-bill-view";
import type { LocalPurchasePaymentStatementData } from "@/lib/purchases/local-purchase-payment-statement";

export function LocalBillWindow({ id, no, kind, lang, onClose, action, notice, busy, printedBy, reload = 0, onEdit }: { onEdit?: () => void; id: string; no?: string; kind: LocalBillKind; lang: string; onClose: () => void; action?: (d: LocalPurchasePaymentStatementData) => React.ReactNode; notice?: React.ReactNode; busy?: boolean; printedBy?: string; /** read the bill again */ reload?: number }) {
  const s = useErpScreen("rv", lang), [d, setD] = useState<LocalPurchasePaymentStatementData | null>(null), [error, setError] = useState(""), [again, setAgain] = useState(0);
  useEffect(() => { let live = true; setError(""); fetchLocalPurchasePaymentStatement(id, s.lang).then((x) => { if (live) setD(x); }).catch((e) => { if (live) setError(e instanceof Error && e.message ? e.message : s.t("not_read", "The bill could not be read. Try again.")); }); return () => { live = false; }; }, [id, s.lang, s.t, reload, again]);
  const view = useMemo(() => (d ? localBillView(s.t, d, kind, (u) => (u ? translateValue(s.lang, u) : "")) : null), [d, kind, s.t, s.lang]);
  const wait = s.t("after_transfer", "After transfer"), when = (v?: string | null) => (v ? String(v).slice(0, 10).split("-").reverse().join("-") : "—");
  const side: RecordSide | null = d ? { title: s.t("roznamcha", "Roznamcha"), say: d.posted ? s.t("side_posted", "Transferred. The entry is in Roznamcha.") : s.t("side_wait", "Check the bill, then press Transfer."),
    rows: [["DR", d.posted ? d.bookingSerials.debitLine || d.bookingSerials.debit : wait], ["CR", d.posted ? d.bookingSerials.creditLine || d.bookingSerials.credit : wait], [s.t("group", "Group"), d.posted ? d.bookingSerials.superAdmin : wait], [s.t("country", "Country"), d.posted ? d.bookingSerials.country : wait], [s.t("branch", "Branch"), d.posted ? d.bookingSerials.branch : wait]],
    // verification panel (owner 31-Dec-2026): the checks, the DR / CR the transfer writes and the total
    ...(() => {
      const amt = d.bookingPosting?.amount ?? d.currency.finalCost ?? 0, cur = d.bookingPosting?.currency ?? d.currency.local ?? "";
      const value = `${Number(amt || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`.trim();
      return {
        steps: [
          [s.t("chk_details", "Booking details completed"), true],
          [s.t("chk_dr", "Purchase account (DR) matched"), Boolean(d.purchaseAccount.code || d.purchaseAccount.name)],
          [s.t("chk_cr", "Seller account (CR) matched"), Boolean(d.supplierAccount.code || d.supplierAccount.name)],
          [s.t("chk_goods", "Goods and amount checked"), d.goods.length > 0 && Number(amt) > 0],
          [d.posted ? s.t("chk_posted", "Posted to Business Roznamcha") : s.t("chk_ready", "Ready to transfer"), true],
        ] as const,
        entries: [{ tag: "DR" as const, name: d.purchaseAccount.name || d.purchaseAccount.code || "—", code: d.purchaseAccount.code, amount: value }, { tag: "CR" as const, name: d.supplierAccount.name || d.supplierAccount.code || d.supplierName || "—", code: d.supplierAccount.code, amount: value }],
        total: { label: s.t("total_value", "Total transfer amount"), value },
      };
    })(),
    log: [[s.t("bill_saved", "Bill saved"), [when(d.createdAt), d.createdBy].filter(Boolean).join(", ")], ...(d.posted ? [[s.t("transferred", "Transferred"), when(d.transferredAt)] as const] : []), ...(d.loadings ?? []).map((l) => [`${l.draft ? s.t("not_complete", "Not complete") : s.t("loading", "Loading")} ${l.quantity.toLocaleString("en-US")}`, [when(l.date), l.by].filter(Boolean).join(", ")] as const), ...d.payments.filter((p) => p.verified).map((p) => [`${s.t("paid", "Paid")} ${p.amount.toLocaleString("en-US")} ${p.currency ?? ""}`, [when(p.entryDate), p.createdBy].filter(Boolean).join(", ")] as const)] } : null;
  if (!view || !d) return <RecordWindow lang={lang} view={{ title: s.t("local_bill", "Local Purchase Bill"), no: no ?? "…", status: s.t("reading", "Reading…"), sections: [] }} onClose={onClose} formKey="record|local-bill" testId="local-bill"><div className="sc">{error ? <div role="alert"><p>{error}</p><button type="button" className="lnk" onClick={() => setAgain((x) => x + 1)}>{s.t("try_again", "Try again")}</button></div> : <p role="status">{s.tGlobal("common.loading", "Loading...")}</p>}</div></RecordWindow>;
  const shell = { lang, view, side, onClose, busy, formKey: `record|local-${kind}`, testId: "local-bill", action: action?.(d),
    scope: { countryId: d.location.countryId, countryBranchId: d.location.countryBranchId, cityBranchId: d.location.cityBranchId }, onPrint: kind === "pay" ? () => { void openLocalPurchasePaymentStatement(d, { lang: s.lang as never, printedBy }); } : undefined,
    notice: <>{kind === "pay" && <p role="status" data-testid="lpp-read-only" className="nte y">{translateHeader(s.lang, "Payment history may be incomplete. Settlement not verified.")}</p>}{notice}</> };
  // The bill and its transfer have the page of the four bill types; the payment statement keeps the record window.
  return kind !== "pay" ? <TransferWindow {...shell} viewing={kind === "bill"} onEdit={onEdit} bill={{ kind: "local_purchase", id, stamp: `${reload}${d.posted}` }} /> : <RecordWindow {...shell} />;
}
