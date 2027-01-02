"use client";

import { FixedRows } from "@/components/design/fixed-rows";
import { DemoListBar, DemoTopBar, demoGhostBtn } from "@/components/design/demo-kit";
import { localizeGoods } from "@/lib/i18n/transliteration";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { stepBack } from "@/lib/hooks/use-history-layer";
import {
  Calendar,
  FileText,
  FolderOpen,
  Loader2,
  MoreVertical,
  Printer,
  RefreshCw,
  Warehouse,
  Coins,
  Globe2,
} from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { formatWarehouseLotTotals, type WarehouseLotUnitTotal } from "@/lib/stock/warehouse-register-display";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { DemoCard } from "@/components/ui/demo-card";
import { openWarehouseRegisterPrint } from "@/lib/reports/warehouse-print-open";
import { DateRangePresetPicker, defaultAugToToday } from "@/components/stock/date-range-preset-picker";
import {
  WarehouseDetailWindowModal,
  WarehouseMonthlyChargesModal,
} from "@/features/stock/components/warehouse-register-modals";

const fmtNum = (n: number, digits = 2) =>
  (Number.isFinite(n) ? n : 0).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

const csvField = (value: string | number | null | undefined) => {
  const raw = String(value ?? "");
  const safe = typeof value === "string" && /^[\s]*[=+@-]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
};

type WarehouseRow = {
  warehouse_id: string;
  account_id?: string | null;
  account_name?: string;
  account_no: string;
  warehouse_name: string;
  warehouse_type: string;
  country_name: string;
  country_flag: string;
  main_branch_name: string;
  city_branch_name: string;
  goods_names?: string;
  lot_nos?: string;
  currency?: string;
  lot_totals_by_unit: WarehouseLotUnitTotal[];
  gross_weight_kg: number | null;
  net_weight_kg: number | null;
  last_movement_date: string | null;
  first_movement_date?: string | null;
  charges_this_month?: number | null;
  due_all_months?: number | null;
  total_charges_all_months?: number | null;
  total_paid_all_months?: number | null;
  remaining_payment?: number | null;
  pending_inbound_count?: number;
  status: string;
};

type ApiResponse = {
  role?: string;
  rows: WarehouseRow[];
  summary: {
    totalWarehouses: number;
    lotTotalsByUnit: WarehouseLotUnitTotal[];
    totalChargesDue?: number | null;
    totalCharges?: number | null;
    totalPaid?: number | null;
    remainingPayment?: number | null;
    chargesDueCurrency?: string | null;
    pendingInboundCount?: number;
  };
  pagination: { page: number; limit: number; totalRecords: number; totalPages: number };
  filterOptions: { countries: { id: string; name: string; flag_emoji: string }[] };
};

