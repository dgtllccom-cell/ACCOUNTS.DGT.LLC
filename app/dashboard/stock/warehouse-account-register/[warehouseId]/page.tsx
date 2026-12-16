"use client";

import { printScreen } from "@/lib/reports/print-dom-fragment";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Boxes,
  Clock,
  Loader2,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Warehouse,
} from "lucide-react";
import { apiGet } from "@/lib/api/client";
import { formatWarehouseLotTotals, type WarehouseLotUnitTotal } from "@/lib/stock/warehouse-register-display";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";

const fmtNum = (n: number) =>
  Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: 4 }) : "0";
const fmtNullableNum = (n: number | string | null | undefined) => n == null ? "—" : fmtNum(Number(n));
const fmtBusinessDate = (v: unknown) => v ? String(v).slice(0, 10) : "—";
const fmtRecordedAt = (v: string | null | undefined) => {
  if (!v || !/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(v)) return "—";
  const date = new Date(v);
  return Number.isFinite(date.getTime()) ? `${date.toISOString().slice(0, 16).replace("T", " ")} UTC` : "—";
};

type Movement = {
  id: string;
  super_admin_serial: string | null;
  country_serial: string | null;
  branch_serial: string | null;
  entry_serial: string | null;
  movement_type: string;
  qty_direction?: "in" | "out" | null;
  movement_date: string;
  quantity: number;
  unit_cost: number;
  total_amount: number;
  reference_no: string | null;
  purchase_bill_no: string | null;
  unit: string | null;
  notes: string | null;
  goods_name: string;
  variation_name: string;
  created_by_name: string;
  created_at: string;
};

type WarehouseDetail = {
  warehouse_id: string;
  account_no: string;
  linked_ledger_id: string | null;
  warehouse_name: string;
  warehouse_type: string;
  full_address: string | null;
  contact_number: string | null;
  status: string;
  owner_name: string | null;
  warehouse_code: string | null;
  country_name: string;
  country_flag: string;
  main_branch_name: string;
  city_branch_name: string;
  created_at: string;
};

type ManagedLot = {
  id: string;
  lot_ref: string;
  goods_name: string;
  unit_name: string;
  purchase_id: string | null;
  purchase_bill_no: string | null;
  transfer_no: string | null;
  created_by_name: string | null;
  received_qty: number;
  dispatched_qty: number;
  remaining_qty: number;
  available_qty: number;
  gross_kg: number | null;
  net_kg: number | null;
  in_transit_qty: number;
  states: string[];
  racks: string[];
  arrival_at: string | null;
  arrival_business_date: string | null;
};

type ApiResponse = {
  warehouse: WarehouseDetail;
  summary: {
    totalIn: number;
    totalOut: number;
    remaining: number;
    reserved: number;
    available: number;
    productCount: number;
    lastMovement: string | null;
    lotTotalsByUnit: WarehouseLotUnitTotal[];
    grossWeightKg: number | null;
    netWeightKg: number | null;
  };
  movements: Movement[];
  managedLots: ManagedLot[];
  managedLotTotal: number;
  pagination: { page: number; limit: number; totalRecords: number; totalPages: number };
};

const MOVEMENT_TYPE_STYLE: Record<string, string> = {
  STOCK_IN: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  STOCK_OUT: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300",
  ADJUSTMENT: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  TRANSFER: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300",
};

