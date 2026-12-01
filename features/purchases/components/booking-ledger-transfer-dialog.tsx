"use client";

/**
 * Ledger Transfer for a purchase booking: shows the exact DR/CR posting first (read-only preview), and posts it only when
 * the user presses Confirm. It is a separate step from Booking Save and from Loading Transfer.
 * Transfer button: RED when canPost and not yet posted; BLACK when already posted (idempotent).
 */
import { useEffect, useState } from "react";

type LedgerRef = { id: string; code: string | null; name: string | null } | null;
type Preview = {
  billNo: string;
  paymentType: string | null;
  currency: string;
  operator: "*" | "/";
  rate: number;
  originalAmount: number;
  baseAmount: number;
  savedBase: number | null;
  debit: LedgerRef;
  credit: LedgerRef;
  alreadyPosted: boolean;
  canPost: boolean;
  blockers: string[];
};

const fmt = (n: number | null | undefined) =>
  n == null || !Number.isFinite(Number(n))
    ? "—"
    : Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function BookingLedgerTransferDialog(props: {
  orderId: string;
  open: boolean;
  onClose: () => void;
  onPosted: () => void;
  tr: (key: string) => string;
  isRtl: boolean;
  currentUser?: string;
}) {
  const { orderId, open, onClose, onPosted, tr, isRtl, currentUser } = props;
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowStr, setNowStr] = useState<string>("");

  useEffect(() => {
    if (!open) return;
    const d = new Date();
    setNowStr(
      `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
    );
  }, [open]);

  useEffect(() => {
    if (!open || !orderId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPreview(null);
    fetch(`/api/erp/purchases/orders/${encodeURIComponent(orderId)}/transfer`, {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body?.ok)
          throw new Error(body?.error?.message || body?.error || "Could not load the ledger preview.");
        if (!cancelled) setPreview(body.data as Preview);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, orderId]);

  if (!open) return null;

  const confirm = async () => {
    if (!preview?.canPost || posting) return;
    setPosting(true);
    setError(null);
    try {
      const res = await fetch(`/api/erp/purchases/orders/${encodeURIComponent(orderId)}/transfer`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `ledger-transfer-${orderId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        },
        body: JSON.stringify({ paymentType: preview.paymentType }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok)
        throw new Error(body?.error?.message || body?.error || "Ledger Transfer failed. Nothing was posted twice.");
      onPosted();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPosting(false);
    }
  };

  const isAlready = Boolean(preview?.alreadyPosted);
  const canGo = Boolean(preview?.canPost) && !isAlready;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4"
      dir={isRtl ? "rtl" : "ltr"}
    >
      <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">

        {/* ── Header ── */}
        <div className="bg-slate-900 dark:bg-slate-950 px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <svg className="h-4 w-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-white/50">
                {tr("BUSINESS ROZNAMCHA")}
              </div>
              <div className="text-sm font-black text-white leading-tight">
                {tr("LEDGER TRANSFER")}
                {preview?.billNo ? (
                  <span className="ms-2 font-mono text-blue-300 text-xs font-bold">#{preview.billNo}</span>
                ) : null}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-7 w-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/60 hover:text-white transition-colors"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* ── Body ── */}
        <div className="p-5 space-y-4">

          {loading && (
            <div className="flex items-center justify-center py-10 gap-2 text-sm text-slate-400">
              <svg className="animate-spin h-5 w-5" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              {tr("Loading preview...")}
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 p-3 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {preview && (
            <>
              {/* ── Section 1: Bill info ── */}
              <div className="grid grid-cols-3 gap-2 bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3">
                <InfoCell label={tr("BILL NO")} value={preview.billNo || "—"} mono />
                <InfoCell label={tr("PAYMENT TYPE")} value={preview.paymentType || "—"} />
                <InfoCell label={tr("CURRENCY")} value={preview.currency || "—"} />
              </div>

              {/* ── Section 2: DR / CR Accounts ── */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border-2 border-rose-200 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/20 p-3">
                  <div className="flex items-center gap-1 mb-1.5">
                    <span className="inline-flex h-4 w-4 rounded bg-rose-600 text-[9px] text-white font-black items-center justify-center leading-none">
                      DR
                    </span>
                    <span className="text-[9px] font-black uppercase tracking-widest text-rose-600 dark:text-rose-400">
                      {tr("DEBIT ACCOUNT")}
                    </span>
                  </div>
                  {preview.debit ? (
                    <>
                      <div className="text-[10px] font-black text-rose-600 dark:text-rose-400 font-mono">
                        {preview.debit.code || "—"}
                      </div>
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-200 leading-snug mt-0.5">
                        {preview.debit.name || "—"}
                      </div>
                    </>
                  ) : (
                    <span className="text-sm text-slate-400">—</span>
                  )}
                </div>

                <div className="rounded-xl border-2 border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/20 p-3">
                  <div className="flex items-center gap-1 mb-1.5">
                    <span className="inline-flex h-4 w-4 rounded bg-emerald-600 text-[9px] text-white font-black items-center justify-center leading-none">
                      CR
                    </span>
                    <span className="text-[9px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
                      {tr("CREDIT ACCOUNT")}
                    </span>
                  </div>
                  {preview.credit ? (
                    <>
                      <div className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 font-mono">
                        {preview.credit.code || "—"}
                      </div>
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-200 leading-snug mt-0.5">
                        {preview.credit.name || "—"}
                      </div>
                    </>
                  ) : (
                    <span className="text-sm text-slate-400">—</span>
                  )}
                </div>
              </div>

              {/* ── Section 3: Amounts ── */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                <AmountRow
                  label={tr("ORIGINAL AMOUNT")}
                  value={`${preview.currency} ${fmt(preview.originalAmount)}`}
                />
                <AmountRow
                  label={tr("RATE")}
                  value={`${preview.operator === "/" ? "÷" : "×"} ${preview.rate}`}
                />
                <AmountRow
                  label={tr("BASE AMOUNT (LOCAL)")}
                  value={fmt(preview.baseAmount)}
                  highlight
                />
                {preview.savedBase != null && (
                  <AmountRow label={tr("SAVED BASE AMOUNT")} value={fmt(preview.savedBase)} />
                )}
              </div>

              {/* ── Section 4: Date / User ── */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3">
                  <div className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">
                    {tr("POSTING DATE & TIME")}
                  </div>
                  <div className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200">
                    {nowStr || "—"}
                  </div>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3">
                  <div className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">
                    {tr("INITIATED BY")}
                  </div>
                  <div className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200 truncate">
                    {currentUser || "—"}
                  </div>
                </div>
              </div>

              {/* Already posted notice */}
              {isAlready && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3 text-center">
                  <div className="text-xs font-black text-emerald-800 dark:text-emerald-300 uppercase tracking-wider">
                    ✓ {tr("ALREADY POSTED TO LEDGER")}
                  </div>
                </div>
              )}

              {/* Blockers */}
              {preview.blockers.length > 0 && (
                <ul className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3 text-xs text-amber-900 dark:text-amber-200 list-disc ps-5 space-y-0.5">
                  {preview.blockers.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
            </>
          )}

          {/* ── Transfer Button ── */}
          <button
            type="button"
            onClick={confirm}
            disabled={!canGo || posting}
            className={[
              "w-full h-11 rounded-xl text-sm font-black uppercase tracking-wider transition-all",
              "flex items-center justify-center gap-2 disabled:cursor-not-allowed",
              isAlready
                ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 opacity-80 cursor-default"
                : canGo
                  ? "bg-red-600 hover:bg-red-700 active:bg-red-800 text-white shadow-lg"
                  : "bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500",
            ].join(" ")}
          >
            {posting ? (
              <>
                <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                {tr("POSTING…")}
              </>
            ) : isAlready ? (
              <>✓ {tr("LEDGER POSTED")}</>
            ) : (
              tr("CONFIRM LEDGER TRANSFER")
            )}
          </button>

        </div>
      </div>
    </div>
  );
}

function InfoCell({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-[9px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 mb-0.5">
        {label}
      </div>
      <div
        className={`text-[11px] font-bold text-slate-800 dark:text-slate-200 truncate ${mono ? "font-mono" : ""}`}
      >
        {value}
      </div>
    </div>
  );
}

function AmountRow({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={[
        "flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-slate-700 last:border-b-0",
        highlight ? "bg-slate-100 dark:bg-slate-800" : "",
      ].join(" ")}
    >
      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
      </span>
      <span
        className={`font-mono text-[11px] ${
          highlight
            ? "font-black text-slate-900 dark:text-slate-100"
            : "text-slate-700 dark:text-slate-300"
        }`}
      >
        {value}
      </span>
    </div>
  );
}
