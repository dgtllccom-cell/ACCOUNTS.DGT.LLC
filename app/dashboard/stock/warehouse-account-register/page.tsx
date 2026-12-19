"use client";

import { localizeGoods } from "@/lib/i18n/transliteration";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  FileText,
  FolderOpen,
  Loader2,
  MoreVertical,
  Printer,
  RefreshCw,
  Search,
} from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { formatWarehouseLotTotals, type WarehouseLotUnitTotal } from "@/lib/stock/warehouse-register-display";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { openUniversalPrintReport } from "@/lib/reports/universal-print-engine";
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
  charges_this_month?: number | null;
  due_all_months?: number | null;
  total_charges_all_months?: number | null;
  total_paid_all_months?: number | null;
  remaining_payment?: number | null;
  pending_inbound_count?: number;
  status: string;
};

type ApiResponse = {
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
    openUniversalPrintReport({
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
      className="mx-auto flex max-w-[1920px] flex-col gap-4 overflow-x-hidden p-3 sm:p-4"
    >
      {/* Top Bar: Back + Crumb + Title + Search + Date Range + 3-dot Menu */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/dashboard/stock"
            className="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-black text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <ArrowLeft className={`h-3.5 w-3.5 ${s.isRtl ? "rotate-180" : ""}`} aria-hidden />
            <span>{s.t("btn_back", "Back")}</span>
          </Link>
          <div>
            <div className="text-[11px] font-semibold text-slate-500">
              {s.t("wh_stock_journal", "Stock Journal")} › {s.t("crumb_stock", "Stock")}
            </div>
            <h1 className="text-lg font-black text-slate-950 dark:text-white">
              {s.t("title", "Warehouse Register")}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={s.t("search_ph_full", "Search warehouse, goods, lot...")}
              className="min-h-[44px] sm:min-h-[34px] w-56 rounded-xl border border-slate-300 bg-white pe-2.5 ps-8 text-xs outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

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
              className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <MoreVertical className="h-4 w-4" aria-hidden />
            </button>

            {headerMenuOpen && (
              <div className="absolute end-0 top-full z-40 mt-1.5 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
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
        </div>
      </div>

      {/* 3 Top Cards: 1 WAREHOUSE ACCOUNTS | 2 WAREHOUSE NAMES AND GOODS (separate!) | 3 TOTAL STOCK */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3" data-testid="war-3-cards">
        <section className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 text-[10px] font-black uppercase tracking-wider text-slate-400">
            1 · {s.t("card_wh_accounts", "WAREHOUSE ACCOUNTS")}
          </div>
          <dl className="space-y-1">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{s.t("kpi_warehouses", "Warehouses")}</dt>
              <dd className="font-mono font-black" dir="ltr">{summary?.totalWarehouses ?? rows.length}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{s.t("lbl_branches", "Branches")}</dt>
              <dd className="font-bold text-end">{uniqueBranches.join(" · ") || "—"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{s.t("lbl_countries", "Countries")}</dt>
              <dd className="font-bold text-end">{uniqueCountries.join(" · ") || "—"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{s.t("lbl_accounts_active", "Accounts active")}</dt>
              <dd className="font-mono font-black text-emerald-700" dir="ltr">{activeAccountsCount}</dd>
            </div>
          </dl>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 text-[10px] font-black uppercase tracking-wider text-slate-400">
            2 · {s.t("card_wh_and_goods", "WAREHOUSE NAMES AND GOODS")}
          </div>
          <dl className="space-y-1">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{s.t("lbl_wh_names", "Warehouse names")}</dt>
              <dd className="font-bold text-end">{uniqueWarehouseNames.join(" · ") || "—"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{s.t("lbl_goods_names", "Goods names")}</dt>
              <dd className="font-bold text-end">{localizeGoods(uniqueGoodsNames.join(" · "), s.lang) || "—"}</dd>
            </div>
          </dl>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 text-[10px] font-black uppercase tracking-wider text-slate-400">
            3 · {s.tGlobal("gtj.lc_lots", "Goods, lots and quantities")}
          </div>
          <dl className="space-y-1">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{s.t("wh_total_in", "Total received (in)")}</dt>
              <dd className="font-mono font-black text-emerald-700" dir="ltr">{formatWarehouseLotTotals(summary?.lotTotalsByUnit ?? [], "received")}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{s.t("wh_total_out", "Total gone out")}</dt>
              <dd className="font-mono font-black text-rose-700" dir="ltr">{formatWarehouseLotTotals(summary?.lotTotalsByUnit ?? [], "dispatched")}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{s.t("col_balance", "Balance")}</dt>
              <dd className="font-mono font-black text-slate-950 dark:text-white" dir="ltr">
                {formatWarehouseLotTotals(summary?.lotTotalsByUnit ?? [], "remaining")}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{s.t("col_available", "Available")}</dt>
              <dd className="font-mono font-black" dir="ltr">{formatWarehouseLotTotals(summary?.lotTotalsByUnit ?? [], "available")}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">{s.tGlobal("gtj.state_in_transit", "In Transit")}</dt>
              <dd className="font-mono font-black" dir="ltr">{formatWarehouseLotTotals(summary?.lotTotalsByUnit ?? [], "transit")}</dd>
            </div>
          </dl>
        </section>
      </div>

      {summary && (summary.totalCharges != null || summary.totalPaid != null || summary.remainingPayment != null || (summary.pendingInboundCount ?? 0) > 0) && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3" data-testid="war-financial-strip">
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 dark:border-blue-900/50 dark:bg-blue-950/30">
            <div className="text-[10.5px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-300">
              {s.t("fin_total_charges", "Total Warehouse Charges")}
            </div>
            <div className="mt-1 font-mono text-lg font-black text-blue-950 dark:text-blue-100" dir="ltr">
              {summary.totalCharges == null ? "—" : [fmtNum(summary.totalCharges), summary.chargesDueCurrency].filter(Boolean).join(" ")}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
            <div className="text-[10.5px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              {s.t("fin_total_paid", "Total Paid (Verified Ledger)")}
            </div>
            <div className="mt-1 font-mono text-lg font-black text-emerald-950 dark:text-emerald-100" dir="ltr">
              {summary.totalPaid == null ? "—" : [fmtNum(summary.totalPaid), summary.chargesDueCurrency].filter(Boolean).join(" ")}
            </div>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 dark:border-amber-900/50 dark:bg-amber-950/30">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
                {s.t("fin_remaining_payment", "Remaining Payment")}
              </span>
              {(summary.pendingInboundCount ?? 0) > 0 && (
                <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-black text-amber-950 dark:bg-amber-900/70 dark:text-amber-200">
                  {summary.pendingInboundCount} {s.t("pending_inbound_short", "Pending Inbound")}
                </span>
              )}
            </div>
            <div className="mt-1 font-mono text-lg font-black text-amber-950 dark:text-amber-100" dir="ltr">
              {summary.remainingPayment == null ? "—" : [fmtNum(summary.remainingPayment), summary.chargesDueCurrency].filter(Boolean).join(" ")}
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {/* Main Table: Separate Warehouse Name & Goods Name columns + Charges + 3-dot menu */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-700 px-4 py-2.5 text-white">
          <h2 className="text-xs font-black uppercase tracking-wider">
            {s.t("table_title", "WAREHOUSE REGISTER")}
          </h2>
          <span className="text-[11px] font-bold opacity-95">
            {s.t("click_wh_open", "click a warehouse name to open it")}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1280px] border-collapse text-xs" data-testid="war-table">
            <thead>
              <tr className="divide-x divide-slate-200 border-b border-slate-200 bg-slate-100/90 text-[10.5px] font-black uppercase text-slate-700 dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <th className="px-3 py-2 text-start">{s.t("col_warehouse_name", "WAREHOUSE NAME")}</th>
                <th className="px-3 py-2 text-start">{s.t("col_account_no", "ACCOUNT NO.")}</th>
                <th className="px-3 py-2 text-start">{s.t("col_branch", "BRANCH")}</th>
                <th className="px-3 py-2 text-start">{s.t("col_country", "COUNTRY")}</th>
                {/* One line per warehouse account: totals only (owner 2026-12-14) — goods, sizes, brands and lots are in
                    the warehouse's own view (click its name). */}
                <th className="px-3 py-2 text-end">{s.t("wh_in", "IN")}</th>
                <th className="px-3 py-2 text-end">{s.t("wh_out", "OUT")}</th>
                <th className="px-3 py-2 text-end">{s.tGlobal("inv.total_on_hand", "Total on hand")}</th>
                <th className="px-3 py-2 text-end">{s.t("col_gross_kg", "Gross (Kg)")}</th>
                <th className="px-3 py-2 text-end">{s.t("col_net_kg", "Net (Kg)")}</th>
                <th className="px-3 py-2 text-start">{s.t("col_last_movement", "LAST MOVEMENT")}</th>
                <th className="px-3 py-2 text-end">{s.t("col_total_charges", "TOTAL CHARGES")}</th>
                <th className="px-3 py-2 text-end">{s.t("col_total_paid", "TOTAL PAID")}</th>
                <th className="px-3 py-2 text-end">{s.t("col_remaining_payment", "REMAINING PAYMENT")}</th>
                <th className="w-12 px-2 py-2 text-center"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="p-10 text-center text-slate-400">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="p-10 text-center font-medium text-slate-400">
                    {s.t("empty", "No warehouses found.")}
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const rowMenuOpen = openRowMenuId === r.warehouse_id;
                  return (
                    <tr
                      key={r.warehouse_id}
                      className="divide-x divide-slate-200 hover:bg-emerald-50/30 dark:divide-slate-800 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-3 py-2">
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
                      <td className="px-3 py-2 font-mono font-bold text-slate-700 dark:text-slate-300" dir="ltr">
                        {r.account_no || "—"}
                      </td>
                      <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                        {r.city_branch_name || r.main_branch_name || "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-700 dark:text-slate-300">
                        {r.country_name || "—"}
                      </td>
                      <td className="px-3 py-2 text-end font-mono font-bold text-emerald-700" dir="ltr">
                        {formatWarehouseLotTotals(r.lot_totals_by_unit ?? [], "received")}
                      </td>
                      <td className="px-3 py-2 text-end font-mono font-bold text-rose-700" dir="ltr">
                        {formatWarehouseLotTotals(r.lot_totals_by_unit ?? [], "dispatched")}
                      </td>
                      <td className="px-3 py-2 text-end font-mono font-black text-slate-950 dark:text-white" dir="ltr">
                        {formatWarehouseLotTotals(r.lot_totals_by_unit ?? [], "remaining")}
                      </td>
                      <td className="px-3 py-2 text-end font-mono" dir="ltr">{r.gross_weight_kg == null ? "—" : fmtNum(r.gross_weight_kg)}</td>
                      <td className="px-3 py-2 text-end font-mono" dir="ltr">{r.net_weight_kg == null ? "—" : fmtNum(r.net_weight_kg)}</td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-slate-500" dir="ltr">
                        {r.last_movement_date ? String(r.last_movement_date).slice(0, 10) : "—"}
                      </td>
                      <td className="px-3 py-2 text-end font-mono font-bold text-blue-800 dark:text-blue-300" dir="ltr">
                        {r.total_charges_all_months == null ? "—" : [fmtNum(r.total_charges_all_months), r.currency].filter(Boolean).join(" ")}
                      </td>
                      <td className="px-3 py-2 text-end font-mono font-bold text-emerald-700 dark:text-emerald-300" dir="ltr">
                        {r.total_paid_all_months == null ? "—" : [fmtNum(r.total_paid_all_months), r.currency].filter(Boolean).join(" ")}
                      </td>
                      <td className="px-3 py-2 text-end font-mono font-black text-rose-600 dark:text-rose-400" dir="ltr">
                        {r.remaining_payment == null ? "—" : [fmtNum(r.remaining_payment), r.currency].filter(Boolean).join(" ")}
                      </td>
                      <td className="relative px-2 py-2 text-center">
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
        </div>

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