export default function WarehouseAccountRegisterPage() {
  const s = useErpScreen("war");
  const router = useRouter();

  const defRange = useMemo(() => defaultAugToToday(), []);
  const [dateFrom, setDateFrom] = useState(defRange.from);
  const [dateTo, setDateTo] = useState(defRange.to);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(50);

  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);

  const [activeWarehouseModal, setActiveWarehouseModal] = useState<{
    warehouseId: string;
    lotKey?: string;
  } | null>(null);

  const [chargesModal, setChargesModal] = useState<{
    warehouseId: string;
    initialAction?: "generate_current" | "print_current" | null;
  } | null>(null);

  // Support deep link ?warehouseId=...&lotKey=... when jumping from P/S Journal Lot Stock Report
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const wId = sp.get("warehouseId");
    const lKey = sp.get("lotKey") || "";
    if (wId) {
      setActiveWarehouseModal({ warehouseId: wId, lotKey: lKey });
    }
  }, []);

  const load = useCallback(async () => {
    const requestId = ++requestSeq.current;
    setLoading(true);
    setError(null);
    setData(null);
    try {
      const params = new URLSearchParams();
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      if (search) params.set("search", search);
      params.set("page", String(page));
      params.set("limit", String(pageSize));
      const res = await apiGet<ApiResponse>(`/api/erp/stock/warehouse-account-register?${params}`);
      if (requestId === requestSeq.current) setData(res);
    } catch (e: unknown) {
      if (requestId === requestSeq.current) setError(e instanceof Error ? e.message : s.t("err_load", "Failed to load"));
    } finally {
      if (requestId === requestSeq.current) setLoading(false);
    }
  }, [dateFrom, dateTo, search, page, pageSize]);

  useEffect(() => {
    void load();
    return () => { requestSeq.current++; };
  }, [load]);

  const rows = data?.rows ?? [];
  const roleLevel: "super" | "country" | "branch" = data?.role === "super_admin" ? "super" : data?.role === "country_admin" ? "country" : "branch";
  const roleChip = roleLevel === "super" ? s.t("role_super", "Super Admin · all countries") : roleLevel === "country" ? s.t("role_country", "Country Admin") : s.t("role_branch", "Branch");
  // Owner 27-Dec-2026: the register shows the warehouses that hold or held goods; empty ones only on request.
  const [showEmpty, setShowEmpty] = useState(false);
  const hasGoods = (r: WarehouseRow) => (r.lot_totals_by_unit ?? []).some((u) => Number(u.received) > 0 || Number(u.remaining) > 0 || Number(u.dispatched) > 0 || Number(u.transit) > 0) || Boolean(r.last_movement_date);
  const tableRows = showEmpty ? rows : rows.filter(hasGoods);
  const summary = data?.summary;
  const pagination = data?.pagination;

  const uniqueWarehouseNames = useMemo(
    () => [...new Set(rows.map((r) => r.warehouse_name).filter(Boolean))],
    [rows],
  );
  const uniqueGoodsNames = useMemo(
    () =>
      [
        ...new Set(
          rows
            .flatMap((r) => String(r.goods_names || "").split("·").map((x) => x.trim()))
            .filter(Boolean),
        ),
      ],
    [rows],
  );
  const uniqueBranches = useMemo(
    () =>
      [...new Set(rows.map((r) => r.city_branch_name || r.main_branch_name).filter(Boolean))],
    [rows],
  );
  const uniqueCountries = useMemo(
    () => [...new Set(rows.map((r) => r.country_name).filter(Boolean))],
    [rows],
  );
  const activeAccountsCount = useMemo(
    () => rows.filter((r) => String(r.status || "Active").toLowerCase() === "active").length,
    [rows],
  );


  const handlePrintRegister = () => {
    openWarehouseRegisterPrint({
      moduleType: "inventory",
      reportType: "register",
      orientation: "landscape",
      lang: s.lang,
      title: s.t("title", "Warehouse Register"),
      subtitle: `${s.tGlobal("gtj.lc_lots", "Goods, lots and quantities")} · ${s.tGlobal("dtl.period", "Period")}: ${dateFrom} → ${dateTo}`,
      kpis: [
        { label: s.t("kpi_warehouses", "Warehouses"), value: summary?.totalWarehouses ?? rows.length, color: "blue" },
        { label: s.t("kpi_stock_in", "Total received (in)"), value: formatWarehouseLotTotals(summary?.lotTotalsByUnit ?? [], "received"), color: "emerald" },
        { label: s.t("kpi_stock_out", "Total gone out"), value: formatWarehouseLotTotals(summary?.lotTotalsByUnit ?? [], "dispatched"), color: "red" },
        { label: s.tGlobal("inv.total_on_hand", "Total on hand"), value: formatWarehouseLotTotals(summary?.lotTotalsByUnit ?? [], "remaining"), color: "emerald" },
      ],
      columns: [
        { key: "warehouse", label: s.t("col_warehouse_name", "WAREHOUSE NAME") },
        { key: "account", label: s.t("col_account_no", "ACCOUNT NO.") },
        { key: "branch", label: s.t("col_branch", "BRANCH") },
        { key: "country", label: s.t("col_country", "COUNTRY") },
        { key: "inQty", label: s.t("wh_in", "IN"), align: "right" },
        { key: "outQty", label: s.t("wh_out", "OUT"), align: "right" },
        { key: "bal", label: s.tGlobal("inv.total_on_hand", "Total on hand"), align: "right" },
        { key: "gross", label: s.t("col_gross_kg", "Gross (Kg)"), align: "right" },
        { key: "net", label: s.t("col_net_kg", "Net (Kg)"), align: "right" },
        { key: "lastMov", label: s.t("col_last_movement", "LAST MOVEMENT") },
        { key: "chargesMonth", label: s.t("col_charges_month", "CHARGES · THIS MONTH"), align: "right" },
        { key: "dueAll", label: s.t("col_due_all", "DUE · ALL MONTHS"), align: "right" },
      ],
      rows: rows.map((r) => ({
        warehouse: r.warehouse_name,
        account: r.account_no || "—",
        branch: r.city_branch_name || r.main_branch_name || "—",
        country: r.country_name || "—",
        inQty: formatWarehouseLotTotals(r.lot_totals_by_unit ?? [], "received"),
        outQty: formatWarehouseLotTotals(r.lot_totals_by_unit ?? [], "dispatched"),
        bal: formatWarehouseLotTotals(r.lot_totals_by_unit ?? [], "remaining"),
        gross: r.gross_weight_kg == null ? "—" : fmtNum(r.gross_weight_kg),
        net: r.net_weight_kg == null ? "—" : fmtNum(r.net_weight_kg),
        lastMov: r.last_movement_date ? String(r.last_movement_date).slice(0, 10) : "—",
        chargesMonth: r.charges_this_month == null ? "—" : [fmtNum(r.charges_this_month), r.currency].filter(Boolean).join(" "),
        dueAll: r.due_all_months == null ? "—" : [fmtNum(r.due_all_months), r.currency].filter(Boolean).join(" "),
      })),
    });
  };

  const handleExportCsv = () => {
    const headers = [
      "Warehouse Name",
      "Account No.",
      "Branch",
      "Country",
      "Goods Name",
      "Lot No.",
      "In",
      "Out",
      "Balance",
      "Available",
      "In Transit",
      "Gross (Kg)",
      "Net (Kg)",
      "Last Movement",
      "Charges This Month",
      "Due All Months",
    ];
    const lines = [
      headers.join(","),
      ...rows.map((r) =>
        [
          r.warehouse_name, r.account_no,
          r.city_branch_name || r.main_branch_name, r.country_name, r.goods_names, r.lot_nos,
          ...(["received", "dispatched", "remaining", "available", "transit"] as const)
            .map((key) => formatWarehouseLotTotals(r.lot_totals_by_unit ?? [], key)),
          r.gross_weight_kg, r.net_weight_kg, r.last_movement_date, r.charges_this_month, r.due_all_months,
        ].map(csvField).join(","),
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `warehouse-register-${dateFrom}-to-${dateTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      dir={s.dir}
      data-testid="warehouse-register-page"
      className="mx-auto flex max-w-[1920px] flex-col gap-2.5 overflow-x-hidden p-2 sm:p-3"
    >
      {/* Top Bar: Back + Crumb + Title + Search + Date Range + 3-dot Menu */}
      <DemoTopBar
        title={s.t("title", "Warehouse Register")}
        icon={<Warehouse />}
        // one thin bar, one Back (the bar's own — the ERP band Back is not added again); Back steps back through history
        onBack={() => stepBack(() => router.push("/dashboard/stock"))}
        backLabel={s.t("btn_back", "Back")}
        level={roleLevel}
        className="py-1.5"
        chips={[<span key="role" data-testid="war-role">● {roleChip}</span>]}
        search={searchInput}
        onSearch={(v) => {
          setSearchInput(v);
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder={s.t("search_ph_full", "Search warehouse, goods, lot...")}
      >



          <DateRangePresetPicker
            dateFrom={dateFrom}
            dateTo={dateTo}
            onChange={(from, to) => {
              setDateFrom(from);
              setDateTo(to);
              setPage(1);
            }}
            tr={(k, fb) => s.t(k, fb)}
          />

          <div className="relative">
            <button
              type="button"
              data-testid="war-header-3dot"
              aria-label={s.t("col_actions", "Actions")}
              onClick={() => setHeaderMenuOpen((v) => !v)}
              className={demoGhostBtn}
            >
              <MoreVertical className="h-4 w-4" aria-hidden />
            </button>

            {headerMenuOpen && (
              <div className="absolute end-0 top-full z-40 mt-1.5 w-52 rounded-xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    handlePrintRegister();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Printer className="h-3.5 w-3.5 text-slate-600" aria-hidden />
                  <span>{s.t("wh_print_register", "Print register")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    handleExportCsv();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <FileText className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                  <span>{s.t("btn_export_excel", "Export to Excel")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    void load();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden />
                  <span>{s.t("refresh", "Refresh")}</span>
                </button>
              </div>
            )}
          </div>
              </DemoTopBar>

      {/* 3 flat cards (owner-approved design): warehouse accounts · warehouse charges · countries — same figures as before */}
      {(() => {
        const cur = summary?.chargesDueCurrency ?? "";
        const money = (n: number | null | undefined) => (n == null ? "—" : fmtNum(n));
        const tc = summary?.totalCharges ?? 0;
        const paidPct = tc > 0 ? Math.min(100, Math.max(0, Math.round(((summary?.totalPaid ?? 0) / tc) * 100))) : 0;
        const byCountry = new Map<string, { flag: string; n: number }>();
        rows.forEach((r) => {
          const k = r.country_name || "—";
          const e = byCountry.get(k) ?? { flag: r.country_flag || "", n: 0 };
          e.n += 1;
          byCountry.set(k, e);
        });
        const cell = (dot: string, label: string, big: string, small?: string) => (
          <div className="min-w-0 px-2 py-1.5">
            <span className="flex items-center gap-1.5 text-[10.5px] font-black uppercase text-slate-500"><span className={`h-1.5 w-1.5 flex-none rounded-full ${dot}`} />{label}</span>
            <b className="block break-words font-mono text-sm font-black text-slate-900 dark:text-slate-100" dir="ltr">{big}</b>
            {small && <small className="block break-words text-[10.5px] text-slate-500">{small}</small>}
          </div>
        );
        return (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-3" data-testid="war-3-cards">
            <DemoCard tone="blue" icon={<Warehouse className="h-4 w-4" />} title={s.t("card_wh_accounts", "Warehouse Accounts")} sub={`${uniqueCountries.length || "—"} ${s.t("lbl_countries", "Countries")} · ${summary?.totalWarehouses ?? rows.length} ${s.t("kpi_warehouses", "Warehouses")}`}>
              <div className="border-t border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-2 divide-x divide-slate-100 border-b border-slate-100 dark:divide-slate-800 dark:border-slate-800 rtl:divide-x-reverse">
                  {cell("bg-blue-600", s.t("kpi_warehouses", "Total Warehouses"), String(summary?.totalWarehouses ?? rows.length))}
                  {cell("bg-emerald-500", s.t("lbl_accounts_active", "Accounts active"), String(activeAccountsCount))}
                </div>
                <div className="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800 rtl:divide-x-reverse">
                  {cell("bg-slate-400", s.t("wh_total_in", "Total received (in)"), formatWarehouseLotTotals(summary?.lotTotalsByUnit ?? [], "received"))}
                  {cell("bg-orange-500", s.t("wh_total_out", "Total gone out"), formatWarehouseLotTotals(summary?.lotTotalsByUnit ?? [], "dispatched"))}
                  {cell("bg-emerald-500", s.t("col_balance", "Balance"), formatWarehouseLotTotals(summary?.lotTotalsByUnit ?? [], "remaining"), `${s.t("col_available", "Available")}: ${formatWarehouseLotTotals(summary?.lotTotalsByUnit ?? [], "available")}`)}
                </div>
              </div>
            </DemoCard>

            <DemoCard tone="rose" icon={<Coins className="h-4 w-4" />} title={s.t("war2_charges_title", "Warehouse Charges")} sub={s.t("war2_charges_sub", "Total charges, paid and remaining payment")} testId="war-financial-strip">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <span className="font-mono text-lg font-black text-rose-600" dir="ltr"><small className="me-1 text-xs text-slate-500">{cur}</small>{money(summary?.remainingPayment)}</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{s.t("fin_remaining_payment", "Remaining Payment")}</span>
              </div>
              <div className="my-1 flex h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <span className="h-full bg-emerald-600" style={{ width: `${paidPct}%` }} />
                <span className="h-full bg-rose-500" style={{ width: `${tc > 0 ? 100 - paidPct : 0}%` }} />
              </div>
              <div className="grid grid-cols-2 divide-x divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800 rtl:divide-x-reverse">
                {cell("bg-slate-700", s.t("fin_total_charges", "Total Warehouse Charges"), money(summary?.totalCharges), cur)}
                {cell("bg-emerald-500", s.t("fin_total_paid", "Total Paid (Verified Ledger)"), money(summary?.totalPaid), cur)}
              </div>
              {(summary?.pendingInboundCount ?? 0) > 0 && (
                <p className="pt-2 text-[11px] font-bold text-amber-700">{s.t("pending_inbound_short", "Pending Inbound")}: {summary?.pendingInboundCount}</p>
              )}
            </DemoCard>

            <DemoCard tone="violet" icon={<Globe2 className="h-4 w-4" />} title={s.t("lbl_countries", "Countries")} sub={s.t("war2_click_country", "Click a country to filter the table")}>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800" role="list">
                {byCountry.size === 0 ? (
                  <li className="py-2 text-xs text-slate-500">—</li>
                ) : (
                  [...byCountry.entries()].map(([name, e]) => (
                    <li key={name}>
                      <button
                        type="button"
                        onClick={() => { const v = search === name ? "" : name; setSearchInput(v); setSearch(v); setPage(1); }}
                        className={`flex w-full items-center gap-2 py-1 text-start ${search === name ? "bg-violet-50 dark:bg-violet-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-800/50"}`}
                      >
                        <span className="text-base leading-none">{e.flag}</span>
                        <b className="min-w-0 flex-1 break-words text-xs text-slate-900 dark:text-slate-100">{name}</b>
                        <span className="rounded-full bg-violet-50 px-1.5 text-[10.5px] font-bold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300" dir="ltr">{e.n}</span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </DemoCard>
          </div>
        );
      })()}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {/* Main Table: Separate Warehouse Name & Goods Name columns + Charges + 3-dot menu */}
      <section className="overflow-hidden rounded-[18px] border border-slate-200 bg-white shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)] dark:border-slate-800 dark:bg-slate-900">
        <DemoListBar title={s.t("table_title", "WAREHOUSE REGISTER")}>
          <span className="text-[11px] font-bold text-indigo-100">
            {s.t("click_wh_open", "click a warehouse name to open it")}
          </span>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white/15 px-2 py-1 text-[11px] font-bold text-white">
            <input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} data-testid="war-show-empty" />
            {s.t("show_empty", "Show empty warehouses too")}
          </label>
        </DemoListBar>

        <FixedRows>
          <table className="w-full min-w-[1040px] border-collapse text-[11.5px]" data-testid="war-table">
            <thead>
              <tr className="divide-x divide-slate-200 border-b border-slate-200 bg-slate-100/90 text-[10.5px] font-black uppercase text-slate-700 dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <th className="whitespace-nowrap px-2 py-1 text-start">{s.t("col_warehouse_name", "WAREHOUSE NAME")}</th>
                <th className="whitespace-nowrap px-2 py-1 text-start">{s.t("col_account_no", "ACCOUNT NO.")}</th>
                <th className="whitespace-nowrap px-2 py-1 text-start">{s.t("col_branch", "BRANCH")}</th>
                <th className="whitespace-nowrap px-2 py-1 text-start">{s.t("col_country", "COUNTRY")}</th>
                {/* One line per warehouse account: totals only (owner 2026-12-14) — goods, sizes, brands and lots are in
                    the warehouse's own view (click its name). */}
                <th className="whitespace-nowrap px-2 py-1 text-end">{s.t("wh_in", "IN")}</th>
                <th className="whitespace-nowrap px-2 py-1 text-end">{s.t("wh_out", "OUT")}</th>
                <th className="whitespace-nowrap px-2 py-1 text-end">{s.tGlobal("inv.total_on_hand", "Total on hand")}</th>
                <th className="whitespace-nowrap px-2 py-1 text-end">{s.t("col_gross_kg", "Gross (Kg)")}</th>
                <th className="whitespace-nowrap px-2 py-1 text-end">{s.t("col_net_kg", "Net (Kg)")}</th>
                <th className="whitespace-nowrap px-2 py-1 text-start">{s.t("col_date_in_last", "DATE IN · LAST MOVEMENT")}</th>
                <th className="whitespace-nowrap px-2 py-1 text-end">{s.t("col_total_charges", "TOTAL CHARGES")}</th>
                <th className="whitespace-nowrap px-2 py-1 text-end">{s.t("col_total_paid", "TOTAL PAID")}</th>
                <th className="whitespace-nowrap px-2 py-1 text-end">{s.t("col_remaining_payment", "REMAINING PAYMENT")}</th>
                <th className="w-10 px-1.5 py-1 text-center"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="p-10 text-center text-slate-400">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </td>
                </tr>
              ) : tableRows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="p-10 text-center font-medium text-slate-400">
                    {!showEmpty && rows.length > 0 ? (
                      <span data-testid="war-empty-hidden">
                        {s.t("empty_hidden", "{n} warehouses have no goods yet, so they are hidden.").replace("{n}", String(rows.length))}{" "}
                        <button type="button" className="font-semibold text-indigo-700 underline" onClick={() => setShowEmpty(true)}>{s.t("show_empty_btn", "Show them")}</button>
                      </span>
                    ) : s.t("empty", "No warehouses found.")}
                  </td>
                </tr>
              ) : (
                tableRows.map((r) => {
                  const rowMenuOpen = openRowMenuId === r.warehouse_id;
                  return (
                    <tr
                      key={r.warehouse_id}
                      className="divide-x divide-slate-200 leading-tight hover:bg-emerald-50/30 dark:divide-slate-800 dark:hover:bg-slate-800/40"
                    >
                      <td className="whitespace-nowrap px-2 py-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setActiveWarehouseModal({ warehouseId: r.warehouse_id })}
                            className="cursor-pointer font-black text-blue-700 underline decoration-dotted hover:text-blue-900 dark:text-blue-300"
                          >
                            {r.warehouse_name}
                          </button>
                          {(r.pending_inbound_count ?? 0) > 0 && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                              {r.pending_inbound_count} {s.t("pending_inbound_short", "Pending Inbound")}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 font-mono font-bold text-slate-700 dark:text-slate-300" dir="ltr">
                        {r.account_no || "—"}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 text-slate-700 dark:text-slate-300">
                        {r.city_branch_name || r.main_branch_name || "—"}
                      </td>
                      <td className="whitespace-nowrap whitespace-nowrap px-2 py-1 text-slate-700 dark:text-slate-300">
                        {r.country_name || "—"}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 text-end font-mono font-bold text-emerald-700" dir="ltr">
                        {formatWarehouseLotTotals(r.lot_totals_by_unit ?? [], "received")}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 text-end font-mono font-bold text-rose-700" dir="ltr">
                        {formatWarehouseLotTotals(r.lot_totals_by_unit ?? [], "dispatched")}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 text-end font-mono font-black text-slate-950 dark:text-white" dir="ltr">
                        {formatWarehouseLotTotals(r.lot_totals_by_unit ?? [], "remaining")}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 text-end font-mono" dir="ltr">{r.gross_weight_kg == null ? "—" : fmtNum(r.gross_weight_kg)}</td>
                      <td className="whitespace-nowrap px-2 py-1 text-end font-mono" dir="ltr">{r.net_weight_kg == null ? "—" : fmtNum(r.net_weight_kg)}</td>
                      <td className="whitespace-nowrap whitespace-nowrap px-2 py-1 font-mono text-[11px] text-slate-500" dir="ltr">
                        <div><span className="text-slate-400">{s.t("date_in_short", "In")}:</span> {r.first_movement_date ? String(r.first_movement_date).slice(0, 10) : "—"}</div>
                        <div><span className="text-slate-400">{s.t("date_last_short", "Last")}:</span> {r.last_movement_date ? String(r.last_movement_date).slice(0, 10) : "—"}</div>
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 text-end font-mono font-bold text-blue-800 dark:text-blue-300" dir="ltr">
                        {r.total_charges_all_months == null ? "—" : [fmtNum(r.total_charges_all_months), r.currency].filter(Boolean).join(" ")}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 text-end font-mono font-bold text-emerald-700 dark:text-emerald-300" dir="ltr">
                        {r.total_paid_all_months == null ? "—" : [fmtNum(r.total_paid_all_months), r.currency].filter(Boolean).join(" ")}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 text-end font-mono font-black text-rose-600 dark:text-rose-400" dir="ltr">
                        {r.remaining_payment == null ? "—" : [fmtNum(r.remaining_payment), r.currency].filter(Boolean).join(" ")}
                      </td>
                      <td className="relative px-1.5 py-1 text-center">
                        <button
                          type="button"
                          aria-label={s.t("col_actions", "Actions")}
                          onClick={() =>
                            setOpenRowMenuId((prev) => (prev === r.warehouse_id ? null : r.warehouse_id))
                          }
                          className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-[30px] sm:min-w-[30px] cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          <MoreVertical className="h-3.5 w-3.5" aria-hidden />
                        </button>

                        {rowMenuOpen && (
                          <div className="absolute end-2 top-11 z-40 w-48 rounded-xl border border-slate-200 bg-white p-1.5 text-start text-xs shadow-xl dark:border-slate-700 dark:bg-slate-900">
                            {r.charges_this_month != null && <>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                setChargesModal({ warehouseId: r.warehouse_id, initialAction: "generate_current" });
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <FileText className="h-3.5 w-3.5 text-blue-600" aria-hidden />
                              <span>{s.t("wh_generate_invoice", "Generate invoice")}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                setChargesModal({ warehouseId: r.warehouse_id, initialAction: "print_current" });
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Printer className="h-3.5 w-3.5 text-slate-600" aria-hidden />
                              <span>{s.t("wh_print_invoice", "Print invoice")}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                setChargesModal({ warehouseId: r.warehouse_id, initialAction: null });
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Calendar className="h-3.5 w-3.5 text-amber-600" aria-hidden />
                              <span>{s.t("wh_monthly_charges", "Monthly charges")}</span>
                            </button>
                            </>}
                            <button
                              type="button"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                setActiveWarehouseModal({ warehouseId: r.warehouse_id });
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <FolderOpen className="h-3.5 w-3.5 text-emerald-700" aria-hidden />
                              <span>{s.t("wh_open_warehouse", "Open warehouse")}</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </FixedRows>

        {/* Pagination Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-2.5 text-xs text-slate-500 dark:border-slate-800">
          <span>
            {pagination?.totalRecords ?? 0} {s.t("lbl_records", "records")}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="min-h-[36px] sm:min-h-[28px] rounded-md border border-slate-300 px-2.5 font-bold disabled:opacity-40 dark:border-slate-700"
            >
              ‹
            </button>
            <span className="rounded-md bg-emerald-700 px-2.5 py-1 font-mono font-black text-white">{page}</span>
            <button
              type="button"
              disabled={!pagination || page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="min-h-[36px] sm:min-h-[28px] rounded-md border border-slate-300 px-2.5 font-bold disabled:opacity-40 dark:border-slate-700"
            >
              ›
            </button>
          </div>
        </div>
      </section>

      {/* Warehouse Detail Window Modal (same modal as Lot Stock Report) */}
      {activeWarehouseModal && (
        <WarehouseDetailWindowModal
          open={true}
          warehouseId={activeWarehouseModal.warehouseId}
          lotKey={activeWarehouseModal.lotKey}
          dateFrom={dateFrom}
          dateTo={dateTo}
          dir={s.dir}
          lang={s.lang}
          tr={(k, fb) => s.t(k, fb)}
          onClose={() => setActiveWarehouseModal(null)}
          warehouseChoices={rows.filter(hasGoods).map((r) => ({ id: r.warehouse_id, name: r.warehouse_name, sub: [r.account_no, r.city_branch_name || r.main_branch_name].filter(Boolean).join(" · ") }))}
          onSwitchWarehouse={(id) => setActiveWarehouseModal({ warehouseId: id })}
        />
      )}

      {/* Monthly Charges Modal (opened from 3-dot row menu: Generate invoice / Print invoice / Monthly charges) */}
      {chargesModal && (
        <WarehouseMonthlyChargesModal
          open={true}
          warehouseId={chargesModal.warehouseId}
          dateFrom={dateFrom}
          dateTo={dateTo}
          dir={s.dir}
          lang={s.lang}
          tr={(k, fb) => s.t(k, fb)}
          initialAction={chargesModal.initialAction}
          onClose={() => setChargesModal(null)}
          onInvoiceChanged={() => void load()}
        />
      )}
    </div>
  );
}