export default function WarehouseDetailPage() {
  const s = useErpScreen("war");
  const params = useParams();
  const warehouseId = params.warehouseId as string;

  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const [page, setPage] = useState(1);
  const [lotPage, setLotPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [movementType, setMovementType] = useState("all");
  const [goods, setGoods] = useState("");
  const [goodsInput, setGoodsInput] = useState("");

  const load = useCallback(async () => {
    if (!warehouseId) return;
    const requestId = ++requestSeq.current;
    setLoading(true);
    setError(null);
    setData(null);
    try {
      const params = new URLSearchParams();
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      if (movementType !== "all") params.set("movementType", movementType);
      if (goods) params.set("goods", goods);
      params.set("page", String(page));
      params.set("lotPage", String(lotPage));
      params.set("limit", String(pageSize));
      const res = await apiGet<ApiResponse>(
        `/api/erp/stock/warehouse-account-register/${warehouseId}?${params}`
      );
      if (requestId === requestSeq.current) setData(res);
    } catch (e: unknown) {
      if (requestId === requestSeq.current) setError(e instanceof Error ? e.message : s.t("err_load", "Failed to load"));
    } finally {
      if (requestId === requestSeq.current) setLoading(false);
    }
  }, [warehouseId, dateFrom, dateTo, movementType, goods, page, lotPage, pageSize]);

  useEffect(() => {
    void load();
    return () => { requestSeq.current++; };
  }, [load]);

  const warehouse = data?.warehouse;
  const summary = data?.summary;
  const movements = data?.movements ?? [];
  const pagination = data?.pagination;
  const startIdx = pagination && pagination.totalRecords > 0 ? (pagination.page - 1) * pagination.limit + 1 : 0;
  const endIdx = pagination ? Math.min(pagination.totalRecords, pagination.page * pagination.limit) : 0;
  const isColdStore = warehouse?.warehouse_type?.toLowerCase().includes("cold");

  return (
    <div dir={s.dir} className="flex flex-col gap-4 p-4">
      {/* Back link */}
      <Link
        href="/dashboard/stock/warehouse-account-register"
        className="inline-flex w-fit items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {s.t("back_to_list", "Back to Warehouse Register")}
      </Link>

      {/* Warehouse Header */}
      {warehouse && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-white dark:bg-slate-700">
              {isColdStore ? <span className="text-2xl">❄️</span> : <Warehouse className="h-7 w-7" />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-black text-slate-900 dark:text-white">{warehouse.warehouse_name}</h1>
                <span className="font-mono text-sm font-black text-indigo-600 dark:text-indigo-400" dir="ltr">
                  ({warehouse.account_no})
                </span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                  warehouse.status?.toLowerCase() === "active"
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                }`}>
                  {warehouse.status || "—"}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-3 text-xs text-slate-500">
                <span>🏳️ {warehouse.country_flag} {warehouse.country_name}</span>
                {warehouse.main_branch_name && <span>🏢 {warehouse.main_branch_name}</span>}
                {warehouse.city_branch_name && <span>🏙️ {warehouse.city_branch_name}</span>}
                {warehouse.owner_name && <span>👤 {warehouse.owner_name}</span>}
                {warehouse.full_address && <span>📍 {warehouse.full_address}</span>}
                {warehouse.warehouse_code && <span dir="ltr">🔑 {warehouse.warehouse_code}</span>}
              </div>
            </div>
            {warehouse.linked_ledger_id ? (
              <Link href={`/dashboard/ledger/general-report?ledgerId=${encodeURIComponent(warehouse.linked_ledger_id)}`}
                className="inline-flex min-h-11 items-center rounded-lg border px-3 text-xs font-bold dark:border-slate-700 print:hidden">
                {s.tGlobal("nav.ledger_general_report", "Ledger General Report")}
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              {s.t("refresh", "Refresh")}
            </button>
          </div>
        </div>
      )}

      {/* Summary Cards */}
      {summary && <h2 className="text-xs font-bold">{s.tGlobal("gtj.lc_lots", "Goods, lots and quantities")}</h2>}
      {summary && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {[
            { label: s.t("sum_total_in", "Total Stock IN"), value: formatWarehouseLotTotals(summary.lotTotalsByUnit, "received"), tone: "emerald", Icon: TrendingUp },
            { label: s.t("sum_total_out", "Total Stock OUT"), value: formatWarehouseLotTotals(summary.lotTotalsByUnit, "dispatched"), tone: "rose", Icon: TrendingDown },
            { label: s.t("sum_remaining", "Remaining"), value: formatWarehouseLotTotals(summary.lotTotalsByUnit, "remaining"), tone: "blue", Icon: Boxes },
            { label: s.t("sum_reserved", "Reserved"), value: formatWarehouseLotTotals(summary.lotTotalsByUnit, "reserved"), tone: "amber", Icon: Boxes },
            { label: s.t("sum_available", "Available"), value: formatWarehouseLotTotals(summary.lotTotalsByUnit, "available"), tone: "indigo", Icon: Boxes },
            { label: s.tGlobal("gtj.state_in_transit", "In Transit"), value: formatWarehouseLotTotals(summary.lotTotalsByUnit, "transit"), tone: "indigo", Icon: Boxes },
            { label: s.t("col_gross_kg", "Gross (kg)"), value: fmtNullableNum(summary.grossWeightKg), tone: "slate", Icon: Boxes },
            { label: s.t("col_net_kg", "Net (kg)"), value: fmtNullableNum(summary.netWeightKg), tone: "slate", Icon: Boxes },
            { label: s.t("sum_last_movement", "Last Movement"), value: summary.lastMovement ? String(summary.lastMovement).slice(0, 10) : "—", tone: "slate", Icon: Clock },
          ].map(({ label, value, tone, Icon }) => (
            <div key={label} className={`flex items-center gap-2.5 rounded-xl border p-3 shadow-xs
              ${tone === "emerald" ? "border-emerald-200 dark:border-emerald-900/50" :
                tone === "rose" ? "border-rose-200 dark:border-rose-900/50" :
                tone === "blue" ? "border-blue-200 dark:border-blue-900/50" :
                tone === "amber" ? "border-amber-200 dark:border-amber-900/50" :
                tone === "indigo" ? "border-indigo-200 dark:border-indigo-900/50" :
                "border-slate-200 dark:border-slate-800"}
              bg-white dark:bg-slate-900`}>
              <span className={`flex h-8 w-8 items-center justify-center rounded-lg
                ${tone === "emerald" ? "bg-emerald-100 dark:bg-emerald-900/40" :
                  tone === "rose" ? "bg-rose-100 dark:bg-rose-900/40" :
                  tone === "blue" ? "bg-blue-100 dark:bg-blue-900/40" :
                  tone === "amber" ? "bg-amber-100 dark:bg-amber-900/40" :
                  tone === "indigo" ? "bg-indigo-100 dark:bg-indigo-900/40" :
                  "bg-slate-100 dark:bg-slate-800"}`}>
                <Icon className={`h-3.5 w-3.5
                  ${tone === "emerald" ? "text-emerald-600 dark:text-emerald-400" :
                    tone === "rose" ? "text-rose-600 dark:text-rose-400" :
                    tone === "blue" ? "text-blue-600 dark:text-blue-400" :
                    tone === "amber" ? "text-amber-600 dark:text-amber-400" :
                    tone === "indigo" ? "text-indigo-600 dark:text-indigo-400" :
                    "text-slate-600 dark:text-slate-300"}`} />
              </span>
              <div>
                <span className="block text-[10px] font-bold uppercase text-slate-500">{label}</span>
                <span className={`font-mono text-sm font-black
                  ${tone === "emerald" ? "text-emerald-700 dark:text-emerald-400" :
                    tone === "rose" ? "text-rose-700 dark:text-rose-400" :
                    tone === "blue" ? "text-blue-700 dark:text-blue-400" :
                    tone === "amber" ? "text-amber-700 dark:text-amber-400" :
                    tone === "indigo" ? "text-indigo-700 dark:text-indigo-400" :
                    "text-slate-700 dark:text-slate-300"}`} dir="ltr">
                  {value}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-500">{s.t("filter_date_from", "From Date")}</label>
          <input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-800" />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-500">{s.t("filter_date_to", "To Date")}</label>
          <input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-800" />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-500">{s.t("filter_movement_type", "Movement Type")}</label>
          <select value={movementType} onChange={(e) => { setMovementType(e.target.value); setPage(1); }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800">
            <option value="all">{s.t("type_all_movements", "All Movements")}</option>
            <option value="STOCK_IN">{s.t("type_stock_in", "Stock IN")}</option>
            <option value="STOCK_OUT">{s.t("type_stock_out", "Stock OUT")}</option>
            <option value="WAREHOUSE_CONFIRMATION">{s.tGlobal("pjb.st_confirmed", "Confirmed")}</option>
            <option value="ADJUSTMENT">{s.t("type_adjustment", "Adjustment")}</option>
            <option value="TRANSFER">{s.t("type_transfer", "Transfer")}</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-bold text-slate-500">{s.t("filter_goods", "Goods")} / {s.tGlobal("sbr.col_purchase_bill_no", "Purchase Bill Number")}</label>
          <div className="flex gap-1">
            <input type="text" value={goodsInput} onChange={(e) => setGoodsInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { setGoods(goodsInput); setPage(1); setLotPage(1); } }}
              placeholder={s.tGlobal("sbr.col_purchase_bill_no", "Purchase Bill Number")}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800" />
            <button type="button" onClick={() => { setGoods(goodsInput); setPage(1); setLotPage(1); }}
              className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-white dark:bg-slate-600">
              <span className="text-xs font-bold">↵</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {data?.managedLots.length ? (
        <section aria-label={s.tGlobal("gtj.col_lot", "Lot")} className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 p-3 dark:border-slate-800">
            <h2 className="text-sm font-black">{s.tGlobal("gtj.col_lot", "Lot")}</h2>
            <details className="relative print:hidden">
              <summary className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded border px-2"
                aria-label={s.t("col_actions", "Actions")}>⋮</summary>
              <div className="absolute end-0 z-10 mt-2 min-w-28 rounded-lg border bg-white p-2 shadow dark:bg-slate-800">
                <button type="button" onClick={() => printScreen()} className="min-h-11 whitespace-nowrap text-xs">
                  {s.tGlobal("common.print", "Print")} / {s.tGlobal("wh.pdf", "PDF")}
                </button>
              </div>
            </details>
          </div>
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[65rem] border-collapse text-xs print:min-w-0">
              <thead className="bg-slate-50 dark:bg-slate-800">
                <tr>
                  {[
                    s.tGlobal("gtj.col_lot", "Lot"), s.tGlobal("sbr.col_purchase_bill_no", "Purchase Bill Number"),
                    s.tGlobal("gtj.col_no", "Transfer no."), s.t("col_goods", "Goods"),
                    s.tGlobal("bei.packing", "Packing"), s.tGlobal("gtj.q_received", "Received"),
                    s.t("col_stock_out", "Stock OUT"), s.t("col_remaining", "Remaining"), s.t("col_available", "Available"),
                    s.t("col_gross_kg", "Gross (kg)"), s.t("col_net_kg", "Net (kg)"),
                    s.tGlobal("sales_loading.received_date", "Actual Received Date"), s.tGlobal("gtj.col_location", "Warehouse / Location"),
                    s.tGlobal("gtj.col_status", "Status"), s.t("col_created_by", "Created By"), s.t("col_actions", "Actions"),
                  ].map((label) => <th scope="col" key={label} className="px-2 py-2 text-start">{label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-slate-700">
                {data.managedLots.map((lot) => (
                  <tr key={lot.id}>
                    <td className="px-2 py-2 font-mono" dir="ltr">{lot.lot_ref}</td>
                    <td className="px-2 py-2 font-mono" dir="ltr">{lot.purchase_bill_no || "—"}</td>
                    <td className="px-2 py-2 font-mono" dir="ltr">{lot.transfer_no || "—"}</td>
                    <td className="px-2 py-2">{lot.goods_name}</td>
                    <td className="px-2 py-2">{lot.unit_name}</td>
                    <td className="px-2 py-2" dir="ltr">{fmtNullableNum(lot.received_qty)}</td>
                    <td className="px-2 py-2" dir="ltr">{fmtNullableNum(lot.dispatched_qty)}</td>
                    <td className="px-2 py-2" dir="ltr">{fmtNullableNum(lot.remaining_qty)}</td>
                    <td className="px-2 py-2 font-bold text-emerald-700 dark:text-emerald-300" dir="ltr">{fmtNullableNum(lot.available_qty)}</td>
                    <td className="px-2 py-2" dir="ltr">{fmtNullableNum(lot.gross_kg)}</td>
                    <td className="px-2 py-2" dir="ltr">{fmtNullableNum(lot.net_kg)}</td>
                    <td className="px-2 py-2" dir="ltr">
                      {fmtBusinessDate(lot.arrival_business_date)}
                      <span className="block text-slate-500">{fmtRecordedAt(lot.arrival_at)}</span>
                    </td>
                    <td className="px-2 py-2">
                      {Number(lot.remaining_qty) > 0 ? [warehouse?.warehouse_name, ...lot.racks].filter(Boolean).join(" / ") : "—"}
                    </td>
                    <td className="px-2 py-2">
                      {lot.states.length ? lot.states.map((state) => s.tGlobal(`gtj.state_${state}`, state)).join(" / ") : s.tGlobal("gtj.q_transferred", "Transferred")}
                      {Number(lot.in_transit_qty) > 0 ? <span className="block font-mono" dir="ltr">{fmtNullableNum(lot.in_transit_qty)} {lot.unit_name}</span> : null}
                    </td>
                    <td className="px-2 py-2">{lot.created_by_name || "—"}</td>
                    <td className="px-2 py-2 print:hidden">
                      {lot.purchase_id ? <details className="relative">
                        <summary className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center"
                          aria-label={s.t("col_actions", "Actions")}>⋮</summary>
                        <Link className="absolute end-0 z-10 flex min-h-11 items-center rounded border bg-white px-3 dark:bg-slate-800"
                          href={`/dashboard/stock/warehouse-register/view?kind=bill&type=local&id=${encodeURIComponent(lot.purchase_id)}`}>
                          {s.tGlobal("common.view", "View")}
                        </Link>
                      </details> : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex min-h-11 items-center justify-end gap-2 border-t px-3 print:hidden">
            <button type="button" disabled={lotPage <= 1} onClick={() => setLotPage(lotPage - 1)} className="min-h-11 px-3 disabled:opacity-40" aria-label={s.tGlobal("pjb.prev", "Previous")}>‹</button>
            <span dir="ltr">{lotPage} / {Math.max(1, Math.ceil(data.managedLotTotal / pageSize))}</span>
            <button type="button" disabled={lotPage * pageSize >= data.managedLotTotal} onClick={() => setLotPage(lotPage + 1)} className="min-h-11 px-3 disabled:opacity-40" aria-label={s.tGlobal("pjb.next", "Next")}>›</button>
          </div>
        </section>
      ) : null}

      {/* Stock Ledger Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/80">
          <div className="flex items-center gap-2">
            <Boxes className="h-4 w-4 text-slate-600 dark:text-slate-400" />
            <h2 className="text-sm font-black text-slate-900 dark:text-white">
              {s.t("ledger_title", "Stock Ledger — Movements")}
            </h2>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
          </div>
          <span className="text-xs font-bold text-slate-500">
            {pagination?.totalRecords ?? 0} {s.t("lbl_records", "records")}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] border-collapse text-xs">
            <thead>
              <tr className="divide-x divide-slate-200 border-b border-slate-200 bg-slate-100/90 text-[11px] font-black text-slate-700 dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <th className="px-2 py-2 text-center">#</th>
                <th className="px-2 py-2 text-start">{s.tGlobal("common.date", "Date")}</th>
                <th className="px-2 py-2 text-start">{s.t("col_movement_type", "Movement")}</th>
                <th className="px-2 py-2 text-start">{s.t("col_goods", "Goods")}</th>
                <th className="px-2 py-2 text-start">{s.tGlobal("sbr.col_purchase_bill_no", "Purchase Bill Number")}</th>
                <th className="px-2 py-2 text-start">{s.t("col_reference", "Reference")}</th>
                <th className="px-2 py-2 text-end">{s.tGlobal("sbr.col_qty", "Quantity")}</th>
                <th className="bg-emerald-50/60 px-2 py-2 text-end text-emerald-900 dark:bg-emerald-950/30">{s.t("col_stock_in", "Stock IN")}</th>
                <th className="bg-rose-50/60 px-2 py-2 text-end text-rose-900 dark:bg-rose-950/30">{s.t("col_stock_out", "Stock OUT")}</th>
                <th className="px-2 py-2 text-start">{s.t("col_serials", "Serials")}</th>
                <th className="px-2 py-2 text-start">{s.t("col_created_by", "Created By")}</th>
                <th className="px-2 py-2 text-start">{s.t("col_notes", "Notes")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading && movements.length === 0 ? (
                <tr><td colSpan={12} className="p-10 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-400" /></td></tr>
              ) : movements.length === 0 ? (
                <tr><td colSpan={12} className="p-10 text-center font-medium text-slate-400">{s.t("empty_movements", "No movements found.")}</td></tr>
              ) : (
                movements.map((m, idx) => {
                  const rowNum = startIdx + idx;
                  const isIn = m.qty_direction === "in";
                  const isOut = m.qty_direction === "out";
                  const isConfirmation = m.movement_type === "WAREHOUSE_CONFIRMATION";
                  const qty = Number(m.quantity ?? 0);
                  return (
                    <tr key={m.id} className="divide-x divide-slate-200 hover:bg-slate-50/80 dark:divide-slate-800 dark:hover:bg-slate-800/40">
                      <td className="px-2 py-2 text-center font-mono text-[11px] text-slate-500">{rowNum}</td>
                      <td className="whitespace-nowrap px-2 py-2 font-mono text-[11px] text-slate-700 dark:text-slate-300" dir="ltr">
                        {fmtBusinessDate(m.movement_date)}
                        <span className="block text-slate-500">{fmtRecordedAt(m.created_at)}</span>
                      </td>
                      <td className="px-2 py-2">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${MOVEMENT_TYPE_STYLE[m.movement_type] ?? "bg-slate-100 text-slate-700"}`}>
                          {isConfirmation ? s.tGlobal("pjb.st_confirmed", "Confirmed") : m.movement_type.replace("_", " ")}
                        </span>
                      </td>
                      <td className="px-2 py-2 font-semibold text-slate-800 dark:text-slate-200">
                        {m.goods_name || "—"}
                        {m.variation_name ? <span className="ml-1 text-[10px] text-slate-400">{m.variation_name}</span> : null}
                      </td>
                      <td className="px-2 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300" dir="ltr">
                        {m.purchase_bill_no || "—"}
                      </td>
                      <td className="px-2 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300" dir="ltr">
                        {m.reference_no || "—"}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-end font-mono" dir="ltr">
                        {fmtNum(qty)}{m.unit ? ` ${m.unit}` : ""}
                      </td>
                      <td className="bg-emerald-50/35 px-2 py-2 text-end font-mono font-black text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-400" dir="ltr">
                        {isIn ? fmtNum(qty) : "—"}
                      </td>
                      <td className="bg-rose-50/35 px-2 py-2 text-end font-mono font-black text-rose-700 dark:bg-rose-950/20 dark:text-rose-400" dir="ltr">
                        {isOut ? fmtNum(qty) : "—"}
                      </td>
                      <td className="px-2 py-2 text-[10px] text-slate-500 dark:text-slate-400" dir="ltr">
                        {[m.super_admin_serial, m.country_serial, m.entry_serial].filter(Boolean).join(" / ") || "—"}
                      </td>
                      <td className="px-2 py-2 text-[11px] text-slate-600 dark:text-slate-300">
                        {m.created_by_name || "—"}
                      </td>
                      <td className="px-2 py-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {m.notes || "—"}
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
              <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); setLotPage(1); }}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
                {[25, 50, 100].map((sz) => <option key={sz} value={sz}>{sz}</option>)}
              </select>
            </label>
            <div className="flex items-center gap-1">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-slate-300 px-2.5 py-1 font-bold disabled:opacity-40 dark:border-slate-700">‹</button>
              <span className="rounded-md bg-slate-800 px-2.5 py-1 font-mono font-black text-white">{page}</span>
              <button type="button" disabled={!pagination || page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)}
                className="rounded-md border border-slate-300 px-2.5 py-1 font-bold disabled:opacity-40 dark:border-slate-700">›</button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
