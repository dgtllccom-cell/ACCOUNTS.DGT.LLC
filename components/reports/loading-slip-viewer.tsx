"use client";
import { CurrencyName } from "@/components/i18n/currency-name";
import React, { useState } from "react";
import { Download, Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Th } from "@/components/ui/translated-th";
import { t } from "@/lib/i18n/ui";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";

export type LoadingSlipData = {
  // Header
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  companyEmail: string;
  companyWebsite: string;
  companyLogoUrl?: string | null;
  
  // Invoice Info
  invoiceNo: string;
  invoiceDate: string;
  referenceNo: string;
  referenceDate: string;
  
  // Parties
  exporterName: string;
  exporterAddress: string;
  consigneeName: string;
  consigneeAddress: string;
  notifyParty: string;
  
  // Shipment Info
  originCountry: string;
  destinationCountry: string;
  portOfLoading: string;
  portOfDischarge: string;
  finalDestination: string;
  containerNo: string;
  vesselFlightNo: string;
  
  // Items
  items: Array<{
    srNo: number;
    description: string;
    hsCode: string;
    rate: number;
    quantity: number;
    units: string;
    amount: number;
    netWeight?: number;
    grossWeight?: number;
  }>;
  
  // Summary
  totalQuantity: number;
  totalNetWeight: number;
  totalGrossWeight: number;
  totalAmount: number;
  currency: string;
  amountInWords: string;
  
  // Footer
  remarks: string;

  // Optional multi-container & tracking metadata (Bill of Loading / Tracking Slip)
  blNo?: string;
  loadingNo?: string;
  loadingDate?: string;
  arrivalDate?: string;
  containers?: Array<{
    no: number;
    containerNo: string;
    seal: string;
    size: string;
    qty: number;
    unit: string;
    grossKg: number;
    netKg: number;
  }>;
};

type LoadingSlipViewerProps = {
  data: LoadingSlipData;
  onClose: () => void;
  initialCustomerUpdate?: boolean;
};

