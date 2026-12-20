"use client";

import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { t } from "@/lib/i18n/ui";

/** One side (DR or CR) of the correction: search the booking country's ledgers and pick the new one, or keep the current one. */
function LedgerPicker({ lang, label, countryId, current, value, onChange, testId }) {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!countryId) return undefined;
    let live = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ countryId, lang });
        if (query.trim()) params.set("q", query.trim());
        const res = await fetch(`/api/erp/ledgers?${params}`, { credentials: "same-origin" });
        const json = await res.json().catch(() => ({}));
        if (live) setRows(Array.isArray(json?.data?.ledgers) ? json.data.ledgers : Array.isArray(json?.ledgers) ? json.ledgers : []);
      } finally { if (live) setLoading(false); }
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [countryId, query, lang]);
  return (
    <fieldset className="space-y-1.5 rounded-lg border p-3">
      <legend className="px-1 text-sm font-bold">{label}</legend>
      <p className="text-xs text-muted-foreground"><bdi>{current || "—"}</bdi></p>
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} data-testid={`${testId}-search`}
        placeholder={t(lang, "pbk.acc_fix_search", "Search ledger name or code")}
        className="w-full rounded-md border bg-background px-2 py-1.5 text-sm" />
      <select value={value} onChange={(e) => onChange(e.target.value)} size={5} data-testid={`${testId}-select`}
        className="w-full rounded-md border bg-background p-1 text-sm">
        <option value="">{t(lang, "pbk.acc_fix_keep", "Keep current account")}</option>
        {rows.map((row) => <option key={row.id} value={row.id}>{[row.code, row.name].filter(Boolean).join(" · ")}</option>)}
      </select>
      {!loading && rows.length === 0 && <p className="text-xs text-muted-foreground">{t(lang, "pbk.acc_fix_none", "No ledger found")}</p>}
    </fieldset>
  );
}

/**
 * Administrators correct the Purchase (DR) / Payable (CR) account of a POSTED Purchase Booking.
 * Calls POST /api/erp/purchases/orders/[id]/account-correction; payments move with a Payable change; the server refuses it when the bill is loaded, stocked or sold.
 */
export function PostedAccountCorrection({ lang = "en", orderId, version, countryId, debitName, creditName, onDone }) {
  const [open, setOpen] = useState(false);
  const [debit, setDebit] = useState("");
  const [credit, setCredit] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!debit && !credit) { setError(t(lang, "pbk.acc_fix_choose", "Choose a new Purchase (DR) or Payable (CR) account.")); return; }
    setBusy(true); setError("");
    try {
      const res = await fetch(`/api/erp/purchases/orders/${encodeURIComponent(orderId)}/account-correction`, {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedUpdatedAt: version, reason: reason.trim(), debitLedgerId: debit || null, creditLedgerId: credit || null }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error?.message || json?.message || `HTTP ${res.status}`);
      setDone(true);
      onDone?.(json?.data ?? json);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <Button type="button" size="sm" variant="outline" data-testid="acc-fix-open" onClick={() => { setOpen(true); setDone(false); setError(""); }}>
        {t(lang, "pbk.acc_fix_open", "Correct accounts")}
      </Button>
      <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) setOpen(false); }}>
        <DialogContent aria-describedby={undefined} dir={["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr"} className="max-w-xl space-y-3">
          <DialogTitle>{t(lang, "pbk.acc_fix_title", "Correct the accounts of this posted bill")}</DialogTitle>
          <p className="text-sm text-muted-foreground">{t(lang, "pbk.acc_fix_help", "The posted amount moves to the account you choose with one correcting entry; the original entry stays. If the bill has payments, changing the Payable account moves them too, in the same step. Possible only while the bill has no loading, stock movement or sale.")}</p>
          {done ? <p role="status" data-testid="acc-fix-done" className="rounded-md bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">{t(lang, "pbk.acc_fix_done", "Accounts corrected. The correcting entry is posted.")}</p> : <>
            <LedgerPicker lang={lang} countryId={countryId} label={t(lang, "pbk.acc_fix_debit", "Purchase (DR) account")} current={debitName} value={debit} onChange={setDebit} testId="acc-fix-debit" />
            <LedgerPicker lang={lang} countryId={countryId} label={t(lang, "pbk.acc_fix_credit", "Payable / Sales (CR) account")} current={creditName} value={credit} onChange={setCredit} testId="acc-fix-credit" />
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} data-testid="acc-fix-reason"
              placeholder={t(lang, "pbk.acc_fix_reason", "Reason for the correction")} className="w-full rounded-md border bg-background p-2 text-sm" />
            {error && <p role="alert" data-testid="acc-fix-error" className="rounded-md bg-red-50 p-2 text-sm text-red-800"><bdi>{error}</bdi></p>}
          </>}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setOpen(false)}>{t(lang, "pbk.acc_fix_cancel", "Cancel")}</Button>
            {!done && <Button type="button" size="sm" data-testid="acc-fix-save" disabled={busy || !reason.trim() || (!debit && !credit)} onClick={submit}>
              {busy ? t(lang, "pbk.acc_fix_saving", "Posting...") : t(lang, "pbk.acc_fix_save", "Post correction")}
            </Button>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
