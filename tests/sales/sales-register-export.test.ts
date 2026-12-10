// @vitest-environment node
import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  registerCsv, registerExportColumns, registerExportRows, registerXlsx, totalsByCurrency,
} from "@/lib/sales/sales-register-export";

const tr = (s: string) => s;
const rows = [
  { salesBookingOrderNumber: "LS-001", salesDate: "2026-12-01T10:00:00Z", countryName: "United Arab Emirates", branchName: "Deira",
    customerName: 'Ali "Trading", LLC', salesAccountName: "Sales AED", productName: "Almonds", quantity: 10, unit: "Bags",
    totalSalesAmount: 1500.5, currency: "AED", paid_amount: 500, remaining_amount: 1000.5, transferred: true },
  { salesBookingOrderNumber: "LS-002", bookingDate: "2026-12-02", countryName: "Pakistan", customerName: "Khan",
    goodsDescription: "Raisins", quantity: 5, unit: "Cartons", salesAmount: 20000, currency: "PKR", paid_amount: 0, remaining_amount: 20000 },
  { salesBookingOrderNumber: "LS-003", salesDate: "2026-12-03", currency: "AED", totalSalesAmount: 99.5, paid_amount: 99.5, remaining_amount: 0 },
];
const isTransferred = (r: any) => Boolean(r.transferred);

describe("sales register export", () => {
  const columns = registerExportColumns(tr);
  const out = registerExportRows(rows, isTransferred, tr);

  it("maps every record with status, date and amounts", () => {
    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({ no: 1, billNo: "LS-001", date: "2026-12-01", goods: "Almonds", amount: 1500.5, status: "Transferred" });
    expect(out[1]).toMatchObject({ date: "2026-12-02", goods: "Raisins", amount: 20000, status: "Awaiting Transfer" });
  });

  it("never mixes currencies in totals", () => {
    expect(totalsByCurrency(out)).toEqual([
      { currency: "AED", bills: 2, amount: 1600, paid: 599.5, remaining: 1000.5 },
      { currency: "PKR", bills: 1, amount: 20000, paid: 0, remaining: 20000 },
    ]);
  });

  it("totals paid and remaining in the accounting currency, not the sales currency", () => {
    const mixed = registerExportRows([
      { currency: "USD", balanceCurrency: "AED", totalSalesAmount: 100, paid_amount: 67.3, remaining_amount: 300 },
    ], isTransferred, tr);
    expect(totalsByCurrency(mixed)).toEqual([
      { currency: "USD", bills: 1, amount: 100, paid: 0, remaining: 0 },
      { currency: "AED", bills: 0, amount: 0, paid: 67.3, remaining: 300 },
    ]);
  });

  it("writes a CSV that Excel opens with quoting and a BOM", () => {
    const csv = registerCsv(columns, out);
    expect(csv.startsWith("﻿#,Bill No,")).toBe(true);
    expect(csv).toContain('"Ali ""Trading"", LLC"');
    expect(csv.split("\r\n")).toHaveLength(4);
  });

  it("builds a real .xlsx with header, rows and per-currency totals", async () => {
    const blob = await registerXlsx({ title: "Local Sales", sheetName: "Local Sales", columns, rows: out, totalsLabel: "Total" });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob.arrayBuffer());
    const ws = wb.getWorksheet("Local Sales")!;
    expect(ws.getCell(1, 1).value).toBe("Local Sales");
    expect(ws.getRow(2).getCell(2).value).toBe("Bill No");
    expect(ws.getRow(3).getCell(2).value).toBe("LS-001");
    const totalRows: string[] = [];
    ws.eachRow((row) => { const v = String(row.getCell(2).value ?? ""); if (v.startsWith("Total (")) totalRows.push(v); });
    expect(totalRows).toEqual(["Total (AED)", "Total (PKR)"]);
  });
});
