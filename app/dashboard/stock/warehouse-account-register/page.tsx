"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Boxes,
  Building2,
  ChevronDown,
  Loader2,
  RefreshCw,
  Search,
  Warehouse,
} from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { formatWarehouseLotTotals, type WarehouseLotUnitTotal } from "@/lib/stock/warehouse-register-display";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";

const fmtNum = (n: number) =>
  Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: 3 }) : "0";

type WarehouseRow = {
  warehouse_id: string;
  account_no: string;
  warehouse_name: string;
  warehouse_type: string;
  country_name: string;
  country_flag: string;
  main_branch_name: string;
  city_branch_name: string;
  total_stock_in: number;
  total_stock_out: number;
  remaining_stock: number;
  reserved_stock: number;
  available_stock: number;
  gross_weight_kg: number | null;
  net_weight_kg: number | null;
  lot_totals_by_unit: WarehouseLotUnitTotal[];
  inventory_unit: string | null;
  last_movement_date: string | null;
  status: string;
};

type ApiResponse = {
  rows: WarehouseRow[];
  summary: {
    totalWarehouses: number;
    lotTotalsByUnit: WarehouseLotUnitTotal[];
  };
  pagination: { page: number; limit: number; totalRecords: number; totalPages: number };
  filterOptions: { countries: { id: string; name: string; flag_emoji: string }[] };
};

