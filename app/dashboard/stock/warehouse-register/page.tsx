"use client";

import { localizeGoods } from "@/lib/i18n/transliteration";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Boxes, Hourglass, MoreVertical, ShoppingCart, Truck, Warehouse } from "lucide-react";
import { stockToneClasses } from "@/components/reports/stock-summary-card";
import { SavedText } from "@/components/i18n/saved-text";
import { DemoCard } from "@/components/ui/demo-card";
import { translateHeader } from "@/lib/i18n/table-headers";
import { translateValue } from "@/lib/i18n/table-values";
import { openUniversalPrintReport } from "@/lib/reports/universal-print-engine";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DESTINATION_CATEGORIES,
  type DestinationCategory,
  type DestinationGroup,
  type PurchaseRow,
} from "@/lib/stock/purchase-movements";

const REGISTER_ROLES = ["super_admin", "country_admin", "branch_admin"] as const;
type RegisterRole = typeof REGISTER_ROLES[number];
const isRegisterRole = (value: unknown): value is RegisterRole => REGISTER_ROLES.some((role) => role === value);
const ROLE_LABEL = { super_admin: "SUPER ADMIN", country_admin: "COUNTRY ADMIN", branch_admin: "BRANCH ADMIN" } as const;
type RegisterContext = { userName?: string | null; roleName?: string | null; countryName?: string | null; mainBranchName?: string | null; branchName?: string | null; userCode?: string | null; branchCode?: string | null };
type UnitQuantity = { unit: string; quantity: number | null };
type RegisterGroup = { id: string; label: string; bills: number; available: UnitQuantity[] };
type RegisterStock = { unit: string; onHand: number | null; reserved: number | null; loading: number | null; remaining: number | null; available: number | null };
type RegisterCoverage = { limited?: boolean; missingStockUnits?: boolean; userAvailabilityIsManagedOnly?: boolean };
type RegisterPurchase = PurchaseRow & { salesCount?: number | null };
type Translator = (label: string) => string;

const REGISTER_LABELS: Record<string, Record<string, string>> = {
  "Purchase Stock Details": { ur: "خریداری اسٹاک کی تفصیل", ar: "تفاصيل مخزون الشراء", fa: "جزئیات موجودی خرید", ps: "د پېر زېرمې جزئیات" },
  "Destination & Re-export Stock": { ur: "منزل اور دوبارہ برآمدی اسٹاک", ar: "مخزون الوجهة وإعادة التصدير", fa: "موجودی مقصد و صادرات مجدد", ps: "د منزل او بیا صادرولو زېرمه" },
  "Where the goods are going · click to filter": { ur: "مال کہاں جا رہا ہے · فلٹر کے لیے کلک کریں", ar: "إلى أين تذهب البضائع · انقر للتصفية", fa: "کالا به کجا می‌رود · برای فیلتر کلیک کنید", ps: "مال چېرته ځي · د فلټر لپاره کلیک وکړئ" },
  "Bills": { ur: "بل", ar: "الفواتير", fa: "صورتحساب‌ها", ps: "بېلونه" },
  "Remaining balance": { ur: "باقی بیلنس", ar: "الرصيد المتبقي", fa: "مانده باقی", ps: "پاتې بیلانس" },
  "Click a row to open it": { ur: "کھولنے کے لیے قطار پر کلک کریں", ar: "انقر على صف لفتحه", fa: "برای باز کردن روی ردیف کلیک کنید", ps: "د خلاصولو لپاره په قطار کلیک وکړئ" },
  "BRANCH & USER DETAIL": { ur: "برانچ اور صارف کی تفصیل", ar: "تفاصيل الفرع والمستخدم", fa: "جزئیات شعبه و کاربر", ps: "د څانګې او کارن جزئیات" },
  "BILLS + AVAILABLE STOCK": { ur: "بل اور دستیاب اسٹاک", ar: "الفواتير والمخزون المتاح", fa: "صورتحساب‌ها و موجودی در دسترس", ps: "بېلونه او شته زېرمه" },
  "STOCK TYPE": { ur: "اسٹاک کی قسم", ar: "نوع المخزون", fa: "نوع موجودی", ps: "د زېرمې ډول" },
  "VIEW BILL DETAIL": { ur: "بل کی تفصیل دیکھیں", ar: "عرض تفاصيل الفاتورة", fa: "مشاهده جزئیات صورتحساب", ps: "د بېل جزئیات وګورئ" },
  "LOADING ENTRIES": { ur: "لوڈنگ کے اندراجات", ar: "سجلات التحميل", fa: "ثبت‌های بارگیری", ps: "د بارولو ثبتونه" },
  "TRANSFER HISTORY": { ur: "منتقلی کی تاریخ", ar: "سجل التحويلات", fa: "تاریخچه انتقال‌ها", ps: "د لېږد مخینه" },
  "BRANCH ADMIN": { ur: "برانچ ایڈمن", ar: "مسؤول الفرع", fa: "مدیر شعبه", ps: "د څانګې مدیر" },
  "SUMMARY IS LIMITED TO THE VERIFIED RECORDS LOADED.": { ur: "خلاصہ صرف تصدیق شدہ دستیاب ریکارڈ تک محدود ہے۔", ar: "يقتصر الملخص على السجلات المحمّلة التي تم التحقق منها.", fa: "خلاصه محدود به سوابق تأییدشدهٔ بارگذاری‌شده است.", ps: "لنډیز یوازې تر هغو کتل شوو ثبتونو پورې محدود دی چې رااخیستل شوي دي." },
  "STOCK WITHOUT A VERIFIED UNIT IS NOT INCLUDED IN THE QUANTITIES.": { ur: "بغیر تصدیق شدہ اکائی والا اسٹاک مقدار میں شامل نہیں ہے۔", ar: "المخزون الذي لم تُتحقق وحدة قياسه غير مشمول في الكميات.", fa: "موجودی بدون واحد تأییدشده در مقادیر محاسبه نشده است.", ps: "هغه زېرمه چې واحد یې تایید شوی نه وي په شمېر کې نه شاملیږي." },
  "USER TOTALS INCLUDE ONLY STOCK LINKED TO A USER.": { ur: "صارف کے میزان میں صرف اس سے منسلک اسٹاک شامل ہے۔", ar: "تشمل إجماليات المستخدم المخزون المرتبط بمستخدم فقط.", fa: "مجموع کاربر فقط موجودی مرتبط با کاربر را شامل می‌شود.", ps: "د کارن په ټولیز شمېر کې یوازې له کارن سره تړلې زېرمه شامله ده." },
  "LOADING & STOCK TRANSFER ENTRIES": { ur: "لوڈنگ اور اسٹاک منتقلی کے اندراجات", ar: "سجلات التحميل ونقل المخزون", fa: "ثبت‌های بارگیری و انتقال موجودی", ps: "د بارولو او زېرمې لېږد ثبتونه" },
};

function quantities<T>(rows: readonly T[], unitOf: (row: T) => string, valueOf: (row: T) => number): UnitQuantity[] {
  const byUnit = new Map<string, number>();
  for (const row of rows) {
    const unit = unitOf(row).trim();
    const qty = valueOf(row);
    if (!Number.isFinite(qty)) continue;
    byUnit.set(unit, (byUnit.get(unit) ?? 0) + qty);
  }
  return Array.from(byUnit, ([unit, quantity]) => ({ unit, quantity })).sort((a, b) => a.unit.localeCompare(b.unit));
}

const CATEGORY_LABEL: Record<DestinationCategory, string> = {
  warehouse: "WAREHOUSE",
  re_export: "RE-EXPORT",
  local_sale: "LOCAL SALE",
  in_transit: "IN TRANSIT",
  loading: "LOADING",
  hold: "HOLD",
};
const CATEGORY_TONE: Record<DestinationCategory, "blue" | "amber" | "rose" | "emerald" | "slate"> = {
  warehouse: "emerald",
  re_export: "blue",
  local_sale: "amber",
  in_transit: "rose",
  loading: "amber",
  hold: "slate",
};

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });
const DASH = "—";

const KPI_ICON = { blue: ShoppingCart, amber: Truck, rose: Hourglass, emerald: Warehouse, slate: Boxes } as const;
const KPI_TONE = { blue: "blue", amber: "amber", rose: "rose", emerald: "emerald", slate: "slate" } as const;

