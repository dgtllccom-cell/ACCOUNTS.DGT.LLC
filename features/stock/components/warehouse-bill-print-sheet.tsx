"use client";

import type { ReactNode } from "react";
import type { BillDetail } from "@/lib/stock/register-detail";

/**
 * A4 print sheet of one purchase bill in the Warehouse Stock Register.
 * Top: four cards (Bill / Purchase / Sales / Loading & Receiving). Then the goods table,
 * the loaded + received entries, and the sales. Portrait stacks the cards 2 x 2; landscape puts them in one row.
 * Every value comes from the bill detail already on the page (real rows only); empty values print as a dash.
 */
export type PrintOrientation = "portrait" | "landscape";

const fmt = (n: number | null | undefined, digits = 3) =>
  n === null || n === undefined || Number.isNaN(n) ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: digits });
const money = (n: number | null | undefined) =>
  n === null || n === undefined || Number.isNaN(n) ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const DASH = "—";

function completeTotal(values: Array<number | null | undefined>) {
  return values.length && values.every((value) => typeof value === "number" && Number.isFinite(value))
    ? values.reduce<number>((sum, value) => sum + (value ?? 0), 0)
    : null;
}

function groupTotals<T>(rows: T[], key: (row: T) => string, amount: (row: T) => number | null,
  format: (value: number | null) => string = fmt) {
  const groups = new Map<string, Array<number | null>>();
  for (const row of rows) {
    const unit = key(row).trim();
    if (!unit || unit === DASH) continue;
    const values = groups.get(unit) ?? [];
    values.push(amount(row));
    groups.set(unit, values);
  }
  return Array.from(groups, ([unit, values]) => {
    const sum = completeTotal(values);
    return sum === null ? null : `${format(sum)} ${unit}`;
  }).filter((value) => value !== null).join(" / ") || DASH;
}

