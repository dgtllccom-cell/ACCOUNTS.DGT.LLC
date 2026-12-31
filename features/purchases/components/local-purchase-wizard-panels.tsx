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
  ArrowRight, Building2, CheckCircle2, Clock, Eye, FileText, Info, Landmark, Loader2, Package, Pencil, Printer, Save, ShieldCheck, Truck, User, Wallet, X,
} from "lucide-react";
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { cn } from "@/lib/utils";
import { reportText, type LpReport, type LpSerials, type LpStage } from "@/lib/purchases/local-purchase-wizard";
import { bkCardClass, bkHeaderClass, BkRowMenu, CompanyPickButton, chosenCompany, useAccountCompanies } from "@/components/booking/booking-ui";

type Lang = SupportedLanguage;

// One look with Purchase / Sales Booking (owner-approved design, 18 Dec 2026): white card, thin blue accent, light shadow.
const CARD = bkCardClass;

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
  void accent; // one colour for every card now (kept in the props so callers do not change)
  return (
    <section className={cn(CARD, "flex min-w-0 flex-col", className)} data-testid={testId}>
      <header className={cn(bkHeaderClass, "justify-between")}>
        <h3 className="flex min-w-0 items-center gap-2 text-sm font-bold">
          {icon ? <span className="flex shrink-0 items-center text-blue-700 dark:text-blue-300">{icon}</span> : null}
          <span className="min-w-0 break-words leading-tight">{title}</span>
        </h3>
        {right}
      </header>
      <div className="min-w-0 flex-1 px-4 py-3">{children}</div>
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
    <div className="grid grid-cols-[minmax(0,42%)_minmax(0,1fr)] items-baseline gap-2 py-[3px] text-[12.5px] leading-snug">
      <span className="text-slate-500 dark:text-slate-400">{label}</span>
      <span className={cn("min-w-0 break-words text-start", strong ? "font-bold" : "font-semibold", mono && "font-mono", empty ? "text-slate-400" : toneCls)}>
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

export function AccountCard({ lang, side, code, fallbackName, testId, companyId, onPickCompany }: {
  lang: Lang; side: "dr" | "cr"; code: string; fallbackName?: string | null; testId?: string;
  /** the company chosen for this bill (saved with the bill); the account's own company when none was chosen */
  companyId?: string | null; onPickCompany?: (c: { id: string; name: string }) => void;
}) {
  const { profile, loading } = useAccountProfile(code, lang);
  const companies = useAccountCompanies(onPickCompany ? code : null, lang);
  const picked = companyId ? chosenCompany(companies, companyId) : null;
  const isDr = side === "dr";
  const a = profile?.account;
  const co = picked ? { id: picked.id, name: picked.name, address: picked.address || null, phone: picked.phone || null, country: profile?.company?.country ?? null } : profile?.company;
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
          <KV label={t(lang, "lpw.company_name", "Company")} value={
            <span className="flex items-start gap-2">
              <span className="min-w-0 flex-1">{co?.name ?? (profile ? <span className="text-slate-400">{t(lang, "lpw.no_linked_company", "No company linked to this account")}</span> : "—")}</span>
              {onPickCompany ? (
                <CompanyPickButton lang={lang} accountCode={code} accountName={a?.name || fallbackName || code}
                  sideLabel={isDr ? t(lang, "lpw.card_purchase_dr", "Purchase Account (DR)") : t(lang, "lpw.card_sales_cr", "Sales Account (CR)")}
                  value={co?.id ?? null} onPick={(c) => onPickCompany({ id: c.id, name: c.name })} testId={`${testId}-company-pick`} />
              ) : null}
            </span>} />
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
  bookingNo: string | null; billNo: string | null; /** the date on the supplier's bill */ billDate?: string | null; date: string; time: string; contractNo: string;
  condition: string; paymentType: string; loadingType: string; origin: string; countryBranch: string;
  branchCode: string; userName: string; status: string; statusTone: "amber" | "blue" | "emerald"; serials: LpSerials;
};

export function BillCard({ lang, bill }: { lang: Lang; bill: BillInfo }) {
  const badge = bill.statusTone === "emerald" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : bill.statusTone === "blue" ? "bg-blue-50 text-blue-700 border-blue-200" : "bg-amber-50 text-amber-700 border-amber-200";
  const initials = String(bill.userName || "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "—";
  return (
    <PanelCard testId="lpw-card-bill" accent="blue" icon={<FileText className="h-4 w-4" />} title={t(lang, "lpw.card_bill", "Bill Details")}
      right={<span data-testid="lpw-bill-status" className={cn("inline-block rounded-full border px-2 py-0.5 text-[11px] font-bold", badge)}>{bill.status}</span>}>
      <KV label={t(lang, "lpw.booking_no", "Booking No.")} value={<SerialPopover lang={lang} bookingNo={bill.bookingNo} serials={bill.serials} />} />
      <KV label={t(lang, "lpw.bill_no", "Bill No.")} value={bill.billNo} mono />
      {bill.billDate && <KV label={t(lang, "rv.bill_date", "Bill date")} value={bill.billDate} mono />}
      <KV label={t(lang, "lpw.booking_date_time", "Booking Date & Time")} value={`${bill.date}${bill.time ? ` · ${bill.time}` : ""}`} mono />
      <KV label={t(lang, "lpw.contract_no", "Contract No.")} value={bill.contractNo} mono />
      <KV label={t(lang, "lpw.payment_condition", "Payment Condition")} value={bill.condition} tone="blue" />
      <KV label={t(lang, "lpw.payment_type", "Payment Type")} value={bill.paymentType} />
      <KV label={t(lang, "lpw.loading_type", "Shipment / Loading Type")} value={bill.loadingType} />
      <KV label={t(lang, "lpw.origin_country", "Origin Country")} value={bill.origin} />
      <div data-testid="lpw-bill-user" className="mt-2 flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/50">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#0b1f44] text-[11px] font-bold text-white">{initials}</span>
        <div className="min-w-0 flex-[1_1_110px]">
          <b className="block break-words text-[12.5px] text-slate-900 dark:text-slate-100">{bill.userName || "—"}</b>
          <small className="block text-[11px] text-slate-500">{t(lang, "lpw.user_name", "User Name")}</small>
        </div>
        <div className="min-w-0 flex-[1_1_120px] border-s border-slate-200 ps-3 dark:border-slate-700">
          <small className="block text-[10.5px] text-slate-500">{t(lang, "lpw.branch_code", "Branch Code")}</small>
          <b className="block font-mono text-[12px] text-blue-700 dark:text-blue-300">{bill.branchCode || "—"}</b>
          <small className="block break-words text-[10.5px] text-slate-500">{bill.countryBranch}</small>
        </div>
      </div>
    </PanelCard>
  );
}

export function InfoCards({ lang, bill, drCode, drName, crCode, crName, companies, onPickCompany }: {
  lang: Lang; bill: BillInfo; drCode: string; drName?: string | null; crCode: string; crName?: string | null;
  /** companies chosen for this bill (pencil on the account cards); saved with the bill, no posting change */
  companies?: { dr?: string | null; cr?: string | null }; onPickCompany?: (side: "dr" | "cr", c: { id: string; name: string }) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-[1.25fr_1fr_1fr]" data-testid="lpw-info-cards">
      <BillCard lang={lang} bill={bill} />
      <AccountCard lang={lang} side="dr" code={drCode} fallbackName={drName} testId="lpw-card-dr" companyId={companies?.dr} onPickCompany={onPickCompany ? (c) => onPickCompany("dr", c) : undefined} />
      <AccountCard lang={lang} side="cr" code={crCode} fallbackName={crName} testId="lpw-card-cr" companyId={companies?.cr} onPickCompany={onPickCompany ? (c) => onPickCompany("cr", c) : undefined} />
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
      <header className={cn(bkHeaderClass, "justify-between")}>
        <h3 className="flex items-center gap-2 text-sm font-bold">
          <Package className="h-4 w-4 text-blue-700 dark:text-blue-300" />
          {title ?? t(lang, "lpw.goods_table", "Goods Table")}
        </h3>
        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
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
                <td className="px-2 py-1.5 text-end font-mono font-extrabold text-[#0b1f44] dark:text-slate-100">{fmtAmount(item.finalCost ?? (Number(item.purchaseCost) || 0) + (Number(item.taxAmount) || 0))}</td>
                {actions && (
                  <td className="px-2 py-1.5 text-center">
                    <BkRowMenu lang={lang} testId={`lpw-goods-menu-${idx}`} items={[
                      onEdit && { key: "edit", label: t(lang, "lpw.edit", "Edit"), icon: Pencil, onClick: () => onEdit(item), testId: "lpw-goods-edit" },
                      onDelete && { key: "delete", label: t(lang, "lpw.delete", "Delete"), icon: X, onClick: () => onDelete(item), danger: true, testId: "lpw-goods-delete" },
                    ]} />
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
          [t(lang, "lpw.final_amount", "Final Amount"), `${currency} ${fmtAmount(total)}`, "text-blue-700 dark:text-blue-300"],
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
            <button type="button" disabled={saving} onClick={save} data-testid={testId ? `${testId}-save` : undefined} className={cn(btn, "bg-blue-700 text-white hover:bg-blue-800")}>
              {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />} {t(lang, "lpw.save", "Save")}
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setEditing(true)} data-testid={testId ? `${testId}-edit` : undefined} title={t(lang, "lpw.edit", "Edit")} aria-label={t(lang, "lpw.edit", "Edit")}
            className="grid h-8 w-8 place-items-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300">
            <Pencil className="h-3.5 w-3.5" />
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
          <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-slate-700 dark:text-slate-200" data-testid={testId ? `${testId}-saved` : undefined}>{reportText(report, lang)}</p>
        ) : (
          <p className="text-[11.5px] italic text-slate-400">{canEdit ? t(lang, "lpw.report_empty_pencil", "No report yet. Press the pencil to write one.") : t(lang, "lpw.report_empty", "No report saved.")}</p>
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
  createdAt?: string | null; createdBy?: string | null;
  voucherLines?: Array<{ side: "debit" | "credit"; serial: string | null; accountCode: string | null; accountName: string | null; narration: string | null; debit: number; credit: number; currency: string | null }>;
  corrections?: Array<{ no: number; at: string; by: string | null; reason: string | null; before: CorrectionSide; after: CorrectionSide }>;
};
type CorrectionSide = { purchaseAccountNo: string | null; salesAccountNo: string | null; amount: number | null };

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


/**
 * Step 5 — shown once the bill is posted. Combines both owner-approved designs (2026-12-02):
 * A "Posted & Next" (banner, progress, references, next actions) and B "Posting Record" (bill history,
 * the Business Roznamcha voucher lines with the balance check, Paid / Remaining / Loading tiles).
 * Everything comes from the posting-history API (DB only): posting serials, Roznamcha DR/CR, payments, loading.
 * Nothing here posts or changes the bill; the "next" buttons open the existing payment and loading pages.
 */
export function PostedNextPanel({ lang, purchaseId, refreshKey, billNo, amount, currency, conditionLabel, payable, paymentHref, loadingHref, loadingLabel, onPrint, onViewVoucher, onBackToRegister, debitAccount, creditAccount, branchName, branchCode, onEditBill, children }: {
  lang: Lang; purchaseId: string | null; refreshKey: number; billNo: string | null; amount: number; currency: string;
  conditionLabel: string; payable: number; paymentHref: string | null; loadingHref: string | null; loadingLabel: string;
  onPrint: () => void; onViewVoucher: (() => void) | null; onBackToRegister: () => void;
  /** where the bill was posted (side panel) */ branchName?: string | null; branchCode?: string | null;
  /** "Edit this bill" in the side panel (administrators, posted bills only) */ onEditBill?: (() => void) | null;
  /** the bill itself (top cards + goods table), shown in the main column */ children?: React.ReactNode;
  /** the bill's own DR / CR accounts — shown when a Roznamcha line does not carry its account */
  debitAccount?: { code: string | null; name: string | null }; creditAccount?: { code: string | null; name: string | null };
}) {
  const [data, setData] = useState<History | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!purchaseId) return;
    let alive = true;
    setError(false);
    fetch(`/api/erp/purchases/local-purchase/${purchaseId}/posting-history?lang=${encodeURIComponent(lang)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (alive) { if (j?.ok) setData(j.data); else setError(true); } })
      .catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [purchaseId, refreshKey, lang]);

  // Payments are summed per currency (never mixed); the open/closed check uses the bill currency only.
  const livePayments = (data?.payments ?? []).filter((p) => !/cancel|void|reject/i.test(String(p.status || "")));
  const paidBy = new Map<string, number>();
  livePayments.forEach((p) => {
    const cur = String(p.currency || currency).toUpperCase();
    paidBy.set(cur, (paidBy.get(cur) || 0) + Number(p.amount || 0));
  });
  const paid = paidBy.get(currency.toUpperCase()) || 0;
  const paidText = paidBy.size ? Array.from(paidBy.entries()).map(([cur, n]) => `${cur} ${fmtAmount(n)}`).join(" + ") : `${currency} ${fmtAmount(0)}`;
  const otherCurrencyPaid = Array.from(paidBy.keys()).some((cur) => cur !== currency.toUpperCase());
  const payOpen = payable > 0 && !otherCurrencyPaid && paid + 0.005 < payable;
  const loadStatus = data ? (data.loading.warehouseTransferStatus || data.loading.loadingStatus || data.loading.exportStatus) : null;
  const loadOpen = !loadStatus || /pending|waiting|not/i.test(loadStatus);
  const openCount = (payOpen ? 1 : 0) + (loadOpen ? 1 : 0);
  const posted = data?.stage === "posted";
  const steps: Array<{ key: string; label: string; sub: string | null; done: boolean }> = [
    { key: "booked", label: t(lang, "lpw.s5_booked", "Booked"), sub: billNo, done: true },
    { key: "reviewed", label: t(lang, "lpw.s5_reviewed", "Reviewed"), sub: fmtDateTime(data?.transferredForReviewAt), done: Boolean(data?.transferredForReviewAt) || posted },
    { key: "posted", label: t(lang, "lpw.posted", "Posted"), sub: fmtDateTime(data?.postedAt), done: posted },
    { key: "next", label: t(lang, "lpw.s5_pay_load", "Pay & Load"), sub: openCount ? `${openCount} ${t(lang, "lpw.s5_open_items", "open items")}` : t(lang, "lpw.s5_all_done", "All done"), done: openCount === 0 },
  ];
  const money = (n: number) => `${currency} ${fmtAmount(n)}`;
  const lines = (data?.voucherLines ?? []).map((l) => {
    const own = l.side === "credit" ? creditAccount : debitAccount;
    return l.accountCode || !own?.code ? l : { ...l, accountCode: own.code, accountName: l.accountName || own.name };
  });
  const voucherCurrency = String(lines.find((l) => l.currency)?.currency || data?.roznamcha?.currency || currency).toUpperCase();
  const drTotal = lines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0);
  const crTotal = lines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0);
  const balanced = lines.length > 0 && Math.abs(drTotal - crTotal) < 0.005;
  const historyItems: Array<{ key: string; label: string; sub: string | null; done: boolean }> = [
    { key: "draft", label: t(lang, "lpw.s5_draft_saved", "Draft saved"), sub: [fmtDateTime(data?.createdAt), data?.createdBy].filter(Boolean).join(" · ") || null, done: true },
    { key: "review", label: t(lang, "lpw.transferred_review", "Transferred for review"), sub: [fmtDateTime(data?.transferredForReviewAt), data?.transferredBy].filter(Boolean).join(" · ") || null, done: Boolean(data?.transferredForReviewAt) || posted },
    { key: "posted", label: t(lang, "lpw.s5_posted_roz", "Posted to Business Roznamcha"), sub: [fmtDateTime(data?.postedAt), data?.postedBy, [data?.roznamcha?.debitSerial, data?.roznamcha?.creditSerial].filter(Boolean).join(" / ")].filter(Boolean).join(" · ") || null, done: posted },
    { key: "pay", label: t(lang, "lpw.s5_payment", "Payment"), sub: `${t(lang, "lpw.s5_paid", "Paid")} ${paidText}`, done: !payOpen && !otherCurrencyPaid },
    { key: "load", label: t(lang, "lpw.s5_loading", "Loading"), sub: loadStatus || t(lang, "lpw.loading_waiting", "Waiting for loading"), done: !loadOpen },
    // every admin correction of the posted bill, in order (Edited 1, Edited 2, …)
    ...(data?.corrections ?? []).map((c) => ({
      key: `edit-${c.no}`,
      label: `${t(lang, "lpw.s5_edited", "Bill edited")} ${c.no}`,
      sub: [fmtDateTime(c.at), c.by, c.reason,
        c.before.purchaseAccountNo !== c.after.purchaseAccountNo ? `DR ${c.before.purchaseAccountNo || "—"} → ${c.after.purchaseAccountNo || "—"}` : null,
        c.before.salesAccountNo !== c.after.salesAccountNo ? `CR ${c.before.salesAccountNo || "—"} → ${c.after.salesAccountNo || "—"}` : null,
        c.before.amount !== c.after.amount ? `${money(c.before.amount ?? 0)} → ${money(c.after.amount ?? 0)}` : null,
      ].filter(Boolean).join(" · ") || null,
      done: true,
    })),
  ];
  const btn = "inline-flex h-10 min-w-[150px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-[13px] font-bold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
  const side = "rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.05),0_6px_16px_-10px_rgba(16,24,40,0.18)] dark:border-slate-800 dark:bg-slate-900";
  const sideHead = (small: string, big: React.ReactNode) => (
    <div className="border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
      <small className="block text-[10.5px] font-bold uppercase tracking-wide text-slate-500">{small}</small>
      <b className="block text-[14px] text-[#0b1f44] dark:text-slate-100">{big}</b>
    </div>
  );
  const corrections = data?.corrections ?? [];

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[280px_minmax(0,1fr)]" data-testid="lpw-step5" data-stage={data?.stage ?? (error ? "error" : "loading")}>
      {/* Side panel: status (when / where / by), Business Roznamcha DR / CR, bill history and Edit this bill */}
      <aside className="space-y-3 xl:sticky xl:top-3" data-testid="lpw-step5-side">
        <section className={side} data-testid="lpw-step5-status">
          {sideHead(t(lang, "lpw.s5_status", "Status"), <span className="flex items-center gap-1.5">{posted ? <CheckCircle2 className="h-4 w-4 text-blue-700" /> : <Clock className="h-4 w-4 text-amber-500" />}{posted ? t(lang, "lpw.posted", "Posted") : t(lang, "lpw.awaiting_posting", "Awaiting Posting")}</span>)}
          <dl className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-2 gap-y-2 px-4 py-3 text-[12.5px]">
            <dt className="text-slate-500">{t(lang, "lpw.s5_when", "When")}</dt><dd className="font-semibold">{fmtDateTime(data?.postedAt) || "—"}</dd>
            <dt className="text-slate-500">{t(lang, "lpw.s5_where", "Where")}</dt><dd className="font-semibold">{branchName || "—"}{branchCode ? <span className="block font-mono text-[11px] font-normal text-slate-500">{branchCode}</span> : null}</dd>
            <dt className="text-slate-500">{t(lang, "lpw.s5_by", "By")}</dt><dd className="font-semibold">{data?.postedBy || "—"}</dd>
          </dl>
        </section>
        <section className={side} data-testid="lpw-step5-roz-side">
          {sideHead(t(lang, "lpw.s5_voucher", "Business Roznamcha Voucher"), data?.roznamcha?.voucherNo || data?.roznamcha?.journalNo || "—")}
          <div className="space-y-2 px-4 py-3">
            {([["DR", data?.roznamcha?.debitSerial, debitAccount?.name], ["CR", data?.roznamcha?.creditSerial, creditAccount?.name]] as const).map(([k, serial, name]) => (
              <div key={k} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800/40">
                <span className="rounded-md bg-blue-700 px-1.5 py-0.5 text-[10.5px] font-black text-white">{k}</span>
                <div className="min-w-0">
                  {data?.roznamcha?.path && serial ? <Link href={data.roznamcha.path} className="block font-mono text-[13px] font-bold text-blue-700 underline underline-offset-2">{serial}</Link> : <b className="block font-mono text-[13px] text-slate-500">{serial || "—"}</b>}
                  <small className="block truncate text-[11px] text-slate-500">{name || ""}</small>
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className={side} data-testid="lpw-step5-history">
          {sideHead(t(lang, "lpw.s5_bill_history", "Bill History"), <span data-testid="lpw-edit-count">✎ {t(lang, "lpw.s5_edited_times", "Edited {n} times").replace("{n}", String(corrections.length))}</span>)}
          <ol className="space-y-2.5 px-4 py-3">
            {historyItems.map((h) => (
              <li key={h.key} className="flex gap-2" data-done={h.done ? "1" : "0"}>
                <span className={cn("mt-1 h-3 w-3 shrink-0 rounded-full border-2", h.done ? "border-blue-700 bg-blue-700" : "border-amber-500 bg-white dark:bg-slate-950")} />
                <div className="min-w-0">
                  <div className="text-[12.5px] font-bold text-slate-900 dark:text-white">{h.label}</div>
                  <div className="break-words text-[11px] text-slate-500">{h.sub || "—"}</div>
                </div>
              </li>
            ))}
          </ol>
          {posted ? (
            <p className="mx-4 mb-3 flex items-center gap-1 rounded-lg bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <ShieldCheck className="h-3.5 w-3.5 text-blue-700" /> {t(lang, "lpw.duplicate_guard", "Posted once. Transfer is locked to prevent duplicate posting.")}
            </p>
          ) : null}
          {onEditBill ? (
            <div className="px-4 pb-3">
              <button type="button" onClick={onEditBill} data-testid="lpw-edit-posted-step5" className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white text-[13px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                <Pencil className="h-4 w-4" /> {t(lang, "lpw.edit_this_bill", "Edit this bill")}
              </button>
            </div>
          ) : null}
        </section>
      </aside>

      <div className="min-w-0 space-y-3">
      <div className={cn(CARD, "flex flex-wrap items-center gap-3 px-4 py-3")}>
        <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white", posted ? "bg-blue-700" : "bg-amber-500")}>
          {posted ? <CheckCircle2 className="h-5 w-5" /> : data || error ? <Clock className="h-5 w-5" /> : <Loader2 className="h-5 w-5 animate-spin" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-bold text-[#0b1f44] dark:text-white">
            {posted ? t(lang, "lpw.posted_ok", "Transferred and posted to Business Roznamcha.")
              : error ? t(lang, "lpw.history_error", "The posting history could not be loaded.")
              : t(lang, "lpw.awaiting_posting", "Awaiting Posting")}
          </div>
          <div className="text-[11.5px] text-slate-500 dark:text-slate-300">
            <span className="font-mono font-bold">{billNo || "—"}</span>
            {data?.postedAt ? <> · {fmtDateTime(data.postedAt)}</> : null}
            {posted ? <> · {t(lang, "lpw.s5_locked", "posted once, transfer locked")}</> : null}
          </div>
        </div>
        <div className="text-end">
          <div className="text-[10.5px] font-bold uppercase text-slate-500">{t(lang, "lpw.total_amount", "Total Amount")}</div>
          <div dir="ltr" className="text-[20px] font-black tabular-nums text-[#0b1f44] dark:text-white">{money(amount)}</div>
          <span className="text-[11px] font-semibold text-slate-500">{conditionLabel}</span>
        </div>
      </div>

      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="lpw-step5-progress">
        {steps.map((st) => (
          <li key={st.key} className={cn(CARD, "flex items-start gap-2 px-3 py-2")} data-done={st.done ? "1" : "0"}>
            <span className={cn("mt-1 h-2.5 w-2.5 shrink-0 rounded-full", st.done ? "bg-blue-700" : "bg-amber-500")} />
            <div className="min-w-0">
              <div className="text-[12.5px] font-bold text-slate-800 dark:text-slate-100">{st.label}</div>
              <div className="break-words text-[11px] text-slate-500">{st.sub || "—"}</div>
            </div>
          </li>
        ))}
      </ol>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="lpw-step5-tiles">
        <div className={cn(CARD, "p-4")}>
          <div className="text-[10.5px] font-bold uppercase text-slate-500">{t(lang, "lpw.s5_paid", "Paid")}</div>
          <div dir="ltr" className="text-[20px] font-black tabular-nums text-[#0b1f44] dark:text-white">{paidText}</div>
          <div className="text-[11px] text-slate-500"><span dir="ltr">/ {money(payable)}</span></div>
        </div>
        <div className={cn(CARD, "p-4")}>
          <div className="text-[10.5px] font-bold uppercase text-slate-500">{t(lang, "lpw.s5_remaining", "Remaining")}</div>
          <div dir="ltr" className="text-[20px] font-black tabular-nums text-[#0b1f44] dark:text-white">{otherCurrencyPaid ? "—" : money(Math.max(0, payable - paid))}</div>
          <div className="text-[11px] text-slate-500">{conditionLabel}</div>
        </div>
        <div className={cn(CARD, "p-4")}>
          <div className="text-[10.5px] font-bold uppercase text-slate-500">{t(lang, "lpw.s5_loading", "Loading")}</div>
          <div className="text-[17px] font-black text-[#0b1f44] dark:text-white">{loadStatus || t(lang, "lpw.loading_waiting", "Waiting for loading")}</div>
          <div className="text-[11px] text-slate-500">{loadingLabel}</div>
        </div>
      </div>

      {children}

      <section data-testid="lpw-step5-voucher-card" className={CARD}>
          <div className={cn(bkHeaderClass, "flex-wrap justify-between")}>
            <div className="min-w-0">
              <div className="text-sm font-bold">{t(lang, "lpw.s5_voucher", "Business Roznamcha Voucher")}</div>
              <div className="break-all font-mono text-[12px] text-slate-500">{data?.roznamcha?.voucherNo || data?.roznamcha?.journalNo || billNo || "—"} · {fmtDateTime(data?.postedAt) || "—"}</div>
            </div>
            {posted ? <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold uppercase text-emerald-700">{t(lang, "lpw.posted", "Posted")}</span> : null}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-[12px]" data-testid="lpw-step5-voucher-table">
              <thead>
                <tr className="bg-slate-50 text-[10.5px] uppercase text-slate-500 dark:bg-slate-900">
                  <th className="px-3 py-2 text-start">{t(lang, "lpw.s5_serial", "Serial")}</th>
                  <th className="px-3 py-2 text-start">{t(lang, "lpw.s5_account", "Account")}</th>
                  <th className="px-3 py-2 text-start">{t(lang, "lpw.s5_narration", "Narration")}</th>
                  <th className="px-3 py-2 text-end">{t(lang, "lpw.s5_debit", "Debit")} ({voucherCurrency})</th>
                  <th className="px-3 py-2 text-end">{t(lang, "lpw.s5_credit", "Credit")} ({voucherCurrency})</th>
                </tr>
              </thead>
              <tbody>
                {lines.length ? lines.map((l, i) => (
                  <tr key={i} className="border-b border-slate-100 align-top dark:border-slate-800">
                    <td className="px-3 py-2 font-mono">
                      {data?.roznamcha?.path && l.serial ? <Link href={data.roznamcha.path} className="text-blue-700 underline underline-offset-2">{l.serial}</Link> : (l.serial || "—")}
                    </td>
                    <td className="px-3 py-2"><div className="font-bold text-slate-900 dark:text-white">{l.accountCode || "—"}</div><div className="text-[11px] text-slate-500">{l.accountName || ""}</div></td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{l.narration || "—"}</td>
                    <td dir="ltr" className="px-3 py-2 text-end font-bold tabular-nums">{l.debit ? fmtAmount(l.debit) : "—"}</td>
                    <td dir="ltr" className="px-3 py-2 text-end font-bold tabular-nums">{l.credit ? fmtAmount(l.credit) : "—"}</td>
                  </tr>
                )) : (
                  <tr><td colSpan={5} className="px-3 py-3 text-center text-slate-500">{data ? t(lang, "lpw.s5_no_lines", "No voucher lines yet") : <Loader2 className="mx-auto h-4 w-4 animate-spin" />}</td></tr>
                )}
              </tbody>
              {lines.length ? (
                <tfoot>
                  <tr className="bg-slate-50 font-black dark:bg-slate-900" data-testid="lpw-step5-balance" data-balanced={balanced ? "1" : "0"}>
                    <td colSpan={3} className={cn("px-3 py-2", balanced ? "text-blue-700" : "text-rose-700")}>{balanced ? t(lang, "lpw.s5_balanced", "Balanced") : t(lang, "lpw.s5_not_balanced", "Not balanced")}</td>
                    <td dir="ltr" className="px-3 py-2 text-end tabular-nums">{fmtAmount(drTotal)}</td>
                    <td dir="ltr" className="px-3 py-2 text-end tabular-nums">{fmtAmount(crTotal)}</td>
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
      </section>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <PanelCard testId="lpw-step5-refs" accent="violet" icon={<Landmark className="h-4 w-4" />} title={t(lang, "lpw.s5_refs", "Posting References")}
          right={data?.roznamcha?.path ? <Link href={data.roznamcha.path} className="text-[11px] font-bold text-blue-700 underline underline-offset-2" data-testid="lpw-step5-roz-link">{t(lang, "lpw.s5_open_roz", "Open Roznamcha entry")}</Link> : null}>
          <KV label={t(lang, "lpw.s5_global_serial", "Global Serial")} value={data?.roznamcha?.superAdminSerial ?? null} mono />
          <KV label={t(lang, "lpw.s5_country_serial", "Country Serial")} value={data?.bookingSerials?.country ?? null} mono />
          <KV label={t(lang, "lpw.s5_branch_serial", "Branch Serial")} value={data?.bookingSerials?.branch ?? null} mono />
          <KV label={t(lang, "lpw.roz_dr_serial", "Roznamcha DR Serial")} value={data?.roznamcha?.debitSerial ?? null} mono tone="blue" />
          <KV label={t(lang, "lpw.roz_cr_serial", "Roznamcha CR Serial")} value={data?.roznamcha?.creditSerial ?? null} mono tone="blue" />
          <KV label={t(lang, "lpw.gl_reference", "General Ledger Ref.")} value={data?.generalLedger?.entryNo || data?.roznamcha?.journalNo || data?.roznamcha?.voucherNo || null} mono />
        </PanelCard>

        <PanelCard testId="lpw-step5-next" accent="emerald" icon={<ArrowRight className="h-4 w-4 rtl:rotate-180" />} title={t(lang, "lpw.s5_next", "What happens next")}
          right={<span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700">{openCount} {t(lang, "lpw.s5_open", "open")}</span>}>
          <div className="space-y-2 pt-1">
            <div data-testid="lpw-step5-pay" data-open={payOpen ? "1" : "0"} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
              <Wallet className="h-4 w-4 shrink-0 text-blue-700" />
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-bold text-slate-900 dark:text-white">{t(lang, "lpw.s5_payment", "Payment")} — <span dir="ltr">{money(payable)}</span></div>
                <div className="text-[11px] text-slate-500">
                  <span dir="ltr">{t(lang, "lpw.s5_paid", "Paid")} {paidText}</span> · {otherCurrencyPaid ? t(lang, "lpw.s5_pay_check", "check the payment page") : payOpen ? t(lang, "lpw.s5_pay_open", "not fully paid yet") : t(lang, "lpw.s5_pay_done", "paid")}
                </div>
              </div>
              {paymentHref ? (
                <Link href={paymentHref} data-testid="lpw-step5-pay-btn" className={cn("inline-flex h-9 items-center gap-1 rounded-xl px-3 text-[12.5px] font-bold",
                  payOpen ? "bg-blue-700 text-white hover:bg-blue-800" : "border border-slate-300 text-slate-700 dark:text-slate-200")}>
                  {payOpen ? t(lang, "lpw.s5_pay_now", "Pay now") : t(lang, "lpw.open_payment", "Open payment")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                </Link>
              ) : null}
            </div>
            <div data-testid="lpw-step5-load" data-open={loadOpen ? "1" : "0"} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
              <Truck className="h-4 w-4 shrink-0 text-blue-700" />
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-bold text-slate-900 dark:text-white">{loadingLabel}</div>
                <div className="text-[11px] text-slate-500">{loadStatus || t(lang, "lpw.loading_waiting", "Waiting for loading")}</div>
              </div>
              {loadingHref ? (
                <Link href={loadingHref} data-testid="lpw-step5-load-btn" className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-300 px-3 text-[12.5px] font-bold text-slate-700 hover:bg-slate-50 dark:text-slate-200">
                  {t(lang, "lpw.s5_open_loading", "Open loading")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                </Link>
              ) : null}
            </div>
          </div>
        </PanelCard>
      </div>

      <div className={cn(CARD, "flex flex-wrap items-center justify-end gap-2 p-2")}>
        <button type="button" onClick={onPrint} data-testid="lpw-step5-print" className={btn}>
          <Printer className="h-4 w-4" /> {t(lang, "lpw.print_pdf", "Print / PDF")}
        </button>
        {onViewVoucher ? (
          <button type="button" onClick={onViewVoucher} data-testid="lpw-step5-voucher" className={btn}>
            <Eye className="h-4 w-4" /> {t(lang, "lpw.view_voucher", "View Voucher")}
          </button>
        ) : null}
        <button type="button" onClick={onBackToRegister} data-testid="lpw-step5-register" className="inline-flex h-10 min-w-[150px] items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 text-[13px] font-bold text-white hover:bg-blue-800">
          {t(lang, "lpw.s5_back_register", "Back to register")}
        </button>
      </div>
      </div>
    </div>
  );
}
