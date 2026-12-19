"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Warehouse, X } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api/client";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";

export type TransferToWarehouseSource = {
  sourceType: "purchase_loading" | "local_purchase" | "purchase_journal";
  sourceId: string;
  purchaseOrderId?: string | null;
  localPurchaseId?: string | null;
  purchaseBillNo: string;
  blNo?: string;
  containerNo?: string;
  goodsId?: string | null;
  goodsName: string;
  quantity: number;
  unit: string;
  grossWeightKg?: number | null;
  netWeightKg?: number | null;
};

export type WarehouseTransferFormValues = {
  warehouseId: string;
  countryId: string | null;
  countryBranchId: string | null;
  cityBranchId: string | null;
  warehouseAccountNo: string;
  dispatchDate: string;
  expectedReceivingDate: string;
  notes?: string;
};

type ScopedWarehouseOption = {
  warehouse_id: string;
  warehouse_name: string;
  account_no: string;
  country_id: string | null;
  country_name: string;
  country_branch_id: string | null;
  main_branch_name: string;
  city_branch_id: string | null;
  city_branch_name: string;
};

export function TransferToWarehouseModal({
  open,
  source,
  onClose,
  onSubmitted,
  customSubmit,
}: {
  open: boolean;
  source: TransferToWarehouseSource | null;
  onClose: () => void;
  onSubmitted?: () => void;
  customSubmit?: (values: WarehouseTransferFormValues) => Promise<void>;
}) {
  const s = useErpScreen("war");
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const [warehouses, setWarehouses] = useState<ScopedWarehouseOption[]>([]);
  const [loadingWarehouses, setLoadingWarehouses] = useState(false);
  const [countryId, setCountryId] = useState("");
  const [branchKey, setBranchKey] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [dispatchDate, setDispatchDate] = useState(today);
  const [expectedReceivingDate, setExpectedReceivingDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDispatchDate(today);
    setExpectedReceivingDate(today);
    setNotes("");
    setLoadingWarehouses(true);
    void apiGet<{ rows: ScopedWarehouseOption[] }>("/api/erp/stock/warehouse-account-register?limit=200")
      .then((res) => {
        const list = Array.isArray(res?.rows) ? res.rows : [];
        setWarehouses(list);
        if (list.length > 0) {
          const first = list[0];
          setCountryId(first.country_id || "");
          setBranchKey(first.city_branch_id || first.country_branch_id || "");
          setWarehouseId(first.warehouse_id);
        }
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : s.t("err_load_wh", "Failed to load warehouses"));
      })
      .finally(() => setLoadingWarehouses(false));
  }, [open, today]);

  const countries = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of warehouses) {
      if (w.country_id && w.country_name) map.set(w.country_id, w.country_name);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [warehouses]);

  const branches = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of warehouses) {
      if (countryId && w.country_id !== countryId) continue;
      const key = w.city_branch_id || w.country_branch_id || "";
      const label = w.city_branch_name || w.main_branch_name || "";
      if (key && label) map.set(key, label);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [warehouses, countryId]);

  const filteredWarehouses = useMemo(() => {
    return warehouses.filter((w) => {
      if (countryId && w.country_id !== countryId) return false;
      if (branchKey && (w.city_branch_id || w.country_branch_id || "") !== branchKey) return false;
      return true;
    });
  }, [warehouses, countryId, branchKey]);

  const selectedWarehouse = useMemo(
    () => warehouses.find((w) => w.warehouse_id === warehouseId) ?? null,
    [warehouses, warehouseId],
  );

  if (!open || !source) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWarehouse) {
      setError(s.t("err_select_wh", "Please select a warehouse."));
      return;
    }
    if (expectedReceivingDate < dispatchDate) {
      setError(s.t("err_invalid_dates", "Expected receiving date cannot be before dispatch date."));
      return;
    }

    const values: WarehouseTransferFormValues = {
      warehouseId: selectedWarehouse.warehouse_id,
      countryId: selectedWarehouse.country_id,
      countryBranchId: selectedWarehouse.country_branch_id,
      cityBranchId: selectedWarehouse.city_branch_id,
      warehouseAccountNo: selectedWarehouse.account_no || "",
      dispatchDate,
      expectedReceivingDate,
      notes: notes.trim() || undefined,
    };

    setSubmitting(true);
    setError(null);
    try {
      if (customSubmit) {
        await customSubmit(values);
      } else {
        await apiPost("/api/erp/stock/warehouse-account-register/inbound", {
          action: "dispatch",
          sourceType: source.sourceType,
          sourceId: source.sourceId,
          purchaseOrderId: source.purchaseOrderId ?? null,
          localPurchaseId: source.localPurchaseId ?? null,
          warehouseId: values.warehouseId,
          countryId: values.countryId,
          countryBranchId: values.countryBranchId,
          cityBranchId: values.cityBranchId,
          warehouseAccountNo: values.warehouseAccountNo,
          dispatchDate: values.dispatchDate,
          expectedReceivingDate: values.expectedReceivingDate,
          purchaseBillNo: source.purchaseBillNo,
          blNo: source.blNo || "",
          containerNo: source.containerNo || "",
          goodsId: source.goodsId ?? null,
          goodsName: source.goodsName,
          quantity: source.quantity,
          unit: source.unit || "UNIT",
          grossWeightKg: source.grossWeightKg ?? null,
          netWeightKg: source.netWeightKg ?? null,
          notes: values.notes ?? null,
        });
      }
      onSubmitted?.();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : s.t("err_transfer_wh", "Failed to transfer to warehouse"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div dir={s.dir} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
              <Warehouse className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                {s.t("transfer_wh_title", "Transfer Goods to Warehouse")}
              </h3>
              <p className="text-[11px] text-slate-500">
                {s.t("transfer_wh_sub", "Posts to Pending Inbound in the selected Warehouse Account Register until receipt is confirmed")}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Auto-retrieved original purchase & loading snapshot */}
        <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/60">
          <div className="mb-2 text-[10px] font-black uppercase tracking-wider text-slate-500">
            {s.t("auto_retrieved_snapshot", "Auto-Retrieved Purchase & Loading Details")}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div>
              <span className="text-slate-500">{s.t("col_purchase_bill", "Purchase Bill")}: </span>
              <strong className="font-mono" dir="ltr">{source.purchaseBillNo || "—"}</strong>
            </div>
            <div>
              <span className="text-slate-500">{s.t("col_bl_no", "B/L No.")}: </span>
              <strong className="font-mono" dir="ltr">{source.blNo || "—"}</strong>
            </div>
            <div>
              <span className="text-slate-500">{s.t("col_container", "Container")}: </span>
              <strong className="font-mono" dir="ltr">{source.containerNo || "—"}</strong>
            </div>
            <div>
              <span className="text-slate-500">{s.t("col_goods", "Goods")}: </span>
              <strong>{source.goodsName || "—"}</strong>
            </div>
            <div>
              <span className="text-slate-500">{s.t("col_qty", "Quantity")}: </span>
              <strong className="font-mono" dir="ltr">{source.quantity.toLocaleString("en-US")} {source.unit}</strong>
            </div>
            <div>
              <span className="text-slate-500">{s.t("col_weights", "Gross / Net")}: </span>
              <strong className="font-mono" dir="ltr">
                {source.grossWeightKg != null ? source.grossWeightKg.toLocaleString("en-US") : "—"} /{" "}
                {source.netWeightKg != null ? source.netWeightKg.toLocaleString("en-US") : "—"} kg
              </strong>
            </div>
          </div>
        </div>

        {loadingWarehouses ? (
          <div className="flex items-center justify-center py-8 text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {s.t("col_country", "Country")} *
              </label>
              <select
                value={countryId}
                onChange={(e) => {
                  const nextCountry = e.target.value;
                  setCountryId(nextCountry);
                  const match = warehouses.find((w) => !nextCountry || w.country_id === nextCountry);
                  setBranchKey(match ? (match.city_branch_id || match.country_branch_id || "") : "");
                  setWarehouseId(match ? match.warehouse_id : "");
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">{s.t("all_countries", "All Countries")}</option>
                {countries.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {s.t("col_branch", "Branch")} *
              </label>
              <select
                value={branchKey}
                onChange={(e) => {
                  const nextBranch = e.target.value;
                  setBranchKey(nextBranch);
                  const match = warehouses.find(
                    (w) => (!countryId || w.country_id === countryId) && (!nextBranch || (w.city_branch_id || w.country_branch_id || "") === nextBranch),
                  );
                  setWarehouseId(match ? match.warehouse_id : "");
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">{s.t("all_branches", "All Branches")}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {s.t("col_warehouse_name", "Warehouse Name")} *
              </label>
              <select
                required
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">{s.t("select_warehouse", "Select Warehouse")}</option>
                {filteredWarehouses.map((w) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {s.t("col_account_no", "Warehouse Account Number")}
              </label>
              <input
                type="text"
                readOnly
                value={selectedWarehouse?.account_no || "—"}
                dir="ltr"
                className="w-full rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 font-mono text-xs font-bold text-indigo-900 dark:border-indigo-900/50 dark:bg-indigo-950/30 dark:text-indigo-200"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {s.t("col_dispatch_date", "Dispatch Date")} *
              </label>
              <input
                type="date"
                required
                value={dispatchDate}
                onChange={(e) => setDispatchDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {s.t("col_expected_arrival", "Expected Receiving Date")} *
              </label>
              <input
                type="date"
                required
                min={dispatchDate}
                value={expectedReceivingDate}
                onChange={(e) => setExpectedReceivingDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {s.t("lbl_transfer_notes", "Transfer Notes (Optional)")}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
          >
            {s.t("btn_cancel", "Cancel")}
          </button>
          <button
            type="submit"
            disabled={submitting || loadingWarehouses || !selectedWarehouse}
            className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-black text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {submitting ? s.t("saving", "Saving...") : s.t("btn_dispatch_to_wh", "Dispatch to Warehouse")}
          </button>
        </div>
      </form>
    </div>
  );
}