export function LoadingSlipViewer({ data, onClose, initialCustomerUpdate = false }: LoadingSlipViewerProps) {
  const lang = useActiveLanguage();
  const [isPrinting, setIsPrinting] = useState(false);
  const [customerUpdate, setCustomerUpdate] = useState(initialCustomerUpdate);

  const handlePrint = () => {
    setIsPrinting(true);
    setTimeout(() => {
      window.print();
      setIsPrinting(false);
    }, 100);
  };

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-slate-500/80 backdrop-blur-sm">
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          body * { visibility: hidden; }
          .print-area, .print-area * { visibility: visible; }
          .print-area {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 0;
            box-shadow: none !important;
            background: white !important;
          }
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
          .no-print { display: none !important; }
          table { page-break-inside: auto; }
          tr { page-break-inside: avoid; page-break-after: auto; }
          thead { display: table-header-group; }
          tfoot { display: table-footer-group; }
        }
      ` }} />

      {/* Toolbar */}
      <div className="no-print border-b bg-white px-4 py-3 flex items-center justify-between shadow-sm shrink-0 h-14">
        <div className="flex items-center gap-4">
          <h2 className="text-sm font-bold text-slate-800">{t(lang, "pdfui.lsv_print_loading_slip", "Print Loading Slip")}</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="lsv-customer-update-toggle"
            onClick={() => setCustomerUpdate((v) => !v)}
            className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${
              customerUpdate
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            {t(lang, "psj.btn_customer_update", "Customer Update (Hide Supplier)")}
          </button>
          <Button variant="outline" size="sm" onClick={handlePrint}>
            <Printer className="h-4 w-4 mr-2" />
            {t(lang, "report.builder_print", "Print")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Download className="h-4 w-4 mr-2" />
            {t(lang, "pdfui.crv_save_as_pdf", "Save as PDF")}
          </Button>
          <div className="w-px h-4 bg-slate-200 mx-1"></div>
          <Button variant="ghost" size="icon" onClick={onClose} className="h-8 w-8 text-slate-500">
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Preview Area — must NOT carry `no-print`: it wraps `.print-area`, and
          `display:none` on this ancestor would hide the slip from the print output
          (an ancestor's display:none wins over a descendant's visibility:visible).
          The print CSS already hides this wrapper via `body * { visibility:hidden }`,
          so the grey preview background never prints anyway. */}
      <div className="flex-1 overflow-auto bg-slate-200 p-8 flex justify-center">
        {/* A4 Container */}
        <div 
          className="print-area bg-white shadow-xl flex flex-col mx-auto text-sm border-2 border-black"
          style={{ width: "210mm", minHeight: "297mm", padding: "0" }}
        >
          {/* Top Title */}
          <div className="flex justify-between items-start border-b-2 border-black p-4">
            <div className="flex gap-4">
              <div className="w-16 h-16 bg-[#0b1f3c] text-white flex items-center justify-center font-bold rounded overflow-hidden">
                {data.companyLogoUrl ? (
                  <img src={data.companyLogoUrl} alt={data.companyName || t(lang, "acct.brand_short", "Digital Dock ERP")} className="h-full w-full object-contain" />
                ) : (
                  t(lang, "pdfui.lsv_logo_placeholder", "LOGO")
                )}
              </div>
              <div>
                <h1 className="text-xl font-black text-slate-900 uppercase">{data.companyName}</h1>
                <p className="text-xs text-slate-700 w-64">{data.companyAddress}</p>
              </div>
            </div>
            <div className="text-right pt-2">
              <h2 className="text-2xl font-black uppercase tracking-widest text-[#0b1f3c]">{t(lang, "pdfui.lsv_commercial_invoice", "Commercial Invoice")}</h2>
            </div>
          </div>

          <table className="w-full h-full flex-1 border-collapse" style={{ tableLayout: 'fixed' }}>
            <thead className="border-b-2 border-black">
              <tr>
                <td colSpan={10} className="p-0 border-b-2 border-black">
                  <div className="grid grid-cols-2">
                    {/* Left Side Parties: Supplier (omitted in Customer Update mode), Buyer (Consignee), Notify Party */}
                    <div className="border-r-2 border-black">
                      {!customerUpdate && (
                        <div className="border-b-2 border-black p-2 min-h-[85px]" data-testid="lsv-supplier-block">
                          <div className="font-bold text-xs uppercase mb-1">{t(lang, "plrf.exporter", "Exporter / Shipper")}</div>
                          <div className="font-semibold">{data.exporterName}</div>
                          <div className="text-xs">{data.exporterAddress}</div>
                        </div>
                      )}
                      <div className="border-b-2 border-black p-2 min-h-[85px]">
                        <div className="font-bold text-xs uppercase mb-1">{t(lang, "pdfui.lsv_consignee", "Consignee")}</div>
                        <div className="font-semibold">{data.consigneeName}</div>
                        <div className="text-xs">{data.consigneeAddress}</div>
                      </div>
                      <div className="p-2 min-h-[70px]">
                        <div className="font-bold text-xs uppercase mb-1">{t(lang, "plrf.notify_party", "Notify Party")}</div>
                        <div className="font-semibold">{data.notifyParty || t(lang, "pdfui.lsv_same_as_consignee", "SAME AS CONSIGNEE")}</div>
                      </div>
                    </div>

                    {/* Right Side Info */}
                    <div>
                      <div className="grid grid-cols-2 border-b-2 border-black">
                        <div className="border-r-2 border-black p-2 min-h-[45px]">
                          <div className="font-bold text-xs uppercase">{t(lang, "pdfui.lsv_invoice_no", "Invoice No.")}</div>
                          <div className="font-semibold">{data.invoiceNo}</div>
                        </div>
                        <div className="p-2 min-h-[45px]">
                          <div className="font-bold text-xs uppercase">{t(lang, "bdash.col_date", "Date")}</div>
                          <div className="font-semibold">{data.invoiceDate}</div>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 border-b-2 border-black">
                        <div className="border-r-2 border-black p-2 min-h-[45px]">
                          <div className="font-bold text-xs uppercase">{t(lang, "acct.reference_no", "Reference No.")}</div>
                          <div className="font-semibold">{data.referenceNo}</div>
                        </div>
                        <div className="p-2 min-h-[45px]">
                          <div className="font-bold text-xs uppercase">{t(lang, "pdfui.lsv_ref_date", "Ref Date")}</div>
                          <div className="font-semibold">{data.referenceDate}</div>
                        </div>
                      </div>
                      
                      <div className="grid grid-cols-2 border-b-2 border-black">
                        <div className="border-r-2 border-black p-2 min-h-[45px]">
                          <div className="font-bold text-xs uppercase">{t(lang, "il.origin", "Country of Origin")}</div>
                          <div className="font-semibold">{data.originCountry}</div>
                        </div>
                        <div className="p-2 min-h-[45px]">
                          <div className="font-bold text-xs uppercase">{t(lang, "pdfui.lsv_country_of_destination", "Country of Destination")}</div>
                          <div className="font-semibold">{data.destinationCountry}</div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 border-b-2 border-black">
                        <div className="border-r-2 border-black p-2 min-h-[45px]">
                          <div className="font-bold text-xs uppercase">{t(lang, "pdfui.lsv_port_of_loading", "Port of Loading")}</div>
                          <div className="font-semibold">{data.portOfLoading}</div>
                        </div>
                        <div className="p-2 min-h-[45px]">
                          <div className="font-bold text-xs uppercase">{t(lang, "pdfui.lsv_port_of_discharge", "Port of Discharge")}</div>
                          <div className="font-semibold">{data.portOfDischarge}</div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2">
                        <div className="border-r-2 border-black p-2 min-h-[45px]">
                          <div className="font-bold text-xs uppercase">{t(lang, "pdfui.lsv_final_destination", "Final Destination")}</div>
                          <div className="font-semibold">{data.finalDestination}</div>
                        </div>
                        <div className="p-2 min-h-[45px]">
                          <div className="font-bold text-xs uppercase">{t(lang, "pdfui.lsv_container_flight_no", "Container / Flight No.")}</div>
                          <div className="font-semibold">
                            {[data.blNo && data.blNo !== "—" ? `B/L ${data.blNo}` : "", data.containerNo, data.vesselFlightNo]
                              .filter(Boolean)
                              .join(" / ")}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                  {data.containers && data.containers.length > 0 && (
                    <div className="border-t-2 border-black p-2" data-testid="lsv-containers-table">
                      <div className="font-bold text-xs uppercase mb-1">
                        {t(lang, "psj.lss_containers", "Containers")} ({data.containers.length})
                        {data.loadingDate && data.loadingDate !== "—" ? ` · ${data.loadingDate}` : ""}
                        {data.arrivalDate && data.arrivalDate !== "—" ? ` → ${data.arrivalDate}` : ""}
                      </div>
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 font-bold">
                            <th className="border border-black px-2 py-1 text-left w-10">#</th>
                            <th className="border border-black px-2 py-1 text-left">{t(lang, "psj.lss_col_container", "Container")}</th>
                            <th className="border border-black px-2 py-1 text-left">{t(lang, "psj.lss_col_seal", "Seal")}</th>
                            <th className="border border-black px-2 py-1 text-left">{t(lang, "psj.col_size", "Size")}</th>
                            <th className="border border-black px-2 py-1 text-right">{t(lang, "psj.lbl_qty", "Qty")}</th>
                            <th className="border border-black px-2 py-1 text-right">{t(lang, "psj.lbl_gross_wt_kg", "Gross Wt (Kg)")}</th>
                            <th className="border border-black px-2 py-1 text-right">{t(lang, "psj.lbl_net_wt_kg", "Net Wt (Kg)")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.containers.map((c, idx) => (
                            <tr key={`${c.containerNo}-${idx}`}>
                              <td className="border border-black px-2 py-1 font-mono">{c.no || idx + 1}</td>
                              <td className="border border-black px-2 py-1 font-mono font-semibold">{c.containerNo}</td>
                              <td className="border border-black px-2 py-1 font-mono">{c.seal}</td>
                              <td className="border border-black px-2 py-1">{c.size}</td>
                              <td className="border border-black px-2 py-1 text-right font-mono font-semibold">
                                {c.qty.toLocaleString()} {c.unit}
                              </td>
                              <td className="border border-black px-2 py-1 text-right font-mono">{c.grossKg.toLocaleString()}</td>
                              <td className="border border-black px-2 py-1 text-right font-mono">{c.netKg.toLocaleString()}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </td>
              </tr>
              {/* Table Headers */}
              <tr className="bg-slate-50 text-xs font-bold uppercase text-center">
                <Th className="border-r-2 border-black p-2 w-10">Sr.</Th>
                <Th className="border-r-2 border-black p-2 w-[25%] text-left">Description of Goods</Th>
                <Th className="border-r-2 border-black p-2 w-20">HS Code</Th>
                <Th className="border-r-2 border-black p-2 w-20">Rate</Th>
                <Th className="border-r-2 border-black p-2 w-20">Qty</Th>
                <Th className="border-r-2 border-black p-2 w-16">Unit</Th>
                <Th className="border-r-2 border-black p-2 w-20">Net Wt</Th>
                <Th className="border-r-2 border-black p-2 w-20">Gross Wt</Th>
                <Th className="p-2 w-24">Amount</Th>
              </tr>
            </thead>

            {/* Table Body */}
            <tbody>
              {data.items.map((item, idx) => (
                <tr key={idx} className="text-center align-top h-auto">
                  <td className="border-r-2 border-black p-2">{item.srNo}</td>
                  <td className="border-r-2 border-black p-2 text-left font-semibold">{item.description}</td>
                  <td className="border-r-2 border-black p-2">{item.hsCode}</td>
                  <td className="border-r-2 border-black p-2">{item.rate.toLocaleString()}</td>
                  <td className="border-r-2 border-black p-2">{item.quantity}</td>
                  <td className="border-r-2 border-black p-2">{item.units}</td>
                  <td className="border-r-2 border-black p-2">{item.netWeight ? item.netWeight.toLocaleString() : "-"}</td>
                  <td className="border-r-2 border-black p-2">{item.grossWeight ? item.grossWeight.toLocaleString() : "-"}</td>
                  <td className="p-2 font-semibold">
                    {item.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              ))}
              {/* Filler row to push footer down if items are few */}
              <tr className="h-full">
                <td className="border-r-2 border-black"></td>
                <td className="border-r-2 border-black"></td>
                <td className="border-r-2 border-black"></td>
                <td className="border-r-2 border-black"></td>
                <td className="border-r-2 border-black"></td>
                <td className="border-r-2 border-black"></td>
                <td className="border-r-2 border-black"></td>
                <td className="border-r-2 border-black"></td>
                <td></td>
              </tr>
            </tbody>

            {/* Table Footer */}
            <tfoot className="border-t-2 border-black font-semibold text-sm">
              <tr className="bg-slate-50 text-center">
                <td colSpan={4} className="border-r-2 border-black p-2 text-right">{t(lang, "pdfui.lsv_total", "TOTAL")}</td>
                <td className="border-r-2 border-black p-2">{data.totalQuantity}</td>
                <td className="border-r-2 border-black p-2"></td>
                <td className="border-r-2 border-black p-2">{data.totalNetWeight ? data.totalNetWeight.toLocaleString() : "-"}</td>
                <td className="border-r-2 border-black p-2">{data.totalGrossWeight ? data.totalGrossWeight.toLocaleString() : "-"}</td>
                <td className="p-2">{data.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
              </tr>
              <tr>
                <td colSpan={9} className="border-t-2 border-black p-0">
                  <div className="flex">
                    <div className="w-2/3 border-r-2 border-black p-3 space-y-4">
                      <div>
                        <span className="font-bold text-xs uppercase">{t(lang, "pdfui.lsv_amount_in_words_colon", "Amount in Words:")}</span>
                        <div className="font-semibold mt-1">
                          {data.amountInWords} <CurrencyName code={data.currency} /> ONLY
                        </div>
                      </div>
                      <div>
                        <span className="font-bold text-xs uppercase">{t(lang, "pdfui.lsv_remarks_declaration_colon", "Remarks / Declaration:")}</span>
                        <div className="text-xs mt-1">
                          {data.remarks || "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct."}
                        </div>
                      </div>
                    </div>
                    <div className="w-1/3 p-3 flex flex-col justify-between">
                      <div className="font-bold text-xs uppercase text-right">For {data.companyName}</div>
                      <div className="mt-16 text-right font-bold text-xs border-t border-black w-48 ml-auto pt-1">
                        {t(lang, "purchase.authorized_signatory_label", "Authorized Signatory")}
                      </div>
                    </div>
                  </div>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
