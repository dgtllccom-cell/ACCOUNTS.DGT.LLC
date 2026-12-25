"use client";

/**
 * Read-only stock availability lookup for CRM / Sales users. Reuses the real,
 * already-scoped /api/erp/inventory/balances endpoint (GET only — no Stock
 * In/Out affordances rendered here at all, so there is no UI path for a
 * CRM/Sales user to alter inventory, only to see it).
 */
import { DemoTopBar } from "@/components/design/demo-kit";
import { useCallback, useEffect, useState } from "react";
import { PackageSearch, Search } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiGet } from "@/lib/api/client";
import { Th } from "@/components/ui/translated-th";

type Row = Record<string, any>;

export function CrmStockAvailability({ lang }: { lang?: string }) {
  const s = useErpScreen("cstock", lang);
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ lang: s.lang, limit: "100" });
      if (q.trim()) params.set("q", q.trim());
      const res = await apiGet<{ balances: Row[] }>(`/api/erp/inventory/balances?${params.toString()}`);
      setRows(res.balances ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setRows([]);
    }
  }, [q, s.lang]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 250);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <section dir={s.dir} className="space-y-4" data-testid="cstock-view">
      <DemoTopBar
        icon={<PackageSearch />}
        title={s.t("title", "Stock Availability")}
        search={q}
        onSearch={setQ}
        searchPlaceholder={s.t("search_ph", "Search goods name or CHS code...")}
        below={<span className="text-[11px] font-semibold text-indigo-100">{s.t("subtitle", "Real available quantity, read-only. To receive, issue or adjust stock, use the Inventory module.")}</span>}
      />

      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60">
            <tr>
              <Th className="px-3 py-2.5 font-bold">{s.t("th_goods", "Goods")}</Th>
              <Th className="px-3 py-2.5 font-bold">{s.t("th_warehouse", "Warehouse")}</Th>
              <Th className="px-3 py-2.5 font-bold">{s.t("th_country", "Country")}</Th>
              <Th className="px-3 py-2.5 text-right font-bold">{s.t("th_available", "Available")}</Th>
            </tr>
          </thead>
          <tbody>
            {rows === null ? (
              <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-400">{s.t("loading", "Loading...")}</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-400">{s.t("empty", "No matching stock found.")}</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 dark:border-slate-800">
                <td className="px-3 py-2 font-semibold text-slate-800 dark:text-slate-200">{r.goods_name || "—"}<span className="ms-1 font-mono text-[11px] text-slate-400">{r.chs_code}</span></td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{r.warehouse_name || "—"}</td>
                <td className="px-3 py-2 text-slate-500">{r.country_name || "—"}</td>
                <td className="px-3 py-2 text-right font-bold text-emerald-700 dark:text-emerald-300">{Number(r.quantity_available || 0).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
