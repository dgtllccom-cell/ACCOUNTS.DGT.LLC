"use client";

/**
 * Print Templates → the ERP's own invoice designs (owner 25-Dec-2026: "bring out the invoice templates we already have").
 * Every design in the invoice template registry, plus the Office Studio invoice, shown big on a sample paper so the owner
 * can check and choose what to change. Display only: nothing is saved and no ERP print is changed from here.
 */

import { useMemo, useState } from "react";
import { INVOICE_TEMPLATES } from "@/lib/reports/invoice-templates/registry";
import { OFFICE_TEMPLATE_ID } from "@/lib/reports/invoice-templates/office";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";
import { DEFAULT_TEMPLATE_FLAGS } from "@/lib/reports/invoice-templates/types";
import type { TradeDocumentInput } from "@/lib/reports/trade-documents/types";
import type { PrintCompany } from "@/lib/print-templates/types";
import { t } from "@/lib/i18n/ui";
import { useStudioWords } from "../use-studio";
import { PrintPreview } from "./print-preview";
import s from "../office-studio.module.css";

/** A sample bill on the owner's own company details; the paper carries the word SAMPLE. */
function sampleBill(company: PrintCompany | null, lang: string, goods: string): TradeDocumentInput {
  return {
    txnKind: "purchase", tradeScope: "international", lang, docType: "commercial_invoice", nameId: "commercial_invoice",
    branding: { legalName: company?.name || "Your company name", address: company?.address || "", taxNumber: company?.taxNumber || "", phone: company?.phone || "", email: company?.email || "" },
    docNo: "SAMPLE-0001", docDate: new Date().toISOString().slice(0, 10), currency: "AED",
    seller: { name: "Sample supplier", address: "Sample city" }, buyer: { name: company?.name || "Your company name", address: company?.address || "" },
    delivery: { incoterms: "CFR", paymentTerms: "Credit 30 days" },
    goods: [
      { description: `${goods} 1`, hsCode: "0713", quantity: 2160, unit: "BAGS", packages: 2160, netWeight: 108000, grossWeight: 108432, unitPrice: 10, amount: 21600, taxAmount: 0 },
      { description: `${goods} 2`, hsCode: "0802", quantity: 100, unit: "BOXES", packages: 100, netWeight: 1000, grossWeight: 1025, unitPrice: 45, amount: 4500, taxAmount: 0 },
    ],
    totals: { subTotal: 26100, taxAmount: 0, grandTotal: 26100 },
  } as unknown as TradeDocumentInput;
}

export function InvoiceDesignsGallery({ company }: { company: PrintCompany | null }) {
  const { lang, dir, w } = useStudioWords();
  const designs = useMemo(() => [
    ...INVOICE_TEMPLATES.map((d) => ({ id: d.id as string, name: t(lang, d.nameKey as never, d.nameFallback), thumb: d.thumbnail })),
    { id: OFFICE_TEMPLATE_ID, name: "Office Studio", thumb: "" },
  ], [lang]);
  const [pick, setPick] = useState(designs[0]?.id ?? OFFICE_TEMPLATE_ID);
  const html = useMemo(() => {
    try { return renderInvoiceHtml(sampleBill(company, lang, w("inv_goods")), pick, { ...DEFAULT_TEMPLATE_FLAGS, finalColumns: true }); } catch { return "<p>—</p>"; }
  }, [company, lang, pick, w]);

  return (
    <section className={s.panel} dir={dir} data-testid="invoice-designs-gallery" style={{ marginTop: 16 }}>
      <h2 style={{ margin: 0, fontSize: 15 }}>{w("inv_title")} <span className={s.quiet}>({designs.length})</span></h2>
      <p className={s.quiet} style={{ margin: 0 }}>{w("inv_hint")}</p>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(220px, 300px) 1fr", gap: 14, alignItems: "start" }}>
        <div className={s.designs} role="group" aria-label={w("inv_title")}>
          {designs.map((d, i) => (
            <button key={d.id} type="button" className={s.d} aria-pressed={pick === d.id} onClick={() => setPick(d.id)} data-testid={`invoice-design-${d.id}`}>
              {d.thumb ? <span aria-hidden="true" style={{ display: "block", width: "100%" }} dangerouslySetInnerHTML={{ __html: d.thumb }} /> : <span aria-hidden="true" style={{ display: "block", height: 60 }} />}
              <span dir="ltr">{i + 1}.</span> {d.name}
            </button>
          ))}
        </div>
        <div className={s.stage}>
          <div className={s.bar}><h3 style={{ margin: 0, fontSize: 14 }}>{designs.find((d) => d.id === pick)?.name}</h3><span className={s.quiet}>{w("inv_sample")}</span></div>
          <PrintPreview html={html} sheetWidthMm={210} sheetHeightMm={297} label={w("inv_title")} />
        </div>
      </div>
    </section>
  );
}