/** Top KPI card: icon, label and "value unit" — same look as the other Stock pages (components/reports/stock-summary-card). */
function Kpi({ label, value, unit, tone }: { label: string; value: string; unit: string; tone: "blue" | "amber" | "rose" | "emerald" | "slate" }) {
  const c = stockToneClasses(KPI_TONE[tone]);
  const Icon = KPI_ICON[tone];
  return (
    <div className={`flex min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 shadow-xs ${c.card}`}>
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${c.icon}`}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-500 [overflow-wrap:anywhere] dark:text-slate-400">{label}:</span>
        <span className="flex flex-wrap items-baseline gap-1">
          <span className={`font-mono text-sm font-black leading-tight [overflow-wrap:anywhere] sm:text-base ${c.value}`} dir="ltr">{value}</span>
          {unit && <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">{unit}</span>}
        </span>
      </div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-t-[3px] border-slate-200 border-t-teal-700 bg-white shadow-2xs [&_thead]:bg-transparent [&_thead]:text-slate-500">
      <h2 className="px-3 pt-3 pb-1.5 text-sm font-black text-slate-900">{title}</h2>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}

const VIEW_BASE = "/dashboard/stock/warehouse-register/view";

/** Stock URLs carry real entry IDs, never display numbers or lot references. */
const billHref = (p: { billType: string; billId: string }) =>
  `${VIEW_BASE}?kind=bill&type=${encodeURIComponent(p.billType)}&id=${encodeURIComponent(p.billId)}`;

function movementHref(m: { id: string }): string | undefined {
  const [prefix, ...parts] = m.id.split(":");
  const id = parts.join(":");
  const kind = { lane: "loading", stock: "transfer", goods: "goods_transfer" }[prefix];
  return kind && id ? `${VIEW_BASE}?kind=${kind}&id=${encodeURIComponent(id)}` : undefined;
}

type RowAction = { label: string; href: string; count?: number | null };
function RowMenu({ t, rtl, reference, actions }: { t: Translator; rtl: boolean; reference: string; actions: RowAction[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`${t("ACTIONS")}: ${reference}`} title={t("ACTIONS")}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-teal-800 transition hover:bg-teal-100 focus-visible:outline-2 focus-visible:outline-teal-700 lg:min-h-8 lg:min-w-8">
          <MoreVertical aria-hidden="true" size={16} />
        </button>
      </PopoverTrigger>
      <PopoverContent dir={rtl ? "rtl" : "ltr"} aria-label={`${t("ACTIONS")}: ${reference}`}
        align={rtl ? "start" : "end"} collisionPadding={8} className="w-56 max-w-[calc(100vw-1rem)] p-1">
        {actions.map(({ label, href, count }) => (
          <Link key={label} href={href} onClick={() => setOpen(false)}
            className="flex min-h-11 items-center justify-between gap-2 rounded-md px-2.5 text-start text-xs font-semibold leading-normal text-slate-800 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-teal-700 dark:text-slate-100 dark:hover:bg-teal-950 lg:min-h-8">
            <span>{t(label)}</span>
            {count !== undefined && <span dir="ltr" className="rounded bg-slate-100 px-1.5 font-mono text-[10px] text-slate-600">{count == null ? DASH : fmt(count)}</span>}
          </Link>
        ))}
      </PopoverContent>
    </Popover>
  );
}

function billActions(p: RegisterPurchase): RowAction[] {
  const href = billHref(p);
  const count = (kind: "loading" | "transfer") => new Set(p.movements.filter((m) => m.kind === kind).map((m) => m.id)).size;
  return [
    { label: "VIEW BILL DETAIL", href: `${href}#bill-details` },
    { label: "PRINT", href: `${href}&print=1` },
    { label: "LOADING ENTRIES", href: `${href}#loading`, count: count("loading") },
    { label: "TRANSFER HISTORY", href: `${href}#transfers`, count: count("transfer") },
    { label: "SALES ENTRIES", href: `${href}#sales`, count: p.salesCount ?? null },
    { label: "REMAINING BALANCE", href: `${href}#remaining` },
  ];
}

const entryActions = (href: string): RowAction[] => [{ label: "VIEW", href }, { label: "PRINT", href: `${href.split("#")[0]}&print=1` }];

