"use client";

import { useEffect, useState } from "react";
import { Inbox } from "lucide-react";
import { Facts } from "@/features/clearing-agent/components/paper-view";
import { apiGet } from "@/lib/api/client";
import { t } from "@/lib/i18n/ui";

/** What the business side asked for, above the order the agent enters for it. He writes the order himself; nothing is filled in for him. */
export function BusinessRequestNote({ lang, id }: { lang: string; id: string }) {
  const tt = (k: string, f: string) => t(lang as never, `dintake.${k}` as never, f), [h, setH] = useState<Record<string, any> | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => { let live = true; apiGet<{ handover: Record<string, any> }>(`/api/erp/handovers/${id}`).then((d) => { if (live) setH(d.handover); }).catch(() => { if (live) setFailed(true); }); return () => { live = false; }; }, [id]);
  const p = h?.shared_payload ?? {}, goods = (Array.isArray(p.goods) ? p.goods : []).map((g: Record<string, any>) => [g.description || g.goodsName, [g.quantity, g.unit].filter(Boolean).join(" ")].filter(Boolean).join(", ")).join("; ");
  return (
    <section data-testid="business-request" className="mb-3 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-xs text-slate-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-white">
      <h2 className="m-0 mb-3 flex items-center gap-2 text-[13px] font-bold"><Inbox className="h-4 w-4 text-blue-700 dark:text-blue-300" />{tt("hi_from_business", "Request from Business")}{h && <span dir="ltr" className="font-mono">{h.handover_no}</span>}</h2>
      {failed ? <p className="m-0">{tt("hi_not_read", "The request could not be read.")}</p> : <div className="[&_dl]:grid [&_dl]:gap-x-6 [&_dl]:gap-y-3 [&_dl]:space-y-0 sm:[&_dl]:grid-cols-2 lg:[&_dl]:grid-cols-4"><Facts rows={[
        [tt("hi_supplier", "Shipper / Supplier"), p.supplierName || p.shipperName || p.exporterName], [tt("hi_consignee", "Consignee / Importer"), p.consigneeName || p.importerName || p.customerName],
        [tt("hi_pol", "Port of Loading"), [p.portOfLoading || p.loadingPort, p.loadingCountry].filter(Boolean).join(", ")], [tt("hi_pod", "Port of Discharge"), [p.portOfDischarge || p.receivedPort, p.receivedCountry].filter(Boolean).join(", ")],
        [tt("hi_goods", "Cargo"), goods || p.cargoDescription], [tt("hi_containers", "Containers"), (h?.container_numbers ?? []).join(", ")], [tt("hi_bl", "B/L Reference"), h?.bl_reference], [tt("hi_vessel", "Vessel"), p.vesselName], [tt("hi_contract", "Contract Reference"), h?.contract_reference], [tt("hi_incoterm", "Delivery Terms"), p.deliveryTerms || p.incoterms]]} /></div>}
    </section>
  );
}
