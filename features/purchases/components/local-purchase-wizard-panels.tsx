"use client";

/**
 * Local Purchase 4-step wizard — shared panels (three information cards, goods table, report cards,
 * transfer & posting history). Display + report text editing only: saving goes through the wizard's
 * existing draft save (PATCH /api/erp/purchases/local-purchase/[id]); posting stays in the transfer route.
 * Rules live in lib/purchases/local-purchase-wizard.ts.
 */
import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  Building2, CheckCircle2, Clock, FileText, Info, Landmark, Loader2, Package, Pencil, Save, ShieldCheck, Truck, User, Wallet, X,
} from "lucide-react";
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { cn } from "@/lib/utils";
import type { LpReport, LpSerials, LpStage } from "@/lib/purchases/local-purchase-wizard";

type Lang = SupportedLanguage;

const CARD = "rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_0_rgba(15,23,42,0.04),0_8px_18px_-12px_rgba(15,23,42,0.28)] dark:border-slate-800 dark:bg-slate-900";

export function fmtAmount(n: unknown): string {
  const v = Number(n);
  return (Number.isFinite(v) ? v : 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function fmtQty(n: unknown, digits = 0): string {
  const v = Number(n);
  return (Number.isFinite(v) ? v : 0).toLocaleString("en-US", { maximumFractionDigits: digits });
}

export function PanelCard({ title, icon, accent = "blue", right, className, children, testId }: {
  title: React.ReactNode; icon?: React.ReactNode; accent?: "blue" | "amber" | "emerald" | "violet" | "slate";
  right?: React.ReactNode; className?: string; children: React.ReactNode; testId?: string;
}) {
  const tone: Record<string, string> = {
    blue: "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300",
    amber: "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
    emerald: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
    violet: "bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300",
    slate: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  };
  return (
    <section className={cn(CARD, "flex min-w-0 flex-col", className)} data-testid={testId}>
      <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
        <h3 className="flex min-w-0 items-center gap-2 text-[12px] font-extrabold text-slate-800 dark:text-slate-100">
          {icon ? <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-lg", tone[accent])}>{icon}</span> : null}
          <span className="min-w-0 break-words leading-tight">{title}</span>
        </h3>
        {right}
      </header>
      <div className="min-w-0 flex-1 px-3 py-2">{children}</div>
    </section>
  );
}

export function KV({ label, value, mono, strong, tone }: {
  label: React.ReactNode; value: React.ReactNode; mono?: boolean; strong?: boolean; tone?: "blue" | "emerald" | "rose" | "amber";
}) {
  const toneCls = tone === "blue" ? "text-blue-700 dark:text-blue-300" : tone === "emerald" ? "text-emerald-700 dark:text-emerald-300"
    : tone === "rose" ? "text-rose-600 dark:text-rose-300" : tone === "amber" ? "text-amber-700 dark:text-amber-300" : "text-slate-800 dark:text-slate-100";
  const empty = value === null || value === undefined || value === "";
  return (
    <div className="grid grid-cols-[minmax(0,42%)_minmax(0,1fr)] items-baseline gap-2 py-[3px] text-[11.5px] leading-snug">
      <span className="text-slate-500 dark:text-slate-400">{label}</span>
      <span className={cn("min-w-0 break-words text-end", strong ? "font-extrabold" : "font-semibold", mono && "font-mono", empty ? "text-slate-400" : toneCls)}>
        {empty ? "—" : value}
      </span>
    </div>
  );
}

/** Booking number with the four canonical serials on hover, focus or tap. Unassigned serials say so. */
export function SerialPopover({ lang, bookingNo, serials }: { lang: Lang; bookingNo: string | null; serials: LpSerials }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement | null>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent | TouchEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("touchstart", onDoc);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("touchstart", onDoc); };
  }, [open]);
  const pending = t(lang, "lpw.serial_pending", "Assigned on transfer");
  const rows: Array<[string, string | null]> = [
    [t(lang, "lpw.serial_global", "Global Serial"), serials.global],
    [t(lang, "lpw.serial_country", "Country Serial"), serials.country],
    [t(lang, "lpw.serial_branch", "Branch Serial"), serials.branch],
    [t(lang, "lpw.serial_bill", "Bill Serial"), serials.bill],
  ];
  return (
    <span ref={ref} className="relative inline-flex items-center gap-1" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onClick={() => setOpen(true)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        data-testid="lpw-booking-no"
        className="inline-flex items-center gap-1 font-mono font-bold text-blue-700 underline decoration-dotted underline-offset-2 dark:text-blue-300"
      >
        {bookingNo || "—"} <Info className="h-3 w-3" aria-hidden="true" />
      </button>
      {open ? (
        <span id={id} role="tooltip" data-testid="lpw-serial-popover"
          className="absolute top-full z-30 mt-1 w-60 rounded-lg border border-slate-200 bg-white p-2 text-start shadow-xl ltr:left-0 rtl:right-0 dark:border-slate-700 dark:bg-slate-900">
          <span className="mb-1 block text-[11px] font-extrabold text-slate-700 dark:text-slate-200">{t(lang, "lpw.serial_title", "Serial Numbers")}</span>
          {rows.map(([label, value]) => (
            <span key={label} className="flex items-center justify-between gap-2 py-0.5 text-[11px]">
              <span className="text-slate-500">{label}</span>
              <span className={cn("font-mono font-bold", value ? "text-slate-800 dark:text-slate-100" : "text-slate-400")}>{value || pending}</span>
            </span>
          ))}
        </span>
      ) : null}
    </span>
  );
}

// ── Account profile (Purchase DR / Sales CR) ───────────────────────────────────────────────────────

export type AccountProfile = {
  account: { id: string; code: string; name: string; currency: string | null; type: string | null; country: string | null; address: string | null; phone: string | null };
  company: { id: string; name: string; address: string | null; phone: string | null; country: string | null } | null;
};

const profileCache = new Map<string, AccountProfile | null>();

export function useAccountProfile(code: string, lang: Lang): { profile: AccountProfile | null; loading: boolean } {
  const key = `${lang}:${code}`;
  const [state, setState] = useState<{ profile: AccountProfile | null; loading: boolean }>(() => ({ profile: profileCache.get(key) ?? null, loading: false }));
  useEffect(() => {
    if (!code) { setState({ profile: null, loading: false }); return; }
    if (profileCache.has(key)) { setState({ profile: profileCache.get(key) ?? null, loading: false }); return; }
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    fetch(`/api/erp/purchases/local-purchase/account-profile?code=${encodeURIComponent(code)}&lang=${lang}`)
      .then((r) => r.json())
      .then((j) => {
        const p = j?.ok ? (j.data as AccountProfile) : null;
        profileCache.set(key, p);
        if (alive) setState({ profile: p, loading: false });
      })
      .catch(() => { if (alive) setState({ profile: null, loading: false }); });
    return () => { alive = false; };
  }, [code, key, lang]);
  return state;
}

export function AccountCard({ lang, side, code, fallbackName, testId }: {
  lang: Lang; side: "dr" | "cr"; code: string; fallbackName?: string | null; testId?: string;
}) {
  const { profile, loading } = useAccountProfile(code, lang);
  const isDr = side === "dr";
  const a = profile?.account;
  const co = profile?.company;
  return (
    <PanelCard
      testId={testId}
      accent={isDr ? "amber" : "emerald"}
      icon={isDr ? <User className="h-3.5 w-3.5" /> : <Building2 className="h-3.5 w-3.5" />}
      title={isDr ? t(lang, "lpw.card_purchase_dr", "Purchase Account (DR)") : t(lang, "lpw.card_sales_cr", "Sales Account (CR)")}
      right={loading ? <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" /> : null}
    >
      {!code ? (
        <p className="py-3 text-center text-[11.5px] text-slate-400">{t(lang, "lpw.account_not_selected", "Not selected yet (Step 1).")}</p>
      ) : (
        <>
          <KV label={t(lang, "lpw.account_no", "Account No.")} value={a?.code || code} mono strong />
          <KV label={t(lang, "lpw.account_name", "Account Name")} value={a?.name || fallbackName || null} strong />
          <div className="my-1.5 border-t border-dashed border-slate-200 dark:border-slate-700" />
          <KV label={t(lang, "lpw.company_name", "Company")} value={co?.name ?? (profile ? <span className="text-slate-400">{t(lang, "lpw.no_linked_company", "No company linked to this account")}</span> : null)} />
          <KV label={t(lang, "lpw.address", "Address")} value={co?.address || a?.address || null} />
          <KV label={t(lang, "lpw.contact", "Contact No.")} value={co?.phone || a?.phone || null} mono />
          <KV label={t(lang, "lpw.country", "Country")} value={co?.country || a?.country || null} />
          <KV label={t(lang, "lpw.currency", "Currency")} value={a?.currency || null} mono />
          <KV label={t(lang, "lpw.account_type", "Account Type")} value={a?.type || null} />
        </>
      )}
    </PanelCard>
  );
}

export type BillInfo = {
  bookingNo: string | null; billNo: string | null; date: string; time: string; contractNo: string;
  condition: string; paymentType: string; loadingType: string; origin: string; countryBranch: string;
  branchCode: string; userName: string; status: string; statusTone: "amber" | "blue" | "emerald"; serials: LpSerials;
};

export function BillCard({ lang, bill }: { lang: Lang; bill: BillInfo }) {
  const badge = bill.statusTone === "emerald" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : bill.statusTone === "blue" ? "bg-blue-50 text-blue-700 border-blue-200" : "bg-amber-50 text-amber-700 border-amber-200";
  return (
    <PanelCard testId="lpw-card-bill" accent="blue" icon={<FileText className="h-3.5 w-3.5" />} title={t(lang, "lpw.card_bill", "Bill Details")}>
      <KV label={t(lang, "lpw.booking_no", "Booking No.")} value={<SerialPopover lang={lang} bookingNo={bill.bookingNo} serials={bill.serials} />} />
      <KV label={t(lang, "lpw.bill_no", "Bill No.")} value={bill.billNo} mono />
      <KV label={t(lang, "lpw.booking_date_time", "Booking Date & Time")} value={`${bill.date}${bill.time ? ` · ${bill.time}` : ""}`} mono />
      <KV label={t(lang, "lpw.contract_no", "Contract No.")} value={bill.contractNo} mono />
      <KV label={t(lang, "lpw.payment_condition", "Payment Condition")} value={bill.condition} tone="blue" />
      <KV label={t(lang, "lpw.payment_type", "Payment Type")} value={bill.paymentType} />
      <KV label={t(lang, "lpw.loading_type", "Shipment / Loading Type")} value={bill.loadingType} />
      <KV label={t(lang, "lpw.origin_country", "Origin Country")} value={bill.origin} />
      <KV label={t(lang, "lpw.country_branch", "Country & Branch")} value={bill.countryBranch} />
      <KV label={t(lang, "lpw.branch_code", "Branch Code")} value={bill.branchCode} mono />
      <KV label={t(lang, "lpw.user_name", "User Name")} value={bill.userName} />
      <KV label={t(lang, "lpw.bill_status", "Bill Status")} value={<span className={cn("inline-block rounded-md border px-1.5 py-0.5 text-[10.5px] font-bold", badge)}>{bill.status}</span>} />
    </PanelCard>
  );
}

export function InfoCards({ lang, bill, drCode, drName, crCode, crName }: {
  lang: Lang; bill: BillInfo; drCode: string; drName?: string | null; crCode: string; crName?: string | null;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3" data-testid="lpw-info-cards">
      <BillCard lang={lang} bill={bill} />
      <AccountCard lang={lang} side="dr" code={drCode} fallbackName={drName} testId="lpw-card-dr" />
      <AccountCard lang={lang} side="cr" code={crCode} fallbackName={crName} testId="lpw-card-cr" />
    </div>
  );
}

// ── Goods table ───────────────────────────────────────────────────────────────────────────────────

export function GoodsTable({ lang, items, currency, onEdit, onDelete, title, compact }: {
  lang: Lang; items: any[]; currency: string; onEdit?: (item: any) => void; onDelete?: (item: any) => void; title?: React.ReactNode; compact?: boolean;
}) {
  const sum = (k: string) => items.reduce((a, i) => a + (Number(i[k]) || 0), 0);
  const total = sum("finalCost");
  const actions = Boolean(onEdit || onDelete);
  const head = "px-2 py-1.5 text-[10.5px] font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 whitespace-nowrap";
  return (
    <section className={cn(CARD, "overflow-hidden")} data-testid="lpw-goods-table">
      <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
        <h3 className="flex items-center gap-2 text-[12px] font-extrabold text-slate-800 dark:text-slate-100">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"><Package className="h-3.5 w-3.5" /></span>
          {title ?? t(lang, "lpw.goods_table", "Goods Table")}
        </h3>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {items.length} {t(lang, "lpw.lines", "lines")}
        </span>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-[11.5px]">
          <thead className="bg-slate-50 dark:bg-slate-800/60">
            <tr className="text-start">
              <th className={cn(head, "text-center")}>#</th>
              <th className={cn(head, "text-start")}>{t(lang, "lpw.col_goods", "Goods Item")}</th>
              <th className={cn(head, "text-start")}>{t(lang, "lpw.col_size", "Size")}</th>
              <th className={cn(head, "text-start")}>{t(lang, "lpw.col_brand", "Brand")}</th>
              <th className={cn(head, "text-start")}>{t(lang, "lpw.col_origin", "Origin")}</th>
              <th className={cn(head, "text-end")}>{t(lang, "lpw.col_packages", "Packages")}</th>
              <th className={cn(head, "text-start")}>{t(lang, "lpw.col_unit", "Unit")}</th>
              <th className={cn(head, "text-end")}>{t(lang, "lpw.col_gross", "Gross Wt")}</th>
              <th className={cn(head, "text-end")}>{t(lang, "lpw.col_net", "Net Wt")}</th>
              <th className={cn(head, "text-end")}>{t(lang, "lpw.col_rate", "Rate")}</th>
              <th className={cn(head, "text-end")}>{t(lang, "lpw.col_amount", "Amount")} ({currency})</th>
              {!compact && <th className={cn(head, "text-center")}>{t(lang, "lpw.col_tax", "Tax")}</th>}
              <th className={cn(head, "text-end")}>{t(lang, "lpw.col_total", "Total")} ({currency})</th>
              {actions && <th className={cn(head, "text-center")}>{t(lang, "lpw.col_action", "Action")}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.length === 0 ? (
              <tr><td colSpan={14} className="p-6 text-center text-slate-400">{t(lang, "lpw.no_goods", "No goods added yet. Use the Goods Entry form to add an item.")}</td></tr>
            ) : items.map((item, idx) => (
              <tr key={item.id ?? idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40" data-testid="lpw-goods-row">
                <td className="px-2 py-1.5 text-center font-mono text-slate-500">{idx + 1}</td>
                <td className="px-2 py-1.5">
                  <div className="font-bold text-slate-900 dark:text-slate-100">{item.goodsName}</div>
                  {item.hsCode ? <div className="font-mono text-[10.5px] text-slate-400">HS {item.hsCode}</div> : null}
                </td>
                <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">{item.size && item.size !== "-" ? item.size : "—"}</td>
                <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">{item.brand && item.brand !== "-" ? item.brand : "—"}</td>
                <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">{item.origin || "—"}</td>
                <td className="px-2 py-1.5 text-end font-mono font-bold">{fmtQty(item.quantityCount ?? item.quantityKgs)}</td>
                <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">{item.quantityName || "—"}</td>
                <td className="px-2 py-1.5 text-end font-mono">{fmtQty(item.totalGrossWeight, 3)} kg</td>
                <td className="px-2 py-1.5 text-end font-mono font-bold text-blue-700 dark:text-blue-300">{fmtQty(item.netWeight, 3)} kg</td>
                <td className="px-2 py-1.5 text-end font-mono">{fmtQty(item.purchaseRate, 4)}</td>
                <td className="px-2 py-1.5 text-end font-mono">{fmtAmount(item.purchaseCost ?? item.amount)}</td>
                {!compact && (
                  <td className="px-2 py-1.5 text-center">
                    {item.applyTax === "Yes" && Number(item.taxAmount) > 0
                      ? <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-bold text-amber-700">{item.taxPercentage}%</span>
                      : <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10.5px] font-bold text-slate-500">{t(lang, "lpw.no", "No")}</span>}
                  </td>
                )}
                <td className="px-2 py-1.5 text-end font-mono font-extrabold text-emerald-700 dark:text-emerald-300">{fmtAmount(item.finalCost ?? (Number(item.purchaseCost) || 0) + (Number(item.taxAmount) || 0))}</td>
                {actions && (
                  <td className="px-2 py-1.5">
                    <div className="flex items-center justify-center gap-1">
                      {onEdit ? (
                        <button type="button" onClick={() => onEdit(item)} data-testid="lpw-goods-edit" title={t(lang, "lpw.edit", "Edit")}
                          className="rounded-md p-1 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"><Pencil className="h-3.5 w-3.5" /></button>
                      ) : null}
                      {onDelete ? (
                        <button type="button" onClick={() => onDelete(item)} data-testid="lpw-goods-delete" title={t(lang, "lpw.delete", "Delete")}
                          className="rounded-md p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"><X className="h-3.5 w-3.5" /></button>
                      ) : null}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid grid-cols-2 gap-px border-t border-slate-200 bg-slate-200 text-[11px] sm:grid-cols-3 lg:grid-cols-6 dark:border-slate-800 dark:bg-slate-800">
        {[
          [t(lang, "lpw.total_lines", "Goods Lines"), String(items.length), ""],
          [t(lang, "lpw.total_packages", "Total Packages"), fmtQty(sum("quantityCount") || sum("quantityKgs")), ""],
          [t(lang, "lpw.gross_weight", "Gross Weight"), `${fmtQty(sum("totalGrossWeight"), 3)} kg`, ""],
          [t(lang, "lpw.net_weight", "Net Weight"), `${fmtQty(sum("netWeight"), 3)} kg`, "text-blue-700 dark:text-blue-300"],
          [t(lang, "lpw.total_tax", "Total Tax"), `${currency} ${fmtAmount(sum("taxAmount"))}`, ""],
          [t(lang, "lpw.final_amount", "Final Amount"), `${currency} ${fmtAmount(total)}`, "text-emerald-700 dark:text-emerald-300"],
        ].map(([label, value, cls]) => (
          <div key={label} className="bg-slate-50/90 px-3 py-2 dark:bg-slate-900">
            <span className="block text-[10.5px] font-bold uppercase tracking-wide text-slate-500">{label}</span>
            <strong className={cn("block font-mono text-[12.5px] font-extrabold text-slate-800 dark:text-slate-100", cls)}>{value}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

// ── Report cards ──────────────────────────────────────────────────────────────────────────────────

export function ReportCard({ lang, title, icon, accent, rows, report, editable, onSave, full, testId, placeholder }: {
  lang: Lang; title: React.ReactNode; icon: React.ReactNode; accent: "blue" | "emerald" | "violet" | "slate" | "amber";
  rows?: Array<[React.ReactNode, React.ReactNode, ("blue" | "emerald" | "rose" | "amber")?]>;
  report: LpReport; editable: boolean; onSave?: (text: string) => Promise<boolean>; full?: boolean; testId?: string; placeholder?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(report.text);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (!editing) setDraft(report.text); }, [report.text, editing]);
  const canEdit = editable && Boolean(onSave);
  const save = async () => {
    if (!onSave) return;
    setSaving(true);
    try { if (await onSave(draft)) setEditing(false); } finally { setSaving(false); }
  };
  const btn = "inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-bold transition disabled:opacity-50";
  return (
    <PanelCard
      testId={testId}
      accent={accent}
      icon={icon}
      title={title}
      className={full ? "w-full" : undefined}
      right={canEdit ? (
        editing ? (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => { setEditing(false); setDraft(report.text); }} className={cn(btn, "border border-slate-200 text-slate-600 hover:bg-slate-50")}>
              {t(lang, "lpw.cancel", "Cancel")}
            </button>
            <button type="button" disabled={saving} onClick={save} data-testid={testId ? `${testId}-save` : undefined} className={cn(btn, "bg-emerald-600 text-white hover:bg-emerald-700")}>
              {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />} {t(lang, "lpw.save", "Save")}
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setEditing(true)} data-testid={testId ? `${testId}-edit` : undefined} className={cn(btn, "border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200")}>
            <Pencil className="h-3 w-3" /> {t(lang, "lpw.edit", "Edit")}
          </button>
        )
      ) : null}
    >
      {rows && rows.length ? (
        <div className="mb-2">{rows.map(([l, v, tone], i) => <KV key={i} label={l} value={v} tone={tone} />)}</div>
      ) : null}
      <div className={cn(rows && rows.length ? "border-t border-dashed border-slate-200 pt-2 dark:border-slate-700" : "")}>
        {editing ? (
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={full ? 6 : 4}
            maxLength={8000}
            data-testid={testId ? `${testId}-text` : undefined}
            placeholder={placeholder || t(lang, "lpw.report_placeholder", "Write the report for this bill…")}
            className="w-full resize-y rounded-lg border border-slate-200 bg-white p-2 text-[12px] leading-relaxed outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-950"
          />
        ) : report.text ? (
          <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-slate-700 dark:text-slate-200" data-testid={testId ? `${testId}-saved` : undefined}>{report.text}</p>
        ) : (
          <p className="text-[11.5px] italic text-slate-400">{canEdit ? t(lang, "lpw.report_empty_edit", "No report yet. Click Edit to write one.") : t(lang, "lpw.report_empty", "No report saved.")}</p>
        )}
        {report.savedAt && !editing ? (
          <p className="mt-1 text-[10.5px] text-slate-400">
            {t(lang, "lpw.saved_at", "Saved")} {new Date(report.savedAt).toLocaleString("en-GB")} {report.savedBy ? `· ${report.savedBy}` : ""}
          </p>
        ) : null}
      </div>
    </PanelCard>
  );
}

export const ReportIcons = {
  loading: <Truck className="h-3.5 w-3.5" />,
  payment: <Wallet className="h-3.5 w-3.5" />,
  goods: <Package className="h-3.5 w-3.5" />,
  final: <FileText className="h-3.5 w-3.5" />,
};

// ── Transfer & posting history ────────────────────────────────────────────────────────────────────

type History = {
  stage: LpStage; status: string; transferredForReviewAt: string | null; transferredBy: string | null;
  postedAt: string | null; postedBy: string | null;
  bookingSerials: { journal: string | null; country: string | null; branch: string | null; debit: string | null; credit: string | null };
  roznamcha: null | { id: string; voucherNo: string | null; journalNo: string | null; path: string | null; debitSerial: string | null; creditSerial: string | null; superAdminSerial: string | null; amount: number | null; currency: string | null };
  generalLedger: null | { id: string; entryNo: string | null; status: string | null };
  payments: Array<{ id: string; kind: string; status: string | null; amount: number; currency: string | null; referenceNo: string | null; roznamchaEntryId: string | null; createdAt: string }>;
  loading: { shippingMode: string | null; loadingStatus: string | null; warehouseTransferStatus: string | null; exportStatus: string | null };
};

function fmtDateTime(v: string | null | undefined): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString("en-GB", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function PostingHistoryCard({ lang, purchaseId, refreshKey, paymentHref, loadingHref }: {
  lang: Lang; purchaseId: string | null; refreshKey: number; paymentHref: string | null; loadingHref: string | null;
}) {
  const [data, setData] = useState<History | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!purchaseId) { setData(null); return; }
    let alive = true;
    setLoading(true);
    setError(null);
    fetch(`/api/erp/purchases/local-purchase/${purchaseId}/posting-history?lang=${encodeURIComponent(lang)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (!alive) return; if (j?.ok) setData(j.data); else setError(j?.error?.message || "error"); })
      .catch((e) => { if (alive) setError(String(e?.message || e)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [purchaseId, refreshKey, lang]);

  const pending = t(lang, "lpw.pending", "Pending");
  const stage: LpStage = data?.stage ?? "pending";
  const transferStatus = stage === "pending" ? pending : stage === "awaiting_posting" ? t(lang, "lpw.transferred_review", "Transferred for review") : t(lang, "lpw.transferred", "Transferred");
  const postingStatus = stage === "posted" ? t(lang, "lpw.posted", "Posted") : stage === "awaiting_posting" ? t(lang, "lpw.awaiting_posting", "Awaiting Posting") : pending;
  const statusTone = stage === "posted" ? "emerald" : stage === "awaiting_posting" ? "amber" : undefined;
  const link = (href: string | null, text: string | null, testId?: string) =>
    text ? (href ? <Link href={href} data-testid={testId} className="font-mono text-blue-700 underline underline-offset-2 hover:text-blue-900 dark:text-blue-300">{text}</Link> : <span className="font-mono">{text}</span>) : null;
  const lastPayment = data?.payments?.[0] ?? null;
  const loadingStatus = data
    ? (data.loading.warehouseTransferStatus || data.loading.loadingStatus || data.loading.exportStatus || (stage === "posted" ? t(lang, "lpw.loading_waiting", "Waiting for loading") : null))
    : null;

  return (
    <PanelCard
      testId="lpw-posting-history"
      accent="violet"
      icon={<Landmark className="h-3.5 w-3.5" />}
      title={t(lang, "lpw.history_title", "Business Roznamcha — Transfer & Posting")}
      right={loading ? <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" /> : stage === "posted" ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Clock className="h-4 w-4 text-amber-500" />}
    >
      {!purchaseId ? (
        <p className="py-2 text-[11.5px] text-slate-500">{t(lang, "lpw.history_unsaved", "Pending — save the bill to start its transfer history.")}</p>
      ) : error ? (
        <p className="py-2 text-[11.5px] text-rose-600">{t(lang, "lpw.history_error", "The posting history could not be loaded.")}</p>
      ) : (
        <div data-testid="lpw-history-body" data-stage={stage}>
          <KV label={t(lang, "lpw.transfer_status", "Transfer Status")} value={transferStatus} tone={statusTone} strong />
          <KV label={t(lang, "lpw.posting_status", "Posting Status")} value={postingStatus} tone={statusTone} strong />
          <KV label={t(lang, "lpw.roz_dr_serial", "Roznamcha DR Serial")} value={stage === "posted" ? link(data?.roznamcha?.path ?? null, data?.roznamcha?.debitSerial ?? null, "lpw-dr-serial") : pending} />
          <KV label={t(lang, "lpw.roz_cr_serial", "Roznamcha CR Serial")} value={stage === "posted" ? link(data?.roznamcha?.path ?? null, data?.roznamcha?.creditSerial ?? null, "lpw-cr-serial") : pending} />
          <KV label={t(lang, "lpw.gl_reference", "General Ledger Ref.")} value={stage === "posted" ? link(data?.roznamcha?.path ?? null, data?.generalLedger?.entryNo || data?.roznamcha?.journalNo || data?.roznamcha?.voucherNo || null, "lpw-gl-ref") : pending} />
          <KV label={t(lang, "lpw.transfer_at", "Transfer Date & Time")} value={fmtDateTime(data?.transferredForReviewAt) ?? pending} mono />
          <KV label={t(lang, "lpw.posting_at", "Posting Date & Time")} value={stage === "posted" ? fmtDateTime(data?.postedAt) : pending} mono />
          <KV label={t(lang, "lpw.transferred_by", "Transferred By")} value={data?.transferredBy ?? pending} />
          <KV label={t(lang, "lpw.posted_by", "Posted By")} value={stage === "posted" ? data?.postedBy ?? null : pending} />
          <KV
            label={t(lang, "lpw.payment_ref", "Payment Transfer Ref.")}
            value={lastPayment
              ? link(paymentHref, `${lastPayment.referenceNo || lastPayment.kind} · ${lastPayment.currency || ""} ${fmtAmount(lastPayment.amount)}`, "lpw-payment-ref")
              : stage === "posted" && paymentHref ? link(paymentHref, t(lang, "lpw.open_payment", "Open payment"), "lpw-payment-ref") : pending}
          />
          <KV label={t(lang, "lpw.loading_transfer", "Loading / Warehouse")} value={loadingStatus ? (loadingHref ? link(loadingHref, loadingStatus, "lpw-loading-ref") : loadingStatus) : pending} />
          {stage === "posted" && data?.roznamcha ? (
            <p className="mt-2 flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
              <ShieldCheck className="h-3.5 w-3.5" /> {t(lang, "lpw.duplicate_guard", "Posted once. Transfer is locked to prevent duplicate posting.")}
            </p>
          ) : null}
        </div>
      )}
    </PanelCard>
  );
}