function SerialTooltip({ purchase, rowIdx, t }: { purchase: PurchaseRow; rowIdx: number; t: (label: string) => string }) {
  const [open, setOpen] = useState(false);
  const parts = [
    { label: t("SA/SERIAL"), val: purchase.serials.superAdmin },
    { label: t("COUNTRY SERIAL"), val: purchase.serials.country },
    { label: t("BRANCH SERIAL"), val: purchase.serials.branch },
    { label: t("ENTRY SERIAL"), val: purchase.serials.entry || String(rowIdx).padStart(5, "0") },
  ];
  return (
    <div
      className="relative inline-block"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <span className="cursor-help rounded-md px-1.5 py-0.5 font-mono text-[10px] font-black text-slate-700 bg-slate-100 hover:bg-teal-100 hover:text-teal-900 transition">
        {rowIdx}
      </span>
      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 min-w-[220px] rounded-xl border border-slate-200 bg-white p-2.5 text-xs shadow-xl backdrop-blur-md">
          <div className="mb-1.5 text-[9px] font-black uppercase text-teal-800 tracking-wider">
            {t("AUDIT SERIALS")}
          </div>
          <div className="space-y-1">
            {parts.map((p, i) => (
              <div key={i} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-0.5 text-[10px]">
                <span className="text-slate-500 font-medium">{p.label}:</span>
                <span className="font-mono font-bold text-slate-900">{p.val || DASH}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function SerialDetails({ purchase, onClose, t }: { purchase: PurchaseRow; onClose: () => void; t: (label: string) => string }) {
  const parts = [
    [t("SA/SERIAL"), purchase.serials.superAdmin],
    [t("COUNTRY SERIAL"), purchase.serials.country],
    [t("BRANCH SERIAL"), purchase.serials.branch],
    [t("ENTRY SERIAL"), purchase.serials.entry],
  ];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" role="presentation" onMouseDown={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="warehouse-serial-title"
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-teal-200 bg-white shadow-2xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 bg-gradient-to-r from-teal-900 to-teal-700 px-5 py-4 text-white">
          <div>
            <div className="flex items-center gap-2">
              <span className={`rounded-md px-2 py-1 text-xs font-black ${purchase.billType === "booking" ? "bg-blue-100 text-blue-900" : "bg-amber-100 text-amber-900"}`}>
                {purchase.billType === "booking" ? "B" : "L"}
              </span>
              <h2 id="warehouse-serial-title" className="font-mono text-lg font-black">{purchase.purchaseNo}</h2>
            </div>
            <p className="mt-1 text-xs text-teal-100">{purchase.purchaseDate || DASH}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t("CLOSE")} className="grid h-8 w-8 place-items-center rounded-full border border-white/30 text-xl hover:bg-white/10">×</button>
        </header>
        <div className="space-y-4 p-5">
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            {parts.map(([label, value], index) => (
              <div key={label} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-[10px] font-black uppercase tracking-wide text-slate-500">{index + 1}. {label}</div>
                <div className="mt-1 break-all font-mono text-sm font-black text-slate-950">{value}</div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-teal-100 bg-teal-50 p-3 text-xs">
            <div><span className="block text-[10px] font-black uppercase text-teal-700">{t("MAIN BRANCH")}</span><span className="font-mono font-black text-slate-950">{purchase.mainBranchCode}</span></div>
            <div><span className="block text-[10px] font-black uppercase text-teal-700">{t("CITY BRANCH")}</span><span className="font-mono font-black text-slate-950">{purchase.cityBranchCode}</span></div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">{t("CLOSE")}</button>
            <Link href={billHref(purchase)} className="rounded-lg bg-teal-800 px-3 py-2 text-xs font-black text-white">{t("VIEW")} {t("DETAILS")}</Link>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function WarehouseStockRegisterPage() {
  const lang = useActiveLanguage();
  const t = (label: string) => REGISTER_LABELS[label]?.[lang] ?? translateHeader(lang, label);
  // status codes (loaded, customs_pending, re_export, completed ...) are shown as translated labels, never as raw codes
  const statusLabel = (code: string) => (code === DASH ? DASH : code === "re_export" ? t("RE-EXPORT") : t(code.replace(/_/g, " ").toUpperCase()));
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const [role, setRole] = useState<RegisterRole | null>(null);
  const [requestedRole, setRequestedRole] = useState<RegisterRole | null>(null);
  const [roleOptions, setRoleOptions] = useState<RegisterRole[]>([]);
  const [coverage, setCoverage] = useState<RegisterCoverage | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [context, setContext] = useState<RegisterContext | null>(null);
  const [summaryGroups, setSummaryGroups] = useState<RegisterGroup[]>([]);
  const [stockByUnit, setStockByUnit] = useState<RegisterStock[]>([]);
  const [purchaseRows, setPurchaseRows] = useState<RegisterPurchase[]>([]);
  const [destinations, setDestinations] = useState<DestinationGroup[]>([]);
  const [view, setView] = useState<"purchase" | "destination" | "in_transit">("purchase");
  const [openDest, setOpenDest] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [serialPurchase, setSerialPurchase] = useState<PurchaseRow | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    const params = new URLSearchParams({ lang });
    if (requestedRole) params.set("viewRole", requestedRole);
    fetch(`/api/erp/stock/warehouse-register?${params}`, { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok || !body?.ok) throw new Error("load failed");
        if (!cancelled) {
          const signedInRole = body.data.role;
          setRole(isRegisterRole(signedInRole) ? signedInRole : null);
          setRoleOptions(Array.isArray(body.data.registerRoleOptions) ? body.data.registerRoleOptions.filter(isRegisterRole) : []);
          setCoverage(body.data.registerCoverage ?? null);
          setContext(body.data.registerContext ?? null);
          setSummaryGroups(body.data.registerGroups ?? []);
          setStockByUnit(body.data.registerStockByUnit ?? []);
          setPurchaseRows(body.data.purchases ?? []);
          setDestinations(body.data.destinations ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRole(null);
          setRoleOptions([]);
          setCoverage(null);
          setContext(null);
          setSummaryGroups([]);
          setStockByUnit([]);
          setPurchaseRows([]);
          setDestinations([]);
          setFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lang, refreshKey, requestedRole]);

  const q = query.trim().toLowerCase();
  const matches = (values: string[]) => !q || values.some((v) => v.toLowerCase().includes(q));
  const shownPurchases = useMemo(
    () =>
      purchaseRows.filter((p) =>
        matches([
          p.purchaseNo,
          p.manualNo,
          p.branch,
          p.mainBranchCode,
          p.cityBranchCode,
          p.countryName,
          p.buyerAccount?.name ?? "",
          p.buyerAccount?.number ?? "",
          p.supplierAccount?.name ?? "",
          p.supplierAccount?.number ?? "",
          ...Object.values(p.serials),
          ...p.goodsNames,
          ...p.entries.flatMap((e) => [e.entryNo, e.lot, e.lotName, e.lotNo, e.brand, e.size, e.destination]),
          ...p.movements.flatMap((m) => [m.refNo, m.destination]),
        ])
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [purchaseRows, q]
  );
  const shownDestinations = useMemo(
    () =>
      destinations
        .filter((g) => view !== "in_transit" || g.category === "in_transit")
        .map((g) => {
          const rows = g.rows.filter((r) => matches([g.destination, r.purchaseNo, r.refNo, r.goodsName, r.lot, r.brand, r.size]));
          return { ...g, rows, gross: rows.reduce((n, r) => n + r.gross, 0), net: rows.reduce((n, r) => n + r.net, 0) };
        })
        .filter((g) => g.rows.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [destinations, q, view]
  );

  const isSuperAdmin = role === "super_admin";
  const isCountryAdmin = role === "country_admin";
  const showBranch = isSuperAdmin || isCountryAdmin;
  const totalCols = 12 + (showBranch ? 1 : 0);
  const uLabel = (u: string) => (u ? translateValue(lang, u) : DASH);
  const qtyText = (items: readonly UnitQuantity[]) => items.length
    ? [...items].sort((a, b) => a.unit.localeCompare(b.unit)).map(({ unit, quantity }) => quantity == null ? `${DASH}${unit ? ` ${uLabel(unit)}` : ""}` : `${fmt(quantity)} ${uLabel(unit)}`).join(" · ")
    : DASH;
  const stockText = (field: Exclude<keyof RegisterStock, "unit">) => qtyText(stockByUnit.map((row) => ({ unit: row.unit, quantity: row[field] })));
  const destinationText = (rows: DestinationGroup["rows"]) => qtyText(quantities(rows, (r) => r.unit, (r) => r.qty));
  const destinationKpi = (category: DestinationCategory) => destinationText(destinations.filter((group) => group.category === category).flatMap((group) => group.rows));
  const totalBills = summaryGroups.reduce((sum, group) => sum + group.bills, 0);
  const groupsHaveCompleteAvailable = summaryGroups.length > 0 && summaryGroups.every((group) => group.available.length > 0 && group.available.every((item) => item.quantity != null));
  const groupedAvailable = groupsHaveCompleteAvailable
    ? qtyText(quantities(summaryGroups.flatMap((group) => group.available), (item) => item.unit, (item) => item.quantity ?? 0))
    : role === "branch_admin" && coverage?.userAvailabilityIsManagedOnly
      ? qtyText(quantities(summaryGroups.flatMap((group) => group.available.filter((item) => item.quantity != null)), (item) => item.unit, (item) => item.quantity ?? 0))
      : stockText("available");
  const localRoleName = context?.roleName
    ? (isRegisterRole(context.roleName) ? t(ROLE_LABEL[context.roleName]) : t(context.roleName.replace(/_/g, " ").toUpperCase()))
    : (role ? t(ROLE_LABEL[role]) : null);
  const stockColumns: RegisterStock[] = stockByUnit.length
    ? [...stockByUnit].sort((a, b) => a.unit.localeCompare(b.unit))
    : [{ unit: "", onHand: null, reserved: null, loading: null, remaining: null, available: null }];
  const purchaseLabel = isSuperAdmin ? "COUNTRY" : isCountryAdmin ? "BRANCH (MAIN / CITY)" : "USER";
  const billQty = (p: PurchaseRow, field: "qty" | "loadedQty" | "remaining") => {
    if (field === "loadedQty" && p.billType === "booking") {
      const lanes = p.movements.filter((movement) => movement.kind === "loading");
      if (lanes.length) return qtyText(quantities(lanes, (movement) => movement.unit, (movement) => movement.qty));
    }
    if (p.unit) return qtyText([{ unit: p.unit, quantity: p[field] }]);
    return qtyText(quantities(p.entries, (entry) => entry.unit, (entry) => entry[field]));
  };
  // The In Transit view (PR #491) shows only the in-transit destination category; the Destination view shows them all.
  const shownCategories = DESTINATION_CATEGORIES.filter((c) => view !== "in_transit" || c === "in_transit");

  const toggleDest = (key: string) =>
    setOpenDest((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Print through the one universal engine: every row of the active tab (not only the expanded ones), A4 landscape, active language.
  const printRegister = () => {
    if (loading || failed) return;
    const kind = (k: "loading" | "transfer") => (k === "loading" ? t("LOADING") : t("TRANSFER"));
    const qty = (n: number, unit: string) => `${fmt(n)} ${unit}`.trim();
    if (view === "purchase") {
      const rows = shownPurchases.flatMap((p) => [
        {
          no: p.purchaseNo,
          type: p.billType === "booking" ? "B" : "L",
          date: p.purchaseDate || DASH,
          buyer: p.buyerAccount.name || DASH,
          supplier: p.supplierAccount.name || DASH,
          mainBranch: p.mainBranchCode,
          cityBranch: p.cityBranchCode,
          entry: "",
          lot: p.entries[0]?.lotName || p.entries[0]?.lotNo || DASH,
          loadingDate: p.loadingDate || DASH,
          goods: localizeGoods(p.goodsNames.join(", "), lang),
          brand: localizeGoods(p.entries[0]?.brand, lang) || DASH,
          size: p.entries[0]?.size || DASH,
          qty: billQty(p, "qty"),
          gross: fmt(p.gross),
          net: fmt(p.net),
          loadedQty: billQty(p, "loadedQty"),
          destination: p.entries[0]?.destination || DASH,
          remaining: `${billQty(p, "remaining")} (G:${fmt(p.remainingGross)} N:${fmt(p.remainingNet)})`,
        },
        ...p.entries.map((e) => ({
          no: "",
          type: "",
          date: "",
          buyer: "",
          supplier: "",
          mainBranch: "",
          cityBranch: "",
          entry: e.entryNo,
          lot: e.lotName || e.lotNo,
          loadingDate: e.loadingDate || DASH,
          goods: localizeGoods(e.goodsName, lang),
          brand: localizeGoods(e.brand, lang),
          size: e.size,
          qty: qty(e.qty, e.unit),
          gross: fmt(e.gross),
          net: fmt(e.net),
          loadedQty: `${fmt(e.loadedQty)} ${e.unit}`.trim(),
          destination: e.destination,
          remaining: `${fmt(e.remaining)} ${e.unit} (G:${fmt(e.remainingGross)} N:${fmt(e.remainingNet)})`,
        })),
        ...p.movements.map((m) => ({
          no: "",
          type: kind(m.kind),
          date: "",
          buyer: "",
          supplier: "",
          mainBranch: "",
          cityBranch: "",
          entry: m.refNo,
          lot: m.lot,
          loadingDate: m.date || DASH,
          goods: localizeGoods(m.goodsName, lang),
          brand: localizeGoods(m.brand, lang),
          size: m.size,
          qty: qty(m.qty, m.unit),
          gross: fmt(m.gross),
          net: fmt(m.net),
          loadedQty: "",
          destination: m.destination === DASH ? t(CATEGORY_LABEL[m.category]) : `${t(CATEGORY_LABEL[m.category])} · ${m.destination}`,
          remaining: statusLabel(m.status),
        })),
      ]);
      openUniversalPrintReport({
        moduleType: "inventory", reportType: "register", orientation: "landscape", lang,
        title: t("WAREHOUSE STOCK REGISTER"), subtitle: t("PURCHASE STOCK DETAILS"),
        kpis: [
          { label: t("TOTAL PURCHASE"), value: purchaseRows.length, color: "blue" },
          { label: t("TOTAL LOADING"), value: stockText("loading"), color: "amber" },
          { label: t("REMAINING"), value: stockText("remaining"), color: "red" },
          { label: t("WAREHOUSE STOCK (AVAILABLE)"), value: stockText("available"), color: "emerald" },
        ],
        columns: [
          { key: "no", label: t("PURCHASE NO.") }, { key: "type", label: t("TYPE") }, { key: "date", label: t("PURCHASE DATE") },
          { key: "buyer", label: t("BUYER") }, { key: "supplier", label: t("SUPPLIER") },
          ...(showBranch ? [{ key: "mainBranch", label: t("MAIN BRANCH") }, { key: "cityBranch", label: t("CITY BRANCH") }] : []),
          { key: "entry", label: t("ENTRY NO.") }, { key: "lot", label: t("LOT NAME") }, { key: "loadingDate", label: t("LOADING DATE") },
          { key: "goods", label: t("GOODS NAME") }, { key: "brand", label: t("BRAND") }, { key: "size", label: t("SIZE") },
          { key: "qty", label: t("QTY"), align: "right" }, { key: "gross", label: t("GROSS WT (KG)"), align: "right" },
          { key: "net", label: t("NET WT (KG)"), align: "right" }, { key: "loadedQty", label: t("LOADED QTY"), align: "right" },
          { key: "destination", label: t("DESTINATION") }, { key: "remaining", label: t("REMAINING BALANCE"), align: "right" },
        ],
        rows,
        totals: {
          no: t("GRAND TOTAL"),
          qty: qtyText(quantities(shownPurchases.flatMap((p) => p.entries), (e) => e.unit, (e) => e.qty)),
          gross: fmt(shownPurchases.reduce((sum, p) => sum + p.gross, 0)),
          net: fmt(shownPurchases.reduce((sum, p) => sum + p.net, 0)),
          loadedQty: qtyText(quantities(shownPurchases.flatMap((p) => p.billType === "booking"
            ? p.movements.filter((m) => m.kind === "loading").map((m) => ({ unit: m.unit, qty: m.qty }))
            : p.entries.map((e) => ({ unit: e.unit, qty: e.loadedQty }))), (e) => e.unit, (e) => e.qty)),
          remaining: qtyText(quantities(shownPurchases.flatMap((p) => p.entries), (e) => e.unit, (e) => e.remaining)),
        },
      });
      return;
    }
    const rows = shownDestinations.flatMap((g) => [
      { destination: g.destination === DASH ? t(CATEGORY_LABEL[g.category]) : `${t(CATEGORY_LABEL[g.category])} · ${g.destination}`, type: "", no: "", date: "", entry: "", movedOn: "", goods: "", brand: "", size: "", lot: "", qty: destinationText(g.rows), gross: fmt(g.rows.reduce((sum, r) => sum + r.gross, 0)), net: fmt(g.rows.reduce((sum, r) => sum + r.net, 0)), status: "" },
      ...g.rows.map((r) => ({ destination: "", type: kind(r.kind), no: r.purchaseNo, date: r.purchaseDate || DASH, entry: r.refNo, movedOn: r.date || DASH, goods: localizeGoods(r.goodsName, lang), brand: localizeGoods(r.brand, lang), size: r.size, lot: r.lot, qty: qty(r.qty, r.unit), gross: fmt(r.gross), net: fmt(r.net), status: statusLabel(r.status) })),
    ]);
    openUniversalPrintReport({
      moduleType: "inventory", reportType: "register", orientation: "landscape", lang,
      title: t("WAREHOUSE STOCK REGISTER"), subtitle: t(view === "in_transit" ? "IN TRANSIT" : "DESTINATION & RE-EXPORT STOCK"),
      kpis: shownCategories.map((c) => ({ label: t(CATEGORY_LABEL[c]), value: destinationKpi(c) })),
      columns: [
        { key: "destination", label: t("DESTINATION") }, { key: "type", label: "" }, { key: "no", label: t("PURCHASE NO.") }, { key: "date", label: t("PURCHASE DATE") },
        { key: "entry", label: t("ENTRY NO.") }, { key: "movedOn", label: t("DATE") }, { key: "goods", label: t("GOODS NAME") }, { key: "brand", label: t("BRAND") },
        { key: "size", label: t("SIZE") }, { key: "lot", label: t("LOT NAME") }, { key: "qty", label: t("QTY"), align: "right" }, { key: "gross", label: t("GROSS WT (KG)"), align: "right" },
        { key: "net", label: t("NET WT (KG)"), align: "right" }, { key: "status", label: t("STATUS") },
      ],
      rows,
    });
  };

  const emptyText = t("NO STOCK IN WAREHOUSES YET");

  return (
    <div dir={isRtl ? "rtl" : "ltr"} data-page-chrome="true" className="w-full space-y-3 p-3 md:p-4">
      {/* ══ CONSOLIDATED TOP WHITE TOOLBAR ══ */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 shadow-2xs">
        {/* Left: Back button + Title & Subtitle */}
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/stock"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs transition hover:bg-slate-100 hover:text-slate-900 active:scale-95"
          >
            <span aria-hidden="true">←</span>
            <span>{t("BACK")}</span>
          </Link>
          <div className="h-6 w-px bg-slate-200" />
          <div>
            <h1 className="text-base font-black tracking-tight text-slate-950 sm:text-lg">
              {t("WAREHOUSE STOCK REGISTER")}
            </h1>
            <p className="text-[10px] font-semibold text-slate-500">
              {t("PURCHASE • LOT • LOADING • TRANSFER • STOCK BALANCE")}
            </p>
          </div>
        </div>

        {/* Right: Search, Refresh, Print, Actions menu */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("SEARCH BILL NO., SUPPLIER, GOODS...")}
              className="h-8.5 w-48 rounded-xl border border-slate-200 bg-slate-50/80 pl-8 pr-3 text-[11px] font-semibold text-slate-800 shadow-2xs outline-none transition focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-100 sm:w-56"
            />
            <svg className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          <button
            type="button"
            onClick={() => setRefreshKey((k) => k + 1)}
            disabled={loading}
            className="inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50 hover:text-teal-800 disabled:opacity-50"
          >
            <span aria-hidden="true">↻</span>
            <span>{t("REFRESH")}</span>
          </button>
          <button
            type="button"
            onClick={printRegister}
            disabled={loading}
            className="inline-flex h-8.5 items-center gap-1.5 rounded-xl bg-teal-800 px-3.5 text-[11px] font-black text-white shadow-xs transition hover:bg-teal-700 active:scale-95 disabled:opacity-50"
          >
            <span aria-hidden="true">⎙</span>
            <span>{t("PRINT")}</span>
          </button>
          {/* Actions 3 dots */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setActionsOpen((v) => !v)}
              className="grid h-8.5 w-8.5 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:bg-slate-50 hover:text-slate-900"
              title={t("ACTIONS")}
            >
              <span className="text-sm font-black">⋮</span>
            </button>
            {actionsOpen && (
              <div className="absolute right-0 top-10 z-30 w-44 rounded-xl border border-slate-200 bg-white p-1 shadow-lg animate-in fade-in zoom-in-95 duration-150">
                <Link
                  href="/dashboard/stock/reports"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                  onClick={() => setActionsOpen(false)}
                >
                  <span>📊</span>
                  <span>{t("STOCK REPORTS")}</span>
                </Link>
                <Link
                  href="/dashboard/purchase/purchase-booking-journal-report"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                  onClick={() => setActionsOpen(false)}
                >
                  <span>📑</span>
                  <span>{t("PURCHASE JOURNAL")}</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>

      {failed && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 p-2 text-[11px] text-rose-800">
          {t("WAREHOUSE STOCK COULD NOT BE LOADED. PRESS REFRESH TO TRY AGAIN.")}
        </div>
      )}

      {/* Scope follows the authenticated session; every change is verified by the server. */}
      {!failed && role && (
        <fieldset className="flex flex-wrap items-center gap-1" aria-label={t("ROLE")} disabled={loading}>
          {REGISTER_ROLES.map((value) => {
            const selected = (loading && requestedRole ? requestedRole : role) === value;
            return (
              <button key={value} type="button" aria-pressed={selected}
                disabled={value !== role && !roleOptions.includes(value)}
                onClick={() => {
                  if (!roleOptions.includes(value) || value === role) return;
                  setRequestedRole(value);
                  setLoading(true);
                  setOpenDest(new Set());
                  setSerialPurchase(null);
                }}
                className={`min-h-11 rounded-full border px-3 text-[10px] font-black uppercase tracking-wide transition focus-visible:outline-2 focus-visible:outline-teal-700 lg:min-h-8 ${selected
                  ? "border-teal-900 bg-teal-900 text-white"
                  : "border-slate-200 bg-white text-slate-600 enabled:hover:border-teal-500 enabled:hover:text-teal-900 disabled:opacity-55"}`}>
                {t(ROLE_LABEL[value])}
              </button>
            );
          })}
        </fieldset>
      )}

      {!loading && !failed && (
        <section className="grid grid-cols-1 gap-3 md:grid-cols-3" data-testid="wsr-3-cards">
          {(() => {
            const sumOf = (field: "onHand" | "loading" | "remaining") => stockColumns.reduce((n, r) => n + (r[field] ?? 0), 0);
            const onHand = sumOf("onHand");
            const loadingQty = sumOf("loading");
            const remainingQty = sumOf("remaining");
            const base = onHand > 0 ? onHand : loadingQty + remainingQty;
            const loadPct = base > 0 ? Math.min(100, Math.max(0, Math.round((loadingQty / base) * 100))) : 0;
            const cell = (dot: string, label: string, big: string, small?: string) => (
              <div className="min-w-0 p-2.5">
                <span className="flex items-center gap-1.5 text-[10.5px] font-black uppercase text-slate-500"><span className={`h-1.5 w-1.5 flex-none rounded-full ${dot}`} />{label}</span>
                <b className="mt-0.5 block break-words font-mono text-sm font-black text-slate-900" dir="ltr"><bdi>{big}</bdi></b>
                {small && <small className="block break-words text-[10.5px] text-slate-500"><bdi>{small}</bdi></small>}
              </div>
            );
            return (
              <>
                <DemoCard tone="blue" icon={<ShoppingCart className="h-4 w-4" />} title={t("Purchase Stock Details")} sub={`${summaryGroups.length > 0 ? fmt(totalBills) : DASH} ${t("Bills")}`}>
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <span className="break-words font-mono text-xl font-black text-slate-900" dir="ltr"><bdi>{stockText("remaining")}</bdi></span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">{t("Remaining balance")}</span>
                  </div>
                  <div className="my-2 flex h-2 overflow-hidden rounded-full bg-slate-100">
                    <span className="h-full bg-orange-500" style={{ width: `${loadPct}%` }} />
                    <span className="h-full bg-emerald-600" style={{ width: `${base > 0 ? 100 - loadPct : 0}%` }} />
                  </div>
                  <div className="grid grid-cols-3 divide-x divide-slate-100 border-t border-slate-100 rtl:divide-x-reverse">
                    {cell("bg-slate-500", t("ON HAND"), stockText("onHand"), `${t("RESERVED")}: ${stockText("reserved")}`)}
                    {cell("bg-orange-500", t("TOTAL LOADING"), stockText("loading"))}
                    {cell("bg-emerald-500", t("AVAILABLE"), groupedAvailable)}
                  </div>
                </DemoCard>

                <DemoCard tone="orange" icon={<Truck className="h-4 w-4" />} title={t("Destination & Re-export Stock")} sub={t("Where the goods are going · click to filter")}>
                  <ul className="divide-y divide-slate-100" role="list">
                    {DESTINATION_CATEGORIES.map((c) => (
                      <li key={c}>
                        <button type="button" onClick={() => setView(c === "in_transit" ? "in_transit" : "destination")} className="flex w-full items-center gap-2 py-2 text-start text-xs hover:bg-slate-50">
                          <span className={`h-2 w-2 flex-none rounded-full ${c === "in_transit" ? "bg-rose-500" : "bg-blue-600"}`} />
                          <b className="min-w-0 flex-1 break-words text-slate-900">{t(CATEGORY_LABEL[c])}</b>
                          <b className="font-mono text-slate-900"><bdi>{destinationKpi(c)}</bdi></b>
                        </button>
                      </li>
                    ))}
                  </ul>
                </DemoCard>

                <DemoCard tone="violet" icon={<Warehouse className="h-4 w-4" />} title={t(purchaseLabel)} sub={t("BILLS + AVAILABLE STOCK")}>
                  <ul className="divide-y divide-slate-100" role="list">
                    {summaryGroups.length === 0 ? (
                      <li className="py-2 text-xs text-slate-500">{emptyText}</li>
                    ) : summaryGroups.map((group) => (
                      <li key={group.id} className="flex items-center gap-2 py-2 text-xs">
                        <b className="min-w-0 flex-1 break-words text-slate-900">{group.label || DASH}</b>
                        <b className="font-mono text-emerald-700"><bdi>{qtyText(group.available)}</bdi></b>
                        <span className="rounded-full bg-violet-50 px-1.5 text-[10.5px] font-bold text-violet-700" dir="ltr">{fmt(group.bills)}</span>
                      </li>
                    ))}
                  </ul>
                </DemoCard>
              </>
            );
          })()}
        </section>
      )}

      {!loading && !failed && (coverage?.limited || coverage?.missingStockUnits || coverage?.userAvailabilityIsManagedOnly) && (
        <aside className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] text-amber-950">
          {coverage.limited && <p>{t("SUMMARY IS LIMITED TO THE VERIFIED RECORDS LOADED.")}</p>}
          {coverage.missingStockUnits && <p>{t("STOCK WITHOUT A VERIFIED UNIT IS NOT INCLUDED IN THE QUANTITIES.")}</p>}
          {coverage.userAvailabilityIsManagedOnly && <p>{t("USER TOTALS INCLUDE ONLY STOCK LINKED TO A USER.")}</p>}
        </aside>
      )}


      {/* ══ UNIFIED REGISTER CARD (FLUSH TITLE TABS + COMPACT FULL-GRID TABLE) ══ */}
      <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xs">
        <nav
          className="flex flex-wrap items-center justify-between gap-2 bg-teal-800 px-2.5 py-2"
          role="tablist"
        >
          <div className="flex flex-wrap items-center gap-1">
            {(["purchase", "destination", "in_transit"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={`min-h-11 rounded-lg px-3 py-2 text-[11px] font-black uppercase tracking-wide transition ${
                  view === v ? "bg-white text-teal-900 shadow-xs" : "text-teal-50 hover:bg-teal-700"
                }`}
              >
                {v === "purchase" ? t("PURCHASE STOCK DETAILS") : v === "in_transit" ? t("IN TRANSIT") : t("DESTINATION & RE-EXPORT STOCK")}
              </button>
            ))}
          </div>
          <span className="pe-1 font-mono text-[11px] font-bold text-white">
            {loading ? DASH : view === "purchase" ? `${shownPurchases.length} ${t("BILLS")}` : `${shownDestinations.length}`}
          </span>
        </nav>

        {/* ══ PURCHASE STOCK DETAILS TABLE ══ */}
        {view === "purchase" && (
          <div className="max-h-[660px] overflow-auto">
            <table className="w-full min-w-[1140px] border-collapse text-[11.5px]">
              <thead className="sticky top-0 z-10 bg-slate-100 text-[10px] font-black uppercase tracking-tight text-slate-700">
                <tr className="divide-x divide-slate-200 border-b-2 border-slate-300">
                  <th className="w-8 px-1.5 py-2 text-center">#</th>
                  <th className="w-[126px] px-2 py-2 text-start leading-tight">
                    <span className="block">{t("PURCHASE NO.")}</span>
                    <span className="block text-[9.5px] font-bold text-slate-500">{t("PURCHASE DATE")}</span>
                  </th>
                  <th className="w-[190px] px-2 py-2 text-start">{t("BUYER / SUPPLIER")}</th>
                  {showBranch && (
                    <th className="w-[104px] px-1.5 py-2 text-start">
                      {isSuperAdmin ? t("MAIN / CITY BRANCH") : t("CITY BRANCH")}
                    </th>
                  )}
                  <th className="w-14 px-1.5 py-2 text-center leading-tight">
                    <span className="block">NC</span>
                    <span className="block text-[9.5px] font-bold text-slate-500">{t("ENTRY NO.")}</span>
                  </th>
                  <th className="w-[112px] px-2 py-2 text-start">{t("LOT (NAME & NO.)")}</th>
                  <th className="w-[138px] px-2 py-2 text-start">{t("GOODS (BRAND · SIZE)")}</th>
                  <th className="w-[76px] px-1.5 py-2 text-end">{t("QTY")}</th>
                  <th className="w-[116px] px-2 py-2 text-end">{t("GROSS / NET (KG)")}</th>
                  <th className="w-[126px] px-2 py-2 text-end">{t("LOADING (DATE · QTY · WT)")}</th>
                  <th className="w-[104px] px-2 py-2 text-start">{t("DESTINATION")}</th>
                  <th className="w-[130px] px-2 py-2 text-end">{t("REMAINING BALANCE (QTY · WT)")}</th>
                  <th className="sticky end-0 w-12 bg-slate-100 px-1.5 py-2 text-center">{t("VIEW")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading && (
                  <tr>
                    <td colSpan={totalCols} className="px-2 py-4 text-center text-slate-500">{t("LOADING")}</td>
                  </tr>
                )}
                {!loading && !failed && shownPurchases.length === 0 && (
                  <tr>
                    <td colSpan={totalCols} className="px-2 py-4 text-center text-slate-500">{t("NO PURCHASE RECORDS FOUND")}</td>
                  </tr>
                )}
                {!loading && shownPurchases.map((p, idx) => {
                  const showEntries = p.entries.length > 1;
                  const topLotName = p.entries[0]?.lotName || p.entries[0]?.lot || DASH;
                  const topLotNo = p.entries[0]?.lotNo || DASH;
                  return (
                    <Fragment key={p.key}>
                      <tr className="divide-x divide-slate-200 border-t-2 border-slate-300 bg-white font-semibold transition hover:bg-teal-50/50">
                        {/* 1. # with Serial hover popup */}
                        <td className="whitespace-nowrap px-1.5 py-2 text-center text-slate-500">
                          <SerialTooltip purchase={p} rowIdx={idx + 1} t={t} />
                        </td>

                        {/* 2. Purchase No. / Date (compact) */}
                        <td className="whitespace-nowrap px-2 py-2 text-black">
                          <button type="button" onClick={() => setSerialPurchase(p)} className="group text-start leading-tight" title={t("DETAILS")}>
                            <span className="flex items-center gap-1">
                              <span className={`grid h-4 min-w-4 place-items-center rounded px-1 text-[10px] font-black ${p.billType === "booking" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-800"}`}>
                                {p.billType === "booking" ? "B" : "L"}
                              </span>
                              <span className="font-mono text-[10px] font-black text-teal-900 underline decoration-dotted underline-offset-2 group-hover:text-teal-600" dir="ltr">
                                {p.purchaseNo}
                              </span>
                            </span>
                            <span className="mt-0.5 block ps-5 font-mono text-[10px] font-medium text-slate-500" dir="ltr">
                              {p.purchaseDate || DASH}
                            </span>
                          </button>
                        </td>

                        {/* 3. Account (Buyer / Supplier) */}
                        <td className="max-w-[200px] px-2 py-2 text-[10.5px] leading-snug">
                          <div className="flex flex-col gap-0.5" title={`B: ${p.buyerAccount.name} (${p.buyerAccount.number})\nS: ${p.supplierAccount.name} (${p.supplierAccount.number})`}>
                            <div className="truncate">
                              <span className="font-bold text-slate-400">B: </span>
                              <SavedText value={p.buyerAccount.name} lang={lang} kind="name" fallback={DASH} className="font-semibold text-slate-900" />
                              {p.buyerAccount.number && <span className="font-mono text-[9.5px] text-slate-500" dir="ltr"> ({p.buyerAccount.number})</span>}
                            </div>
                            <div className="truncate">
                              <span className="font-bold text-slate-400">S: </span>
                              <SavedText value={p.supplierAccount.name} lang={lang} kind="name" fallback={DASH} className="font-semibold text-slate-800" />
                              {p.supplierAccount.number && <span className="font-mono text-[9.5px] text-slate-500" dir="ltr"> ({p.supplierAccount.number})</span>}
                            </div>
                          </div>
                        </td>

                        {/* 4. Branch (Role-based) */}
                        {showBranch && (
                          <td className="whitespace-nowrap px-1.5 py-2 font-mono text-[10.5px] leading-tight" dir="ltr">
                            {isSuperAdmin ? (
                              <div className="flex flex-col">
                                <span className="font-black text-slate-900">{p.mainBranchCode || DASH}</span>
                                <span className="text-[9.5px] text-slate-500">{p.cityBranchCode || DASH}</span>
                              </div>
                            ) : (
                              <span className="font-black text-slate-900">{p.cityBranchCode || DASH}</span>
                            )}
                          </td>
                        )}

                        {/* 5. NC / Entry No. */}
                        <td className="px-1.5 py-2 text-center font-mono text-[10.5px] text-slate-700">
                          <span className="inline-block rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-bold">
                            {p.entries.length}
                          </span>
                        </td>

                        {/* 6. Lot (Name & No.) */}
                        <td className="max-w-[125px] px-2 py-2 text-[10.5px] leading-tight">
                          <div className="flex flex-col">
                            <span className="truncate font-mono font-bold text-slate-900" dir="ltr">{topLotName}</span>
                            {topLotNo !== DASH && topLotNo !== topLotName && (
                              <span className="truncate font-mono text-[9.5px] text-slate-500" dir="ltr">{topLotNo}</span>
                            )}
                          </div>
                        </td>

                        {/* 7. Goods (Brand · Size) */}
                        <td className="max-w-[155px] px-2 py-2 text-[10.5px] leading-tight">
                          <div className="flex flex-col">
                            <span className="truncate font-black text-slate-900">{localizeGoods(p.goodsNames.join(", "), lang) || DASH}</span>
                            <span className="truncate text-[9.5px] text-slate-500">
                              {[localizeGoods(p.entries[0]?.brand, lang), p.entries[0]?.size].filter((v) => v && v !== DASH).join(" · ") || DASH}
                            </span>
                          </div>
                        </td>

                        {/* 8. Qty (Qty / Unit) */}
                        <td className="whitespace-nowrap px-1.5 py-2 text-end font-mono tabular-nums leading-tight">
                          <span className="block text-[11.5px] font-black text-slate-950" dir="ltr">{billQty(p, "qty")}</span>
                        </td>

                        {/* 9. Gross / Net (KG) */}
                        <td className="whitespace-nowrap px-2 py-2 text-end font-mono text-[10.5px] tabular-nums leading-tight" dir="ltr">
                          <div className="flex items-center justify-end gap-1 font-bold text-slate-900">
                            <span className="text-[9.5px] font-black text-slate-400">G:</span>
                            <span>{fmt(p.gross)}</span>
                          </div>
                          <div className="flex items-center justify-end gap-1 text-[10px] text-slate-600">
                            <span className="text-[9.5px] font-bold text-slate-400">N:</span>
                            <span>{fmt(p.net)}</span>
                          </div>
                        </td>

                        {/* 10. Loading (Date · Qty · Wt) */}
                        <td className="whitespace-nowrap px-2 py-2 text-end font-mono text-[10.5px] tabular-nums leading-tight" dir="ltr">
                          <div className="flex flex-col items-end">
                            <span className="font-bold text-slate-900">{p.loadingDate || DASH} · {billQty(p, "loadedQty")}</span>
                            <span className="text-[9.5px] text-slate-500">G: {fmt(p.loadedGross)} | N: {fmt(p.loadedNet)}</span>
                          </div>
                        </td>

                        {/* 11. Destination */}
                        <td className="max-w-[112px] truncate px-2 py-2 text-[10.5px] text-slate-800">
                          {p.entries[0]?.destination || DASH}
                        </td>

                        {/* 12. Remaining Balance (Qty · Wt) */}
                        <td className="whitespace-nowrap px-2 py-2 text-end font-mono text-[10.5px] tabular-nums leading-tight">
                          <span className={`inline-block rounded px-1.5 py-0.5 text-[10.5px] font-black ${p.remaining > 0 ? "bg-rose-100 text-rose-800" : "bg-emerald-100 text-emerald-800"}`} dir="ltr">
                            {billQty(p, "remaining")}
                          </span>
                          <span className="mt-0.5 block text-[9.5px] text-slate-500" dir="ltr">
                            G: {fmt(p.remainingGross)} | N: {fmt(p.remainingNet)}
                          </span>
                        </td>

                        {/* 13. View */}
                        <td className="sticky end-0 whitespace-nowrap bg-white px-1.5 py-0.5 text-center">
                          <RowMenu t={t} rtl={isRtl} reference={p.purchaseNo} actions={billActions(p)} />
                        </td>
                      </tr>

                      {/* SUB-ENTRIES ROWS */}
                      {showEntries &&
                        p.entries.map((e, k) => {
                          const subLotName = e.lotName || e.lot || DASH;
                          const subLotNo = e.lotNo || DASH;
                          return (
                            <tr key={e.id} className="divide-x divide-slate-200 bg-slate-50/70 text-[10.5px]">
                              <td className="px-1.5 py-1 text-center font-mono text-slate-500">{`${idx + 1}.${k + 1}`}</td>
                              <td className="whitespace-nowrap px-2 py-1 text-slate-500 leading-tight" dir="ltr">
                                <span className="font-mono text-slate-700">{p.purchaseNo}</span>
                                <span className="block font-mono text-[9.5px] text-slate-400">{p.purchaseDate || DASH}</span>
                              </td>
                              <td className="max-w-[200px] px-2 py-1 text-[10px] text-slate-500 leading-tight">
                                <div className="truncate"><SavedText value={p.buyerAccount.name} lang={lang} kind="name" fallback={DASH} /></div>
                                <div className="truncate"><SavedText value={p.supplierAccount.name} lang={lang} kind="name" fallback={DASH} /></div>
                              </td>
                              {showBranch && (
                                <td className="whitespace-nowrap px-1.5 py-1 font-mono text-[10px] text-slate-500" dir="ltr">
                                  {isSuperAdmin ? (
                                    <div>{p.mainBranchCode} / {p.cityBranchCode}</div>
                                  ) : (
                                    <div>{p.cityBranchCode}</div>
                                  )}
                                </td>
                              )}
                              <td className="whitespace-nowrap px-1.5 py-1 text-center font-mono font-bold text-slate-700">{e.entryNo}</td>
                              <td className="px-2 py-1 text-[10.5px] leading-tight">
                                <div className="font-mono font-bold text-slate-800" dir="ltr">{subLotName}</div>
                                {subLotNo !== DASH && subLotNo !== subLotName && (
                                  <div className="font-mono text-[9.5px] text-slate-400" dir="ltr">{subLotNo}</div>
                                )}
                              </td>
                              <td className="px-2 py-1 text-slate-900 leading-tight">
                                <div className="font-semibold">{localizeGoods(e.goodsName, lang)}</div>
                                <div className="text-[9.5px] text-slate-500">{[localizeGoods(e.brand, lang), e.size].filter((v) => v && v !== DASH).join(" · ") || DASH}</div>
                              </td>
                              <td className="whitespace-nowrap px-1.5 py-1 text-end font-mono tabular-nums text-black leading-tight">
                                <span className="font-bold" dir="ltr">{fmt(e.qty)}</span>
                                <span className="block text-[9.5px] uppercase text-slate-500">{uLabel(e.unit)}</span>
                              </td>
                              <td className="whitespace-nowrap px-2 py-1 text-end font-mono text-[10px] tabular-nums leading-tight" dir="ltr">
                                <div>G: {fmt(e.gross)}</div>
                                <div className="text-slate-500">N: {fmt(e.net)}</div>
                              </td>
                              <td className="whitespace-nowrap px-2 py-1 text-end font-mono text-[10px] tabular-nums leading-tight" dir="ltr">
                                <div>{e.loadingDate || DASH} · {fmt(e.loadedQty)}</div>
                                <div className="text-slate-500">G: {fmt(e.loadedGross)} | N: {fmt(e.loadedNet)}</div>
                              </td>
                              <td className="max-w-[112px] truncate px-2 py-1 text-slate-700">{e.destination}</td>
                              <td className="whitespace-nowrap px-2 py-1 text-end font-mono tabular-nums leading-tight">
                                <span className={`inline-block rounded px-1 py-0.5 text-[10px] font-bold ${e.remaining > 0 ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`} dir="ltr">
                                  {fmt(e.remaining)} {uLabel(e.unit)}
                                </span>
                                <span className="block text-[9.5px] text-slate-400" dir="ltr">G: {fmt(e.remainingGross)} | N: {fmt(e.remainingNet)}</span>
                              </td>
                              <td className="sticky end-0 whitespace-nowrap bg-slate-50 px-1.5 py-0.5 text-center">
                                <RowMenu t={t} rtl={isRtl} reference={`${p.purchaseNo} · ${e.entryNo}`} actions={entryActions(`${billHref(p)}#bill-details`)} />
                              </td>
                            </tr>
                          );
                        })}

                      {/* MOVEMENTS ROWS */}
                      {p.movements.length > 0 && (
                        <tr className="bg-teal-50/70">
                          <td colSpan={totalCols} className="px-2.5 py-1 text-[10.5px] font-black uppercase tracking-wider text-teal-900">
                            {t("LOADING & STOCK TRANSFER ENTRIES")}
                          </td>
                        </tr>
                      )}
                      {p.movements.map((m) => {
                        const href = movementHref(m);
                        return <tr key={m.id} className="divide-x divide-slate-200 bg-teal-50/25 text-[10.5px]">
                          <td className="px-1.5 py-1 text-center">
                            <span className={`rounded px-1 py-0.5 text-[9.5px] font-black uppercase whitespace-nowrap ${m.kind === "loading" ? "bg-amber-100 text-amber-800" : "bg-violet-100 text-violet-800"}`}>
                              {m.kind === "loading" ? t("LOADING") : t("TRANSFER")}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-2 py-1 text-slate-500 leading-tight" dir="ltr">
                            <span className="font-mono text-slate-700">{p.purchaseNo}</span>
                            <span className="block font-mono text-[9.5px] text-slate-400">{p.purchaseDate || DASH}</span>
                          </td>
                          <td className="max-w-[200px] truncate px-2 py-1 text-[10px] text-slate-500">
                            <SavedText value={p.buyerAccount.name} lang={lang} kind="name" fallback={DASH} />
                          </td>
                          {showBranch && (
                            <td className="whitespace-nowrap px-1.5 py-1 font-mono text-[10px] text-slate-500" dir="ltr">
                              {p.mainBranchCode} / {p.cityBranchCode}
                            </td>
                          )}
                          <td className="whitespace-nowrap px-1.5 py-1 text-center font-mono font-semibold text-black">{m.refNo}</td>
                          <td className="px-2 py-1 font-mono text-[10px] text-slate-700" dir="ltr">{m.lot || DASH}</td>
                          <td className="px-2 py-1 font-medium text-slate-900">{localizeGoods(m.goodsName, lang)}</td>
                          <td className="whitespace-nowrap px-1.5 py-1 text-end font-mono tabular-nums text-black" dir="ltr">{fmt(m.qty)} {uLabel(m.unit)}</td>
                          <td className="px-2 py-1 text-end font-mono text-[10px] tabular-nums" dir="ltr">G: {fmt(m.gross)} | N: {fmt(m.net)}</td>
                          <td className="px-2 py-1 text-end font-mono text-[10px]" dir="ltr">{m.date || DASH}</td>
                          <td className="px-2 py-1 text-slate-800">
                            <span className="font-semibold">{t(CATEGORY_LABEL[m.category])}</span>
                            {m.destination !== DASH && <span className="text-slate-600"> · {m.destination}</span>}
                          </td>
                          <td className="px-2 py-1 text-end text-[10.5px] font-bold uppercase text-slate-600">{statusLabel(m.status)}</td>
                          <td className="sticky end-0 whitespace-nowrap bg-teal-50 px-1.5 py-0.5 text-center">
                            {href ? <RowMenu t={t} rtl={isRtl} reference={m.refNo} actions={entryActions(href)} /> : DASH}
                          </td>
                        </tr>;
                      })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ══ DESTINATION & RE-EXPORT VIEW ══ */}
        {view !== "purchase" && (
          <div className="max-h-[660px] overflow-auto">
            <table className="w-full min-w-[1220px] border-collapse text-[11.5px]">
              <thead className="sticky top-0 z-10 bg-slate-100 text-[10px] font-black uppercase text-slate-700">
                <tr className="divide-x divide-slate-200 border-b-2 border-slate-300">
                  <th className="px-2 py-2 text-start">#</th>
                  <th className="px-2 py-2 text-start">{t("DESTINATION")}</th>
                  <th className="px-2 py-2 text-start">{t("PURCHASE NO.")}</th>
                  <th className="px-2 py-2 text-start">{t("PURCHASE DATE")}</th>
                  <th className="px-2 py-2 text-start">{t("ENTRY NO.")}</th>
                  <th className="px-2 py-2 text-start">{t("DATE")}</th>
                  <th className="px-2 py-2 text-start">{t("GOODS NAME")}</th>
                  <th className="px-2 py-2 text-start">{t("BRAND")}</th>
                  <th className="px-2 py-2 text-start">{t("SIZE")}</th>
                  <th className="px-2 py-2 text-start">{t("LOT NAME")}</th>
                  <th className="px-2 py-2 text-end">{t("QTY")}</th>
                  <th className="px-2 py-2 text-end">{t("GROSS WT (KG)")}</th>
                  <th className="px-2 py-2 text-end">{t("NET WT (KG)")}</th>
                  <th className="px-2 py-2 text-start">{t("STATUS")}</th>
                  <th className="sticky end-0 w-12 bg-slate-100 px-1.5 py-2 text-center">{t("VIEW")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading && (
                  <tr>
                    <td colSpan={15} className="px-2 py-4 text-center text-slate-500">{t("LOADING")}</td>
                  </tr>
                )}
                {!loading && !failed && shownDestinations.length === 0 && (
                  <tr>
                    <td colSpan={15} className="px-2 py-4 text-center text-slate-500">{t("NO LOADING OR TRANSFER ENTRIES FOUND")}</td>
                  </tr>
                )}
                {!loading && shownDestinations.map((g, idx) => {
                  const key = `${g.category}|${g.destination}`;
                  const open = openDest.has(key);
                  return (
                    <Fragment key={key}>
                      <tr className="divide-x divide-slate-200 bg-slate-50 font-semibold">
                        <td className="whitespace-nowrap px-2 py-1">
                          <button
                            type="button"
                            onClick={() => toggleDest(key)}
                            aria-expanded={open}
                            aria-label={g.destination}
                            className="me-1 inline-flex h-5 w-5 items-center justify-center rounded border border-slate-300 bg-white text-[11px] font-black text-black"
                          >
                            {open ? "−" : "+"}
                          </button>
                          {idx + 1}
                        </td>
                        <td className="px-2 py-1 font-black text-black" colSpan={9}>
                          {t(CATEGORY_LABEL[g.category])}
                          {g.destination !== DASH && <span className="font-semibold text-slate-700"> · {g.destination}</span>}
                          <span className="ms-2 text-[10px] font-normal text-slate-500">({g.rows.length})</span>
                        </td>
                        <td className="px-2 py-1 text-end font-mono tabular-nums text-black"><bdi>{destinationText(g.rows)}</bdi></td>
                        <td className="px-2 py-1 text-end font-mono tabular-nums text-black">{fmt(g.rows.reduce((sum, r) => sum + r.gross, 0))}</td>
                        <td className="px-2 py-1 text-end font-mono tabular-nums text-black">{fmt(g.rows.reduce((sum, r) => sum + r.net, 0))}</td>
                        <td className="px-2 py-1" />
                        <td className="sticky end-0 bg-slate-50" />
                      </tr>
                      {open &&
                        g.rows.map((r, k) => {
                          const href = movementHref(r);
                          return <tr key={r.id} className="divide-x divide-slate-200">
                            <td className="px-2 py-1 text-slate-500">{`${idx + 1}.${k + 1}`}</td>
                            <td className="px-2 py-1">
                              <span className={`rounded px-1 text-[10px] font-black uppercase whitespace-nowrap ${r.kind === "loading" ? "bg-amber-100 text-amber-800" : "bg-violet-100 text-violet-800"}`}>
                                {r.kind === "loading" ? t("LOADING") : t("TRANSFER")}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-2 py-1 font-semibold text-black">{r.purchaseNo}</td>
                            <td className="whitespace-nowrap px-2 py-1 font-mono text-black">{r.purchaseDate || DASH}</td>
                            <td className="whitespace-nowrap px-2 py-1 font-mono text-black">{r.refNo}</td>
                            <td className="whitespace-nowrap px-2 py-1 font-mono text-black">{r.date || DASH}</td>
                            <td className="px-2 py-1 text-black">{localizeGoods(r.goodsName, lang)}</td>
                            <td className="px-2 py-1 text-black">{localizeGoods(r.brand, lang)}</td>
                            <td className="px-2 py-1 text-black">{r.size}</td>
                            <td className="px-2 py-1 text-black">{r.lot}</td>
                            <td className="whitespace-nowrap px-2 py-1 text-end font-mono tabular-nums text-black">{fmt(r.qty)} {uLabel(r.unit)}</td>
                            <td className="px-2 py-1 text-end font-mono tabular-nums text-black">{fmt(r.gross)}</td>
                            <td className="px-2 py-1 text-end font-mono tabular-nums text-black">{fmt(r.net)}</td>
                            <td className="px-2 py-1 text-[10px] uppercase text-slate-600">{statusLabel(r.status)}</td>
                            <td className="sticky end-0 whitespace-nowrap bg-white px-1.5 py-0.5 text-center">
                              {href ? <RowMenu t={t} rtl={isRtl} reference={r.refNo} actions={entryActions(href)} /> : DASH}
                            </td>
                          </tr>;
                        })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-[10px] text-slate-500">{t("STOCK ENTERS THIS REGISTER ONLY THROUGH A CONFIRMED WAREHOUSE TRANSFER.")}</p>
      {serialPurchase && <SerialDetails purchase={serialPurchase} onClose={() => setSerialPurchase(null)} t={t} />}
    </div>
  );
}