function Card({ title, tone, rows }: { title: string; tone: string; rows: Array<[string, ReactNode]> }) {
  return (
    <section className="wbp-card" style={{ borderTopColor: tone }}>
      <h3 style={{ color: tone }}>{title}</h3>
      <dl>
        {rows.map(([k, v], i) => (
          <div key={i} className="wbp-kv">
            <dt>{k}</dt>
            <dd>{v === null || v === undefined || v === "" ? "—" : v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Table({ title, head, rows, foot, right = [], landscapeOnly = [] }: { title: string; head: string[]; rows: ReactNode[][]; foot?: ReactNode[]; right?: number[]; landscapeOnly?: number[] }) {
  const cls = (i: number) => [right.includes(i) ? "r" : "", landscapeOnly.includes(i) ? "lo" : ""].filter(Boolean).join(" ");
  return (
    <section className="wbp-block">
      <h3>{title}</h3>
      <table>
        <thead>
          <tr>{head.map((h, i) => <th key={i} className={cls(i)}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={head.length - landscapeOnly.length} className="empty">—</td></tr>
          ) : (
            rows.map((r, i) => (
              <tr key={i}>{r.map((c, j) => <td key={j} className={cls(j)}>{c}</td>)}</tr>
            ))
          )}
        </tbody>
        {foot && rows.length > 0 ? (
          <tfoot>
            <tr>{foot.map((c, j) => <td key={j} className={cls(j)}>{c}</td>)}</tr>
          </tfoot>
        ) : null}
      </table>
    </section>
  );
}

export const WAREHOUSE_PRINT_CSS = `
.wbp-sheet { font-family: "Inter","Segoe UI",system-ui,sans-serif; color:#0f172a; background:#fff; font-size:10px; line-height:1.35; }
.wbp-sheet.portrait { width: 194mm; }
.wbp-sheet.landscape { width: 281mm; }
.wbp-head { display:flex; justify-content:space-between; align-items:flex-end; gap:10px; border-bottom:2.5px solid #134e4a; padding-bottom:6px; margin-bottom:8px; }
.wbp-head h1 { font-size:15px; font-weight:900; letter-spacing:.02em; margin:0; color:#134e4a; }
.wbp-head .sub { color:#475569; font-size:10px; margin-top:2px; }
.wbp-head .ref { text-align:end; font-size:10px; }
.wbp-head .ref b { display:block; font-family:ui-monospace,Consolas,monospace; font-size:13px; color:#0f172a; }
.wbp-cards { display:grid; gap:6px; margin-bottom:8px; }
.wbp-sheet.portrait .wbp-cards { grid-template-columns: 1fr 1fr; }
.wbp-sheet.landscape .wbp-cards { grid-template-columns: repeat(4, 1fr); }
.wbp-card { border:1px solid #cbd5e1; border-top:3px solid #134e4a; border-radius:6px; padding:5px 7px; break-inside:avoid; }
.wbp-card h3 { font-size:9.5px; font-weight:900; text-transform:uppercase; letter-spacing:.05em; margin:0 0 3px; }
.wbp-card dl { margin:0; }
.wbp-kv { display:grid; grid-template-columns: 44% 1fr; gap:4px; padding:1.5px 0; border-bottom:1px dotted #e2e8f0; }
.wbp-kv:last-child { border-bottom:0; }
.wbp-kv dt { color:#64748b; font-size:8.5px; font-weight:700; text-transform:uppercase; }
.wbp-kv dd { margin:0; font-weight:700; text-align:end; word-break:break-word; }
.wbp-block { margin-bottom:8px; break-inside:auto; }
.wbp-block h3 { font-size:9.5px; font-weight:900; text-transform:uppercase; letter-spacing:.05em; color:#fff; background:#134e4a; padding:3px 7px; margin:0; border-radius:4px 4px 0 0; }
.wbp-block table { width:100%; border-collapse:collapse; table-layout:auto; }
.wbp-block th { background:#f1f5f9; font-size:8px; font-weight:800; text-transform:uppercase; text-align:start; padding:3px 4px; border:1px solid #cbd5e1; }
.wbp-block td { padding:3px 4px; border:1px solid #e2e8f0; vertical-align:top; overflow-wrap:anywhere; word-break:normal; }
.wbp-sheet.portrait .wbp-block th { font-size:7.2px; padding:2px 3px; }
.wbp-sheet.portrait .wbp-block td { font-size:8.4px; padding:2px 3px; }
.wbp-sheet.portrait .lo { display:none; }
.wbp-block .nw { white-space:nowrap; }
.wbp-block tr { break-inside:avoid; }
.wbp-block thead { display:table-header-group; }
.wbp-block tfoot td { font-weight:900; background:#f8fafc; border-top:1.5px solid #134e4a; }
.wbp-block .r { text-align:end; white-space:nowrap; }
.wbp-block tfoot .r { white-space:normal; }
.wbp-block .empty { text-align:center; color:#94a3b8; }
.wbp-tag { white-space:nowrap; display:inline-block; border-radius:3px; padding:0 4px; font-size:8px; font-weight:800; }
.wbp-tag.load { background:#fef3c7; color:#92400e; } .wbp-tag.recv { background:#dcfce7; color:#166534; }
.wbp-sign { display:grid; grid-template-columns:repeat(3,1fr); gap:18px; margin-top:22px; text-align:center; font-size:9px; color:#475569; break-inside:avoid; }
.wbp-sign div { border-top:1px solid #64748b; padding-top:3px; }
.wbp-foot { margin-top:8px; font-size:8px; color:#94a3b8; display:flex; justify-content:space-between; }
`;

export function WarehouseBillPrintSheet({
  detail, orientation, t, printedBy,
}: {
  detail: BillDetail;
  orientation: PrintOrientation;
  t: (label: string) => string;
  printedBy?: string;
}) {
  const sales = detail.sales ?? [];
  const liveSales = sales.filter((s) => !/cancel|void|reject/i.test(s.status));
  const salesAmounts = groupTotals(liveSales, (sale) => sale.currency, (sale) => sale.amount, money);
  const customers = Array.from(new Set(liveSales.map((s) => s.customer).filter((c) => c && c !== "—")));
  const lastLoad = [...detail.loads].map((l) => l.loadingDate).filter((d) => d && d !== "—").sort().pop() ?? "—";
  const lastSale = [...sales].map((s) => s.date).filter((d) => d && d !== "—").sort().pop() ?? "—";
  const firstLoad = detail.loads[0];
  const q = (amount: "original" | "loaded" | "transferred" | "sold" | "remaining") =>
    (detail.quantityGroups ?? []).filter((group) => group.unit && group.unit !== DASH && group[amount] !== null)
      .map((group) => `${fmt(group[amount])} ${group.unit}`).join(" / ") || DASH;
  const shortage = (detail.quantityGroups ?? []).filter((group) => (group.shortage ?? 0) > 0)
    .map((group) => [fmt(group.shortage ?? null), group.unit].filter(Boolean).join(" ")).join(" / ");
  const printedAt = new Date().toLocaleString("en-GB", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

  const movementRows: ReactNode[][] = [
    ...detail.loads.map((l) => [
      <span key="k" className="wbp-tag load">{t("LOADING")}</span>, l.loadingNo, <span key="d" className="nw">{l.loadingDate}</span>, l.goodsName, fmt(l.qty), <span key="u" className="nw">{l.unit || "—"}</span>, fmt(l.net),
      [[l.truck, l.container].filter((x) => x && x !== "—").join(" / "), l.driver !== "—" ? l.driver : "", l.driverPhone && l.driverPhone !== "—" ? l.driverPhone : ""].filter(Boolean).join(" · ") || "—",
      [l.loadingPort, l.receivingPort].filter((x) => x && x !== "—").join(" → ") || "—", l.status,
    ]),
    ...detail.transfers.map((x) => [
      <span key="k" className="wbp-tag recv">{t(x.entryKind === "goods_transfer" ? "STOCK TRANSFER" : "RECEIVED")}</span>, x.transferNo, <span key="d" className="nw">{x.date}</span>, x.goodsName, fmt(x.qty), <span key="u" className="nw">{x.unit || "—"}</span>, "—",
      [x.truck, x.container].filter((v) => v && v !== "—").join(" / ") || x.reference, [x.destination, x.warehouse].filter((v) => v && v !== "—").join(" · ") || "—", x.status,
    ]),
  ];

  return (
    <div className={`wbp-sheet ${orientation}`} data-testid="wbp-sheet" data-orientation={orientation}>
      <div className="wbp-head">
        <div>
          <h1>{t("WAREHOUSE STOCK REGISTER")} — {t("BILL DETAILS")}</h1>
          <div className="sub">{[detail.country, detail.branch].filter((v) => v && v !== "—").join(" · ")}</div>
        </div>
        <div className="ref">
          {detail.billType === "booking" ? t("PURCHASE BOOKING") : t("LOCAL PURCHASE")}
          <b>{detail.purchaseNo}</b>
          {t("STATUS")}: {detail.status}
        </div>
      </div>

      <div className="wbp-cards">
        <Card title={t("BILL DETAILS")} tone="#134e4a" rows={[
          [t("PURCHASE NO."), detail.purchaseNo],
          [t("PURCHASE DATE"), detail.purchaseDate],
          [t("PURCHASE TYPE"), detail.billType === "booking" ? t("PURCHASE BOOKING") : t("LOCAL PURCHASE")],
          [t("MANUAL BILL NO"), detail.manualNo],
          [t("COUNTRY"), detail.country],
          [t("BRANCH"), detail.branch],
          [t("STATUS"), detail.status],
        ]} />
        <Card title={t("PURCHASE DETAILS")} tone="#1d4ed8" rows={[
          [t("SUPPLIER"), detail.supplier],
          [t("PURCHASE ACCOUNT"), detail.purchaseAccount],
          [t("SALES ACCOUNT"), detail.salesAccount],
          [t("PURCHASE CURRENCY"), detail.currency],
          [t("EXCHANGE RATE"), fmt(detail.exchangeRate, 6)],
          [t("FINAL AMOUNT"), `${money(detail.totalAmount)} ${detail.currency !== "—" ? detail.currency : ""}`.trim()],
          [t("PAYMENT TYPE"), detail.paymentType],
          [t("PAYMENT STATUS"), detail.paymentStatus],
        ]} />
        <Card title={t("SALES DETAILS")} tone="#7c3aed" rows={[
          [t("NUMBER OF SALES"), String(liveSales.length)],
          [t("CUSTOMERS"), customers.join(", ") || "—"],
          [t("SOLD QUANTITY"), q("sold")],
          [t("SALES AMOUNT"), salesAmounts],
          [t("SALE DATE"), lastSale],
          [t("STATUS"), Array.from(new Set(liveSales.map((s) => s.status))).join(", ") || "—"],
        ]} />
        <Card title={t("LOADING & RECEIVING DETAILS")} tone="#b45309" rows={[
          [t("ORIGINAL QUANTITY"), q("original")],
          [t("LOADED QUANTITY"), q("loaded")],
          [t("TRANSFERRED QUANTITY"), q("transferred")],
          [t("REMAINING BALANCE"), q("remaining")],
          ...(shortage ? [[t("SHORTAGE / DAMAGE"), shortage] as [string, string]] : []),
          [t("LAST LOADING DATE"), lastLoad],
          [t("TRUCK / CONTAINER"), firstLoad ? [firstLoad.truck, firstLoad.container].filter((x) => x && x !== "—").join(" / ") || "—" : "—"],
        ]} />
      </div>

      <Table
        title={t("GOODS NAME")}
        head={["#", t("GOODS NAME"), t("QTY"), t("UNIT"), t("GROSS WT (KG)"), t("NET WT (KG)"), t("FINAL AMOUNT"), t("PURCHASE CURRENCY")]}
        right={[2, 4, 5, 6]}
        rows={detail.goods.map((g, i) => [String(i + 1), g.goodsName, fmt(g.qty), g.unit || "—", fmt(g.gross), fmt(g.net), money(g.totalAmount), g.currency])}
        foot={["", t("TOTAL"), groupTotals(detail.goods, (goods) => goods.unit, (goods) => goods.qty), "", fmt(completeTotal(detail.goods.map((goods) => goods.gross))), fmt(completeTotal(detail.goods.map((goods) => goods.net))), groupTotals(detail.goods, (goods) => goods.currency, (goods) => goods.totalAmount, money), ""]}
      />

      <Table
        title={t("LOADED / RECEIVED ENTRIES")}
        head={[t("TYPE"), t("ENTRY NO."), t("DATE"), t("GOODS NAME"), t("QTY"), t("UNIT"), t("NET WT (KG)"), t("TRUCK / CONTAINER"), t("FROM") + " → " + t("TO"), t("STATUS")]}
        right={[4, 6]}
        landscapeOnly={[6]}
        rows={movementRows}
        foot={["", "", "", t("TOTAL"), <span key="by-stage">{t("LOADING")}: {q("loaded")}<br />{t("STOCK TRANSFER")}: {q("transferred")}</span>, "", "", "", "", ""]}
      />

      <Table
        title={t("SALES ENTRIES")}
        head={[t("SALES ORDER NO."), t("SALE DATE"), t("CUSTOMER"), t("GOODS NAME"), t("QTY"), t("UNIT"), t("NET WT (KG)"), t("AMOUNT"), t("CURRENCY"), t("STATUS"), t("PAYMENT STATUS")]}
        right={[4, 6, 7]}
        rows={sales.map((s) => [<span key="n" className="nw">{s.saleNo}</span>, <span key="d" className="nw">{s.date}</span>, s.customer, s.goodsName, fmt(s.qty), <span key="u" className="nw">{s.unit || "—"}</span>, fmt(s.net), `${money(s.amount)}${s.currency && s.currency !== "—" ? ` ${s.currency}` : ""}`, s.currency, s.status, s.paymentStatus])}
        landscapeOnly={[8, 10]}
        foot={["", "", "", t("TOTAL"), q("sold"), "", fmt(completeTotal(liveSales.map((sale) => sale.net))), salesAmounts, "", "", ""]}
      />

      <div className="wbp-sign">
        <div>{t("PREPARED BY")}{printedBy ? ` — ${printedBy}` : ""}</div>
        <div>{t("CHECKED BY")}</div>
        <div>{t("APPROVED BY")}</div>
      </div>
      <div className="wbp-foot">
        <span>{t("PRINTED ON")}: {printedAt}</span>
        <span>{detail.purchaseNo}</span>
      </div>
    </div>
  );
}
