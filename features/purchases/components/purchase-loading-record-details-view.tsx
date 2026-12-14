"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Printer, Download, MapPin, Truck, Building2, User, FileText, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErpPageActions } from "@/components/layout/erp-page-actions";
import { cn } from "@/lib/utils";
import { LoadingSlipViewer } from "@/components/reports/loading-slip-viewer";
import { createPortal } from "react-dom";
import { numberToWords } from "@/lib/utils/number-to-words";
import { PARTY_ROLES, readPartyLinks, readTransitStops } from "@/lib/purchases/loading-party-links";

import { Suspense } from "react";
import { Th } from "@/components/ui/translated-th";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";

function PurchaseLoadingRecordDetailsViewContent({ recordId }: { recordId: string }) {
  const lang = useActiveLanguage();
  const searchParams = useSearchParams();
  const shouldPrint = searchParams.get("print") === "true";

  const [record, setRecord] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [printMode, setPrintMode] = useState(false);

  useEffect(() => {
    async function fetchRecord() {
      try {
        const res = await fetch("/api/erp/purchases/loading-records");
        const json = await res.json();
        const rows = json.data?.records ?? json.data;
        const found = Array.isArray(rows) ? rows.find((r: any) => r.id === recordId) : undefined;
        setRecord(found);
      } catch (e) {
        console.error("Error fetching record:", e);
      } finally {
        setLoading(false);
      }
    }
    fetchRecord();
  }, [recordId]);

  useEffect(() => {
    if (!loading && record && shouldPrint) {
      setPrintMode(true);
    }
  }, [loading, record, shouldPrint]);

  if (loading) {
    return <div className="flex h-[400px] items-center justify-center text-muted-foreground">{t(lang, "plrd.loading_details", "Loading details…")}</div>;
  }

  if (!record) {
    return <div className="flex h-[400px] items-center justify-center text-destructive">{t(lang, "plrd.record_not_found", "Record not found.")}</div>;
  }

  const poData = (Array.isArray(record.purchase_orders) ? record.purchase_orders[0] : record.purchase_orders)?.form_data || {};
  const form = poData.form || {};
  const supplierName = form.supplierName || form.vendorName || poData.supplier?.accountName || "-";
  const goods = poData.goodsEntries || [];
  const currency = form.secondaryCurrency?.split(" ")?.[0] || form.currency || "-";
  
  let totalQuantity = 0;
  const totalNetWeight = 0;
  const totalGrossWeight = 0;
  let totalAmount = 0;

  const items = goods.map((g: any, index: number) => {
    const qty = Number(g.quantity) || 0;
    const rate = Number(g.purchasedPrice) || Number(g.unitPrice) || 0;
    const amount = Number(g.totalPrice) || (qty * rate);
    
    totalQuantity += qty;
    totalAmount += amount;
    
    return {
      srNo: index + 1,
      description: g.goodsName || g.name || "-",
      hsCode: g.chsCode || "-",
      rate: rate,
      quantity: qty,
      units: g.unit || "-",
      amount: amount,
      netWeight: Number(g.netWeight) || 0,
      grossWeight: Number(g.grossWeight) || 0
    };
  });
  
  const parties = record.report_payload?.parties ?? {};
  const loadingSlipData = {
    companyName: (record as any).country_branches?.branding_company_name || (record as any).city_branches?.branding_company_name || "",
    companyLogoUrl: (record as any).country_branches?.branding_logo_url || (record as any).city_branches?.branding_logo_url || null,
    companyAddress: (record as any).country_branches?.branding_address || (record as any).city_branches?.branding_address || "",
    companyPhone: (record as any).country_branches?.branding_phone || (record as any).city_branches?.branding_phone || "",
    companyEmail: (record as any).country_branches?.branding_email || (record as any).city_branches?.branding_email || "",
    companyWebsite: "",
    invoiceNo: record.loading_no || "LOAD-" + record.id.slice(0, 8).toUpperCase(),
    invoiceDate: new Date(record.created_at).toLocaleDateString(),
    referenceNo: record.purchase_order_no || "-",
    referenceDate: form.purchaseDate || form.bookingDate || "-",
    exporterName: parties.shipper || supplierName,
    exporterAddress: parties.shipper ? "" : form.supplierDetails || poData.accountDetail || "-",
    consigneeName: parties.consignee || (record as any).country_branches?.branding_company_name || (record as any).city_branches?.branding_company_name || "",
    consigneeAddress: parties.consignee ? "" : [record.country_branches?.name, record.city_branches?.name].filter(Boolean).join(" "),
    notifyParty: parties.notifyParty || form.notifyPartyName || "—",
    originCountry: form.loadingCountry || form.originCountry || "-",
    destinationCountry: form.receivedCountry || "-",
    portOfLoading: form.portOfLoading || "-",
    portOfDischarge: form.portOfDischarge || "-",
    finalDestination: record.receiving_location || form.receivedCountry || "-",
    containerNo: form.containerNumber || record.container_no || "-",
    vesselFlightNo: form.vesselFlightNo || "-",
    items,
    totalQuantity,
    totalNetWeight,
    totalGrossWeight,
    totalAmount,
    currency,
    amountInWords: totalAmount > 0 ? numberToWords(totalAmount) : "ZERO",
    remarks: record.remarks || form.remarks || "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct."
  };

  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="space-y-6">
      <ErpPageActions
        backLink={`/dashboard/purchase/purchase-loading-records?openRecordId=${recordId}`}
        title={tt("plr.history_title", "Loading Record Details")}
        subtitle={tt("plr.subtitle", "Comprehensive view of loading, purchase, sales, and goods.")}
      >
        <Button variant="outline" size="sm" onClick={() => setPrintMode(true)} className="print:hidden">
          <Printer className="mr-2 h-4 w-4" /> {tt("common.print", "Print")}
        </Button>
        <Button variant="outline" size="sm" className="print:hidden" onClick={() => setPrintMode(true)}>
          <Download className="mr-2 h-4 w-4" /> {tt("common.export", "Export PDF")}
        </Button>
      </ErpPageActions>

      <div className="grid gap-6 md:grid-cols-3">
        {/* Purchase & Sales Details */}
        <Card className="md:col-span-1 shadow-sm border-slate-200">
          <CardHeader className="pb-3 border-b bg-slate-50">
            <CardTitle className="text-sm font-bold flex items-center gap-2 text-primary">
              <FileText className="h-4 w-4" />
              {tt("plr.purchase_account_details", "Purchase & Sales Details")}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-3">
            <div className="flex justify-between border-b border-dashed pb-2">
              <span className="text-xs text-muted-foreground font-semibold uppercase">{tt("plr.purchase_code", "Purchase Booking No")}</span>
              <span className="text-xs font-bold">{record.purchase_order_no || "-"}</span>
            </div>
            <div className="flex justify-between border-b border-dashed pb-2">
              <span className="text-xs text-muted-foreground font-semibold uppercase">{tt("plr.loading_date", "Purchase Date")}</span>
              <span className="text-xs font-bold">{form.purchaseDate || form.bookingDate || "-"}</span>
            </div>
            <div className="flex justify-between border-b border-dashed pb-2">
              <span className="text-xs text-muted-foreground font-semibold uppercase">{tt("plr.sales_code", "Sales Order No")}</span>
              <span className="text-xs font-bold">{form.salesOrderNo || "-"}</span>
            </div>
            <div className="flex justify-between pb-2">
              <span className="text-xs text-muted-foreground font-semibold uppercase">{tt("plr.sales_account_cr", "Sales Account")}</span>
              <span className="text-xs font-bold truncate max-w-[150px]" title={form.salesAccountName || "-"}>{form.salesAccountName || "-"}</span>
            </div>
          </CardContent>
        </Card>

        {/* Branch Details */}
        <Card className="md:col-span-1 shadow-sm border-slate-200">
          <CardHeader className="pb-3 border-b bg-slate-50">
            <CardTitle className="text-sm font-bold flex items-center gap-2 text-primary">
              <Building2 className="h-4 w-4" />
              {tt("plr.branch_bill_details", "Branch Details")}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-3">
            <div className="flex justify-between border-b border-dashed pb-2">
              <span className="text-xs text-muted-foreground font-semibold uppercase">{tt("cpb.country_branch", "Country Branch")}</span>
              <span className="text-xs font-bold">{record.country_branches?.name || "-"}</span>
            </div>
            <div className="flex justify-between border-b border-dashed pb-2">
              <span className="text-xs text-muted-foreground font-semibold uppercase">{tt("common.branch", "City Branch")}</span>
              <span className="text-xs font-bold">{record.city_branches?.name || "-"}</span>
            </div>
            <div className="flex justify-between pb-2">
              <span className="text-xs text-muted-foreground font-semibold uppercase">{tt("plr.receiving_country", "Target Location")}</span>
              <span className="text-xs font-bold">{record.receiving_location || form.receivedCountry || "-"}</span>
            </div>
          </CardContent>
        </Card>

        {/* Supplier Details */}
        <Card className="md:col-span-1 shadow-sm border-slate-200">
          <CardHeader className="pb-3 border-b bg-slate-50">
            <CardTitle className="text-sm font-bold flex items-center gap-2 text-primary">
              <User className="h-4 w-4" />
              {tt("common.supplier", "Supplier / Vendor Details")}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-3">
            <div className="flex justify-between border-b border-dashed pb-2">
              <span className="text-xs text-muted-foreground font-semibold uppercase">{tt("common.supplier", "Supplier Name")}</span>
              <span className="text-xs font-bold truncate max-w-[150px]" title={supplierName}>{supplierName}</span>
            </div>
            <div className="flex justify-between border-b border-dashed pb-2">
              <span className="text-xs text-muted-foreground font-semibold uppercase">{tt("plr.account_name", "Account Detail")}</span>
              <span className="text-xs font-bold truncate max-w-[150px]" title={form.supplierDetails || poData.accountDetail || "-"}>{form.supplierDetails || poData.accountDetail || "-"}</span>
            </div>
            <div className="flex justify-between pb-2">
              <span className="text-xs text-muted-foreground font-semibold uppercase">{tt("plr.origin_country", "Origin Country")}</span>
              <span className="text-xs font-bold">{form.loadingCountry || form.originCountry || "-"}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Goods Table */}
      <Card className="shadow-sm border-slate-200">
        <CardHeader className="pb-3 border-b bg-slate-50">
          <CardTitle className="text-sm font-bold flex items-center gap-2 text-primary">
            <FileText className="h-4 w-4" />
            {tt("plr.goods_entry", "Goods Details")}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-100/50">
                <tr>
                  <Th className="px-4 py-3 text-left font-semibold text-xs text-slate-500 uppercase">{tt("plr.goods_name", "Goods Name")}</Th>
                  <Th className="px-4 py-3 text-left font-semibold text-xs text-slate-500 uppercase">{tt("plr.size_spec", "Details (Brand/Size)")}</Th>
                  <Th className="px-4 py-3 text-left font-semibold text-xs text-slate-500 uppercase">{tt("plr.qty_name", "Quantity")}</Th>
                  <Th className="px-4 py-3 text-left font-semibold text-xs text-slate-500 uppercase">{tt("plr.contract_net_weight", "Net Weight")}</Th>
                  <Th className="px-4 py-3 text-left font-semibold text-xs text-slate-500 uppercase">{tt("plr.contract_gross_weight", "Gross Weight")}</Th>
                  <Th className="px-4 py-3 text-right font-semibold text-xs text-slate-500 uppercase">{tt("plr.col_rate", "Unit Price")}</Th>
                  <Th className="px-4 py-3 text-right font-semibold text-xs text-slate-500 uppercase">{tt("plr.contract_purchase_amount", "Total Amount")}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {goods.length > 0 ? goods.map((g: any, i: number) => (
                  <tr key={i} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-medium">{g.goodsName || g.item_name || "-"}</td>
                    <td className="px-4 py-2 text-muted-foreground">{g.brand || g.size || g.item_details || "-"}</td>
                    <td className="px-4 py-2 font-mono">{g.qtyNo || g.quantity || "-"}</td>
                    <td className="px-4 py-2 font-mono">{g.netWeight || "-"}</td>
                    <td className="px-4 py-2 font-mono">{g.grossWeight || "-"}</td>
                    <td className="px-4 py-2 font-mono text-right">{g.unitPrice || g.purchaseRate || "-"}</td>
                    <td className="px-4 py-2 font-mono text-right font-semibold">{g.finalAmount || g.totalAmount || "-"} {currency}</td>
                  </tr>
                )) : (
                  <tr className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-medium">{form.itemName || "-"}</td>
                    <td className="px-4 py-2 text-muted-foreground">{form.itemDetails || "-"}</td>
                    <td className="px-4 py-2 font-mono">{form.quantity || "-"}</td>
                    <td className="px-4 py-2 font-mono">{form.netWeight || "-"}</td>
                    <td className="px-4 py-2 font-mono">{form.grossWeight || "-"}</td>
                    <td className="px-4 py-2 font-mono text-right">{form.purchaseRate || "-"}</td>
                    <td className="px-4 py-2 font-mono text-right font-semibold">{form.totalAmount || form.finalAmount || "-"} {currency}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Loading Details */}
        <Card className="shadow-sm border-slate-200">
          <CardHeader className="pb-3 border-b bg-slate-50">
            <CardTitle className="text-sm font-bold flex items-center gap-2 text-primary">
              <Truck className="h-4 w-4" />
              {tt("plr.loading_mode", "Loading & Logistics")}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="grid grid-cols-2 gap-y-4 gap-x-6">
              <div>
                <p className="text-[11px] text-muted-foreground font-semibold uppercase mb-1">{tt("plr.branch_serial", "Loading Record No")}</p>
                <p className="text-sm font-bold text-primary">{record.loading_record_no}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground font-semibold uppercase mb-1">{tt("common.status", "Status")}</p>
                <p className="text-sm font-bold capitalize">{record.loading_status || "-"}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground font-semibold uppercase mb-1">{tt("plr.container_no", "Container Number")}</p>
                <p className="text-sm font-bold">{record.container_number || "-"}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground font-semibold uppercase mb-1">{tt("plr.divide_type", "Container Type")}</p>
                <p className="text-sm font-bold">{record.container_type || "-"}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground font-semibold uppercase mb-1">{tt("plr.origin_country", "Loading Port / Country")}</p>
                <p className="text-sm font-bold">{record.loading_location || form.loadingPort || "-"} / {form.loadingCountry || "-"}</p>
              </div>
              {readTransitStops(record.report_payload).map((stop, i) => (
                <div key={`transit-${i}`} data-testid={`detail-transit-${i}`}>
                  <p className="text-[11px] text-muted-foreground font-semibold uppercase mb-1">{tt("plr.transit_stop", "Transit stop")} <bdi dir="ltr">{i + 1}</bdi></p>
                  <p className="text-sm font-bold">{stop.locationName || "-"} / {stop.countryName || "-"}{stop.date ? ` · ${stop.date}` : ""}</p>
                </div>
              ))}
              <div>
                <p className="text-[11px] text-muted-foreground font-semibold uppercase mb-1">{tt("plr.receiving_country", "Receiving Port / Country")}</p>
                <p className="text-sm font-bold">{record.receiving_location || form.receivedPort || "-"} / {form.receivedCountry || "-"}</p>
              </div>
              {PARTY_ROLES.map((role) => {
                const link = readPartyLinks(record.report_payload?.partyLinks)[role];
                const label: Record<string, [string, string]> = { notifyParty: ["plrf.notify_party", "Notify Party"], importer: ["plrf.importer_party", "Importer"], exporter: ["plrf.exporter_party", "Exporter"] };
                const legacy = role === "notifyParty" ? parties.notifyParty : role === "importer" ? parties.consignee : parties.shipper;
                if (!link && !legacy) return null;
                return (
                  <div key={role} data-testid={`detail-party-${role}`}>
                    <p className="text-[11px] text-muted-foreground font-semibold uppercase mb-1">{tt(label[role][0], label[role][1])}</p>
                    <p className="text-sm font-bold">{link?.companyName || legacy}</p>
                    {link ? <p className="text-[11px] text-muted-foreground"><bdi dir="ltr" className="font-mono">{link.accountNo}</bdi> · {link.accountName}</p> : null}
                  </div>
                );
              })}
              <div>
                <p className="text-[11px] text-muted-foreground font-semibold uppercase mb-1">{tt("plr.loading_date", "Loading Date")}</p>
                <p className="text-sm font-bold">{record.loaded_at ? new Date(record.loaded_at).toLocaleDateString() : (form.loadingDate || "-")}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground font-semibold uppercase mb-1">{tt("plr.allot_name", "Carrier Name")}</p>
                <p className="text-sm font-bold">{record.carrier_name || "-"}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Financial & Payment Details */}
        <Card className="shadow-sm border-slate-200">
          <CardHeader className="pb-3 border-b bg-emerald-50/50">
            <CardTitle className="text-sm font-bold flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              {tt("plr.purchase_account_details", "Financial & Payment Details")}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="grid grid-cols-2 gap-y-4 gap-x-6">
              <div>
                <p className="text-[11px] text-muted-foreground font-semibold uppercase mb-1">{tt("plr.contract_purchase_amount", "Total Purchase Amount")}</p>
                <p className="text-sm font-bold">{form.totalAmount || form.finalAmount || "-"} {currency}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground font-semibold uppercase mb-1">{tt("plr.price_type", "Advance Percent")}</p>
                <p className="text-sm font-bold">{form.advancePercent || "0"}%</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground font-semibold uppercase mb-1">{tt("plr.previously_loaded", "Advance Amount Paid")}</p>
                <p className="text-sm font-bold text-emerald-600">{form.advanceAmount || "0"} {currency}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground font-semibold uppercase mb-1">{tt("cpb.remaining_balance", "Remaining Balance")}</p>
                <p className="text-sm font-bold text-amber-600">{Number(form.totalAmount || form.finalAmount || 0) - Number(form.advanceAmount || 0)} {currency}</p>
              </div>
              <div className="col-span-2 pt-2 border-t border-dashed mt-2">
                <p className="text-[11px] text-muted-foreground font-semibold uppercase mb-1">{tt("common.status", "Payment / Clearing Status")}</p>
                <p className="text-sm font-semibold text-emerald-700">{tt("plr.po_items_status", "Advance Cleared / Payment Nil Completed")}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {printMode && typeof document !== "undefined" && createPortal(
        <LoadingSlipViewer
          data={loadingSlipData}
          onClose={() => setPrintMode(false)}
        />,
        document.body
      )}
    </div>
  );
}

export function PurchaseLoadingRecordDetailsView(props: { recordId: string }) {
  const lang = useActiveLanguage();
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm font-semibold text-slate-500">{t(lang, "plrd.loading_record_details", "Loading Loading Record Details…")}</div>}>
      <PurchaseLoadingRecordDetailsViewContent {...props} />
    </Suspense>
  );
}