export default function WarehouseAccountRegisterPage() {
  const s = useErpScreen("war");
  const router = useRouter();

  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [countryId, setCountryId] = useState("");
  const [warehouseType, setWarehouseType] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (countryId) params.set("countryId", countryId);
      if (warehouseType !== "all") params.set("warehouseType", warehouseType);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      if (search) params.set("search", search);
      params.set("page", String(page));
      params.set("limit", String(pageSize));
      const res = await apiGet<ApiResponse>(`/api/erp/stock/warehouse-account-register?${params}`);
      setData(res);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : s.t("err_load", "Failed to load"));
    } finally {
      setLoading(false);
    }
  }, [countryId, warehouseType, dateFrom, dateTo, search, page, pageSize]);

  useEffect(() => { void load(); }, [load]);

  const rows = data?.rows ?? [];
  const summary = data?.summary;
  const pagination = data?.pagination;
  const countries = data?.filterOptions?.countries ?? [];
  const startIdx = pagination && pagination.totalRecords > 0 ? (pagination.page - 1) * pagination.limit + 1 : 0;
  const endIdx = pagination ? Math.min(pagination.totalRecords, pagination.page * pagination.limit) : 0;

  return (
    <div dir={s.dir} className="flex flex-col gap-4 p-4">
      {/* Page header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-800 text-white shadow dark:bg-slate-700">
            <Warehouse className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-lg font-black text-slate-900 dark:text-white">
              {s.t("title", "Warehouse Account Register")}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {s.t("subtitle", "Warehouse & Cold Store Stock Accounting (IN / OUT / Remaining)")}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          {s.t("refresh", "Refresh")}
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800">
            <Building2 className="h-4 w-4 text-slate-600 dark:text-slate-300" />
          </span>
          <div>
            <span className="block text-[10px] font-bold uppercase text-slate-500">{s.t("kpi_warehouses", "Total Warehouses")}</span>
            <span className="font-mono text-xl font-black text-slate-900 dark:text-white">{summary?.totalWarehouses ?? 0}</span>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-white p-3 shadow-xs dark:border-emerald-900/50 dark:bg-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 dark:bg-emerald-900/40">
            <Boxes className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </span>
          <div>
            <span className="block text-[10px] font-bold uppercase text-slate-500">{s.t("kpi_stock_in", "Total Stock IN")}</span>
            <span className="font-mono text-lg font-black text-emerald-700 dark:text-emerald-400" dir="ltr">
              {formatWarehouseLotTotals(summary?.lotTotalsByUnit ?? [], "received")}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-rose-200 bg-white p-3 shadow-xs dark:border-rose-900/50 dark:bg-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-100 dark:bg-rose-900/40">
            <Boxes className="h-4 w-4 text-rose-600 dark:text-rose-400" />
          </span>
          <div>
            <span className="block text-[10px] font-bold uppercase text-slate-500">{s.t("kpi_stock_out", "Total Stock OUT")}</span>
            <span className="font-mono text-lg font-black text-rose-700 dark:text-rose-400" dir="ltr">
              {formatWarehouseLotTotals(summary?.lotTotalsByUnit ?? [], "dispatched")}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-white p-3 shadow-xs dark:border-blue-900/50 dark:bg-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-900/40">
            <Warehouse className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </span>
          <div>
            <span className="block text-[10px] font-bold uppercase text-slate-500">{s.t("kpi_remaining", "Remaining Stock")}</span>
            <span className="font-mono text-lg font-black text-blue-700 dark:text-blue-400" dir="ltr">
              {formatWarehouseLotTotals(summary?.lotTotalsByUnit ?? [], "remaining")}
            </span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-500">{s.t("filter_country", "Country")}</label>
          <select
            value={countryId}
            onChange={(e) => { setCountryId(e.target.value); setPage(1); }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="">{s.t("all_countries", "All Countries")}</option>
            {countries.map((c) => (
              <option key={c.id} value={c.id}>{c.flag_emoji} {c.name}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-500">{s.t("filter_type", "Warehouse Type")}</label>
          <select
            value={warehouseType}
            onChange={(e) => { setWarehouseType(e.target.value); setPage(1); }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="all">{s.t("type_all", "All Types")}</option>
            <option value="warehouse">{s.t("type_warehouse", "Warehouse")}</option>
            <option value="cold">{s.t("type_cold_store", "Cold Store")}</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-500">{s.t("filter_date_from", "From Date")}</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-500">{s.t("filter_date_to", "To Date")}</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => { setDateTo(e.target.value); setPage(1); }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-500">{s.t("filter_search", "Search")}</label>
          <div className="flex gap-1">
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { setSearch(searchInput); setPage(1); } }}
              placeholder={s.t("search_ph", "Name or account no...")}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="button"
              onClick={() => { setSearch(searchInput); setPage(1); }}
              className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-white dark:bg-slate-600"
            >
              <Search className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/80">
          <div className="flex items-center gap-2">
            <Warehouse className="h-4 w-4 text-slate-600 dark:text-slate-400" aria-hidden />
            <h2 className="text-sm font-black text-slate-900 dark:text-white">
              {s.t("table_title", "Warehouse Account Register")}
            </h2>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
          </div>
          <span className="text-xs font-bold text-slate-500">
            {pagination?.totalRecords ?? 0} {s.t("lbl_records", "records")}
          </span>
        </div>

        <p className="px-4 pb-2 text-xs text-slate-500">{s.tGlobal("gtj.col_lot", "Lot")} · {s.tGlobal("gtj.show_history", "Movement history")}</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1300px] border-collapse text-xs">
            <thead>
              <tr className="divide-x divide-slate-200 border-b border-slate-200 bg-slate-100/90 text-[11px] font-black text-slate-700 dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <th className="px-2.5 py-2 text-center">#</th>
                <th className="px-2.5 py-2 text-start">{s.t("col_account_no", "Account No.")}</th>
                <th className="px-2.5 py-2 text-start">{s.t("col_warehouse_name", "Warehouse / Cold Store")}</th>
                <th className="px-2.5 py-2 text-start">{s.t("col_type", "Type")}</th>
                <th className="px-2.5 py-2 text-start">{s.t("col_country", "Country")}</th>
                <th className="px-2.5 py-2 text-start">{s.t("col_main_branch", "Main Branch")}</th>
                <th className="px-2.5 py-2 text-start">{s.t("col_city_branch", "City Branch")}</th>
                <th className="bg-emerald-50/60 px-2.5 py-2 text-end text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
                  {s.t("col_stock_in", "Stock IN")}
                </th>
                <th className="bg-rose-50/60 px-2.5 py-2 text-end text-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
                  {s.t("col_stock_out", "Stock OUT")}
                </th>
                <th className="bg-blue-50/60 px-2.5 py-2 text-end text-blue-900 dark:bg-blue-950/30 dark:text-blue-300">
                  {s.t("col_remaining", "Remaining")}
                </th>
                <th className="px-2.5 py-2 text-end">{s.t("col_reserved", "Reserved")}</th>
                <th className="px-2.5 py-2 text-end">{s.t("col_available", "Available")}</th>
                <th className="px-2.5 py-2 text-end">{s.tGlobal("gtj.state_in_transit", "In Transit")}</th>
                <th className="px-2.5 py-2 text-end">{s.t("col_gross_kg", "Gross (Kg)")}</th>
                <th className="px-2.5 py-2 text-end">{s.t("col_net_kg", "Net (Kg)")}</th>
                <th className="px-2.5 py-2 text-start">{s.t("col_last_movement", "Last Movement")}</th>
                <th className="px-2.5 py-2 text-center">{s.t("col_actions", "Actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={17} className="p-10 text-center text-slate-400">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={17} className="p-10 text-center font-medium text-slate-400">
                    {s.t("empty", "No warehouses found.")}
                  </td>
                </tr>
              ) : (
                rows.map((r, idx) => {
                  const rowNum = startIdx + idx;
                  const isColdStore = r.warehouse_type.toLowerCase().includes("cold");
                  return (
                    <tr key={r.warehouse_id} className="divide-x divide-slate-200 hover:bg-slate-50/80 dark:divide-slate-800 dark:hover:bg-slate-800/40">
                      <td className="px-2.5 py-2 text-center font-mono text-[11px] text-slate-500">{rowNum}</td>
                      <td className="px-2.5 py-2" dir="ltr">
                        <Link
                          href={`/dashboard/stock/warehouse-account-register/${r.warehouse_id}`}
                          className="font-mono font-black text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          {r.account_no || "—"}
                        </Link>
                      </td>
                      <td className="px-2.5 py-2">
                        <Link
                          href={`/dashboard/stock/warehouse-account-register/${r.warehouse_id}`}
                          className="flex items-center gap-1.5 font-bold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
                        >
                          {isColdStore ? "❄️" : "🏭"} {r.warehouse_name}
                          <ArrowRight className="h-3 w-3 opacity-50" />
                        </Link>
                      </td>
                      <td className="px-2.5 py-2">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                          isColdStore
                            ? "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300"
                            : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        }`}>
                          {isColdStore ? s.t("type_cold_store", "Cold Store") : s.t("type_warehouse", "Warehouse")}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2 text-[11px]">
                        {r.country_flag} {r.country_name || "—"}
                      </td>
                      <td className="px-2.5 py-2 text-[11px] text-slate-600 dark:text-slate-300">
                        {r.main_branch_name || "—"}
                      </td>
                      <td className="px-2.5 py-2 text-[11px] text-slate-600 dark:text-slate-300">
                        {r.city_branch_name || "—"}
                      </td>
                      <td className="bg-emerald-50/35 px-2.5 py-2 text-end font-mono font-black text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-400" dir="ltr">
                        {formatWarehouseLotTotals(r.lot_totals_by_unit, "received")}
                      </td>
                      <td className="bg-rose-50/35 px-2.5 py-2 text-end font-mono font-black text-rose-700 dark:bg-rose-950/20 dark:text-rose-400" dir="ltr">
                        {formatWarehouseLotTotals(r.lot_totals_by_unit, "dispatched")}
                      </td>
                      <td className="bg-blue-50/35 px-2.5 py-2 text-end font-mono font-black text-blue-700 dark:bg-blue-950/20 dark:text-blue-400" dir="ltr">
                        {r.lot_totals_by_unit.length ? formatWarehouseLotTotals(r.lot_totals_by_unit, "remaining") : r.inventory_unit ? `${fmtNum(Number(r.remaining_stock))} ${r.inventory_unit}` : "—"}
                      </td>
                      <td className="px-2.5 py-2 text-end font-mono text-[11px] text-amber-700 dark:text-amber-400" dir="ltr">
                        {r.lot_totals_by_unit.length ? formatWarehouseLotTotals(r.lot_totals_by_unit, "reserved") : r.inventory_unit ? `${fmtNum(Number(r.reserved_stock))} ${r.inventory_unit}` : "—"}
                      </td>
                      <td className="px-2.5 py-2 text-end font-mono text-[11px] text-slate-700 dark:text-slate-300" dir="ltr">
                        {r.lot_totals_by_unit.length ? formatWarehouseLotTotals(r.lot_totals_by_unit, "available") : r.inventory_unit ? `${fmtNum(Number(r.available_stock))} ${r.inventory_unit}` : "—"}
                      </td>
                      <td className="px-2.5 py-2 text-end font-mono text-[11px]" dir="ltr">
                        {formatWarehouseLotTotals(r.lot_totals_by_unit, "transit")}
                      </td>
                      <td className="px-2.5 py-2 text-end font-mono text-[11px] text-slate-700 dark:text-slate-300" dir="ltr">
                        {r.gross_weight_kg == null ? "—" : fmtNum(Number(r.gross_weight_kg))}
                      </td>
                      <td className="px-2.5 py-2 text-end font-mono text-[11px] text-slate-700 dark:text-slate-300" dir="ltr">
                        {r.net_weight_kg == null ? "—" : fmtNum(Number(r.net_weight_kg))}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2 text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">
                        {r.last_movement_date
                          ? String(r.last_movement_date).slice(0, 10)
                          : "—"}
                      </td>
                      <td className="px-2.5 py-2 text-center">
                        <Link
                          href={`/dashboard/stock/warehouse-account-register/${r.warehouse_id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600"
                        >
                          {s.t("btn_view_details", "View Details")}
                          <ChevronDown className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
          <div>
            {s.t("lbl_showing", "Showing")} <strong>{startIdx}</strong> {s.t("lbl_to", "to")} <strong>{endIdx}</strong>{" "}
            {s.t("lbl_of", "of")} <strong>{pagination?.totalRecords ?? 0}</strong> {s.t("lbl_records", "records")}
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5">
              <span>{s.t("lbl_rows_per_page", "Rows:")}</span>
              <select
                value={pageSize}
                onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
              >
                {[25, 50, 100].map((sz) => (
                  <option key={sz} value={sz}>{sz}</option>
                ))}
              </select>
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-slate-300 px-2.5 py-1 font-bold disabled:opacity-40 dark:border-slate-700"
              >
                ‹
              </button>
              <span className="rounded-md bg-slate-800 px-2.5 py-1 font-mono font-black text-white">{page}</span>
              <button
                type="button"
                disabled={!pagination || page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-md border border-slate-300 px-2.5 py-1 font-bold disabled:opacity-40 dark:border-slate-700"
              >
                ›
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
