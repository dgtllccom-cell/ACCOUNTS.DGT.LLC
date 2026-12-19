import { notFound } from "next/navigation";


export const metadata = { title: "Sales — Quotation Demo" };

// Retired (2026-10): this route rendered a quotation filled with bundled demo data (customer, items, totals).
export default function QuotationDemoPage() {
  notFound();
}
