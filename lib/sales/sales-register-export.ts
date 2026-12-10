/**
 * Sales Booking / Local Sales register — one column set for Print, PDF, Excel and CSV.
 * Labels arrive already translated (caller passes `tr`); values are business data and stay as saved.
 * Amounts are never summed across currencies: totals are reported per currency.
 */

export type RegisterExportColumn = {
  key: string;
  label: string;
  align?: "left" | "center" | "right";
  format?: "date" | "number" | "currency";
  width?: string;
};

export type RegisterExportRow = Record<string, string | number>;

const num = (v: unknown) => {
  const n = Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export function registerExportColumns(tr: (label: string) => string): RegisterExportColumn[] {
  return [
    { key: "no", label: "#", align: "center", width: "3%" },
    { key: "billNo", label: tr("Bill No"), width: "9%" },
    { key: "date", label: tr("Date"), format: "date", width: "7%" },
    { key: "country", label: tr("Country"), width: "7%" },
    { key: "branch", label: tr("Branch"), width: "9%" },
    { key: "customer", label: tr("Customer"), width: "11%" },
    { key: "salesAccount", label: tr("Sales Account"), width: "10%" },
    { key: "goods", label: tr("Goods"), width: "10%" },
    { key: "qty", label: tr("Qty"), align: "right", format: "number", width: "5%" },
    { key: "unit", label: tr("Unit"), align: "center", width: "4%" },
    { key: "currency", label: tr("Currency"), align: "center", width: "4%" },
    { key: "amount", label: tr("Sales Amount"), align: "right", format: "currency", width: "8%" },
    { key: "balanceCurrency", label: tr("Final Currency"), align: "center", width: "4%" },
    { key: "paid", label: tr("Paid"), align: "right", format: "currency", width: "6%" },
    { key: "remaining", label: tr("Remaining"), align: "right", format: "currency", width: "6%" },
    { key: "status", label: tr("Status"), align: "center", width: "6%" },
  ];
}

export function registerExportRows(
  rows: any[],
  isTransferred: (row: any) => boolean,
  tr: (label: string) => string,
): RegisterExportRow[] {
  return rows.map((r, i) => ({
    no: i + 1,
    billNo: text(r.salesBookingOrderNumber || r.sales_order_no),
    date: text(r.salesDate || r.bookingDate || r.createdAt).slice(0, 10),
    country: text(r.countryName),
    branch: text(r.branchName),
    customer: text(r.customerName),
    salesAccount: text(r.salesAccountName),
    goods: text(r.productName || r.goodsDescription),
    qty: num(r.quantity),
    unit: text(r.unit),
    currency: text(r.currency),
    amount: num(r.totalSalesAmount ?? r.salesAmount),
    balanceCurrency: text(r.balanceCurrency || r.currency),
    paid: num(r.paid_amount),
    remaining: num(r.remaining_amount),
    status: isTransferred(r) ? tr("Transferred") : tr("Awaiting Transfer"),
  }));
}

/** Per-currency totals (never mixes currencies). Paid / remaining belong to the balance currency. */
export function totalsByCurrency(rows: RegisterExportRow[]) {
  const map = new Map<string, { amount: number; paid: number; remaining: number; bills: number }>();
  const bucket = (cur: string) => {
    const t = map.get(cur) ?? { amount: 0, paid: 0, remaining: 0, bills: 0 };
    map.set(cur, t);
    return t;
  };
  for (const r of rows) {
    const cur = String(r.currency || "—");
    const sales = bucket(cur);
    sales.amount += Number(r.amount) || 0;
    sales.bills += 1;
    const balance = bucket(String(r.balanceCurrency || cur));
    balance.paid += Number(r.paid) || 0;
    balance.remaining += Number(r.remaining) || 0;
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  return [...map.entries()].map(([currency, t]) => ({
    currency, bills: t.bills, amount: round(t.amount), paid: round(t.paid), remaining: round(t.remaining),
  }));
}

export function registerCsv(columns: RegisterExportColumn[], rows: RegisterExportRow[]): string {
  const cell = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map((c) => cell(c.label)).join(","), ...rows.map((r) => columns.map((c) => cell(r[c.key])).join(","))];
  // BOM so Excel opens Urdu / Arabic / Farsi / Pashto labels correctly.
  return "﻿" + lines.join("\r\n");
}

/** Real .xlsx workbook (exceljs, loaded only when the user exports). */
export async function registerXlsx(opts: {
  title: string; sheetName: string; columns: RegisterExportColumn[]; rows: RegisterExportRow[];
  rtl?: boolean; totalsLabel: string;
}): Promise<Blob> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const ws = wb.addWorksheet(opts.sheetName.slice(0, 31) || "Register", { views: [{ state: "frozen", ySplit: 2, rightToLeft: Boolean(opts.rtl) }] });
  ws.mergeCells(1, 1, 1, opts.columns.length);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = opts.title;
  titleCell.font = { bold: true, size: 14 };
  const header = ws.getRow(2);
  opts.columns.forEach((c, i) => {
    const cell = header.getCell(i + 1);
    cell.value = c.label;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF92400E" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });
  for (const r of opts.rows) {
    const row = ws.addRow(opts.columns.map((c) => r[c.key]));
    opts.columns.forEach((c, i) => {
      if (c.format === "currency") row.getCell(i + 1).numFmt = "#,##0.00";
      else if (c.format === "number") row.getCell(i + 1).numFmt = "#,##0.###";
    });
  }
  const totals = totalsByCurrency(opts.rows);
  if (totals.length) {
    ws.addRow([]);
    const col = (key: string) => opts.columns.findIndex((c) => c.key === key) + 1;
    for (const t of totals) {
      const row = ws.addRow([]);
      row.getCell(col("billNo") || 2).value = `${opts.totalsLabel} (${t.currency})`;
      row.getCell(col("currency")).value = t.currency;
      row.getCell(col("amount")).value = t.amount;
      row.getCell(col("paid")).value = t.paid;
      row.getCell(col("remaining")).value = t.remaining;
      for (const k of ["amount", "paid", "remaining"]) row.getCell(col(k)).numFmt = "#,##0.00";
      row.font = { bold: true };
    }
  }
  opts.columns.forEach((c, i) => {
    const longest = Math.max(String(c.label).length, ...opts.rows.map((r) => String(r[c.key] ?? "").length));
    ws.getColumn(i + 1).width = Math.min(40, Math.max(6, longest + 2));
  });
  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
