"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowRight, Banknote, Globe, ListChecks, RefreshCcw } from "lucide-react";
import { DemoListBar, DemoTablePanel, DemoTopBar, demoGhostBtn } from "@/components/design/demo-kit";
import { DemoStatCards } from "@/features/trade-stock/demo-stats";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { JournalPrintButton } from "@/components/reports/journal-print-button";
import { Th } from "@/components/ui/translated-th";

function buildTt(lang: string) {
  return (key: string, fb: string) => t((lang || "en") as any, key as any, fb);
}

type ReportRow = {
  purchase_order_id: string;
  purchase_order_no: string;
  purchase_contract_no?: string | null;
  currency_code?: string | null;
  order_total?: string | number | null;
  advance_paid?: string | number | null;
  remaining_due?: string | number | null;
  payment_status?: string | null;
  source_country_name?: string | null;
  source_branch_name?: string | null;
  dest_country_name?: string | null;
  dest_branch_name?: string | null;
  goods_name?: string | null;
};

function money(value: unknown, currency?: string | null) {
  const amount = Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${amount} ${currency}` : amount;
}

const STATUS_LABEL_KEYS: Record<string, [string, string]> = {
  pending: ["ctimeline.status_pending", "Pending"],
  partial: ["ctimeline.status_partial", "Partial"],
  unpaid: ["ctimeline.status_unpaid", "Unpaid"],
  paid: ["ctimeline.status_paid", "Paid"],
  completed: ["ctimeline.status_completed", "Completed"]
};
function renderStatus(tt: (k: string, f: string) => string, status: string | null | undefined) {
  const key = STATUS_LABEL_KEYS[String(status || "pending").trim().toLowerCase()];
  return key ? tt(key[0], key[1]) : String(status || "pending").replace(/_/g, " ");
}

export function CountryTransferRegisterView() {
  const activeLang = useActiveLanguage();
  const tt = buildTt(activeLang);
  const isRtl = ["ur", "ar", "fa", "ps"].includes(activeLang || "en");

  const [orders, setOrders] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");

  async function load() {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: "500", lang: activeLang || "en" });
      const res = await fetch(`/api/erp/purchases/country-purchase-reports?${params.toString()}`, { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      const list: ReportRow[] = Array.isArray(body?.data?.rows) ? body.data.rows : [];
      setOrders(list);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLang]);

  const filtered = useMemo(() => {
    if (!query.trim()) return orders;
    const q = query.trim().toLowerCase();
    return orders.filter((o) =>
      [o.purchase_order_no, o.purchase_contract_no, o.goods_name]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [orders, query]);

  const totalTransferValue = filtered.reduce((sum, o) => sum + Number(o.order_total || 0), 0);

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="space-y-4">
      <DemoTopBar
        title={tt("ctransfer.title", "Country Transfer Register")}
        icon={<Globe />}
        search={query}
        onSearch={setQuery}
        searchPlaceholder={tt("ctransfer.search", "Search PO / goods / supplier...")}
        below={<p className="m-0 text-xs font-medium text-indigo-100">{tt("ctransfer.subtitle", "Purchase orders scoped for transfer from a source country/branch to a destination country/branch.")}</p>}
      >
          <button
            onClick={() => void load()}
            className={demoGhostBtn}
          >
            <RefreshCcw className="h-3.5 w-3.5" /> {tt("common.refresh", "Refresh")}
          </button>
          <JournalPrintButton
            title={tt("ctransfer.title", "Country Transfer Register")}
            columns={[
              { key: "purchase_order_no", label: tt("ctransfer.bill_no", "Bill / PO No."), align: "center" },
              { key: "purchase_contract_no", label: tt("purchase.contract_no_label", "Contract No"), align: "center" },
              { key: (r) => `${(r as any).source_country_name ?? ""} / ${(r as any).source_branch_name ?? ""}`, label: tt("ctransfer.source", "Source Country / Branch") },
              { key: (r) => `${(r as any).dest_country_name ?? ""} / ${(r as any).dest_branch_name ?? ""}`, label: tt("ctransfer.destination", "Destination Country / Branch") },
              { key: "goods_name", label: tt("ctransfer.goods", "Goods") },
              { key: "currency_code", label: tt("common.currency", "Currency"), align: "center" },
              { key: "order_total", label: tt("ctransfer.amount", "Purchase Amount"), align: "right", format: "number" },
              { key: "advance_paid", label: tt("ctransfer.advance", "Advance"), align: "right", format: "number" },
              { key: "remaining_due", label: tt("ctransfer.remaining", "Remaining"), align: "right", format: "number" },
              { key: "payment_status", label: tt("common.status", "Status"), align: "center", format: "status" },
            ]}
            rows={filtered as unknown as Record<string, unknown>[]}
            orientation="landscape"
          />
      </DemoTopBar>

      <DemoStatCards items={[
        { label: tt("ctransfer.total_transfers", "Total Country Transfers"), value: filtered.length, icon: <ListChecks /> },
        { label: tt("ctransfer.total_value", "Total Transfer Value"), value: money(totalTransferValue), icon: <Banknote /> },
        { label: tt("common.status", "Status"), value: loading ? tt("common.loading", "Loading...") : tt("common.active", "Active"), icon: <Activity />, text: true },
      ]} />

      <DemoTablePanel>
      <DemoListBar title={tt("ctransfer.title", "Country Transfer Register")} count={filtered.length} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1100px] text-xs">
          <thead className="bg-slate-50 dark:bg-slate-900">
            <tr className="text-start text-[11px] font-black uppercase tracking-wider text-slate-500">
              <Th className="px-3 py-2 text-start">{tt("ctransfer.bill_no", "Bill / PO No.")}</Th>
              <Th className="px-3 py-2 text-start">{tt("ctransfer.source", "Source Country / Branch")}</Th>
              <Th className="px-3 py-2 text-start"></Th>
              <Th className="px-3 py-2 text-start">{tt("ctransfer.destination", "Destination Country / Branch")}</Th>
              <Th className="px-3 py-2 text-start">{tt("ctransfer.goods", "Goods")}</Th>
              <Th className="px-3 py-2 text-end">{tt("ctransfer.amount", "Purchase Amount")}</Th>
              <Th className="px-3 py-2 text-end">{tt("ctransfer.advance", "Advance")}</Th>
              <Th className="px-3 py-2 text-end">{tt("ctransfer.remaining", "Remaining")}</Th>
              <Th className="px-3 py-2 text-start">{tt("common.status", "Status")}</Th>
              <Th className="px-3 py-2 text-start">{tt("common.actions", "Actions")}</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.length === 0 && !loading && (
              <tr>
                <td colSpan={10} className="px-3 py-8 text-center text-slate-400">
                  {tt("ctransfer.empty", "No Country Transfer purchase orders found. Create a Country Purchase with a destination country/branch to see it here.")}
                </td>
              </tr>
            )}
            {filtered.map((o) => (
              <tr key={o.purchase_order_id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                <td className="px-3 py-2 font-mono font-bold text-indigo-700 dark:text-indigo-300">
                  {o.purchase_order_no}
                  {o.purchase_contract_no ? <div className="text-slate-400">{o.purchase_contract_no}</div> : null}
                </td>
                <td className="px-3 py-2 font-semibold text-slate-700 dark:text-slate-200">
                  {o.source_country_name || "-"}
                  <div className="text-slate-400">{o.source_branch_name || ""}</div>
                </td>
                <td className="px-3 py-2"><ArrowRight className="h-3.5 w-3.5 text-indigo-500" /></td>
                <td className="px-3 py-2 font-semibold text-emerald-700 dark:text-emerald-300">
                  {o.dest_country_name || "-"}
                  <div className="text-slate-400">{o.dest_branch_name || ""}</div>
                </td>
                <td className="px-3 py-2 text-slate-700 dark:text-slate-200">{o.goods_name || "-"}</td>
                <td className="px-3 py-2 text-end font-mono font-bold">{money(o.order_total, o.currency_code)}</td>
                <td className="px-3 py-2 text-end font-mono text-emerald-700 dark:text-emerald-300">{money(o.advance_paid, o.currency_code)}</td>
                <td className="px-3 py-2 text-end font-mono text-amber-700 dark:text-amber-300">{money(o.remaining_due, o.currency_code)}</td>
                <td className="px-3 py-2">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300 whitespace-nowrap">
                    {renderStatus(tt, o.payment_status)}
                  </span>
                </td>
                <td className="px-3 py-2">
                  <a
                    href={`/dashboard/purchase/country-purchase-timeline/${o.purchase_order_id}`}
                    className="text-[11px] font-bold text-indigo-600 hover:underline"
                  >
                    {tt("ctransfer.view_loading", "View Loading / Transport")}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </DemoTablePanel>
    </div>
  );
}
