/**
 * Pure Warehouse Charges & Editable Invoice Template Engine (zero DB I/O).
 *
 * Implements Part B (receipt-to-loading traceability), Part C (storage box-days,
 * handling IN/OUT rates, paid vs due, idempotent WHI-YYMM-XXXX invoice numbers),
 * and Part D (editable HTML invoice template with full placeholder substitution
 * and 5-language LTR/RTL A4 formatting).
 */

export interface WarehouseRateConfig {
  currency: string;
  storageRatePerUnitMonth: number;
  goodsInRate: number;
  goodsOutRate: number;
  freeDays: number;
}

export interface WarehouseChargeMovementInput {
  id: string;
  date: string; // YYYY-MM-DD or ISO timestamp
  type: "STOCK_IN" | "STOCK_OUT";
  qty: number;
  unit?: string;
  documentNo: string;
  containerOrTruck: string;
  goodsName: string;
  lotNo?: string;
  partyName: string;
  statusLabel?: string;
  linkedReceiptId?: string | null;
}

export interface WarehousePaymentInput {
  id: string;
  date: string; // YYYY-MM-DD
  reference: string;
  billingMonth?: string; // YYYY-MM (optional; falls back to payment date's YYYY-MM)
  amount: number;
  /** line currency of the payment (the warehouse bill screen never mixes currencies) */
  currency?: string;
}

export interface MonthlyChargeBreakdown {
  month: string; // YYYY-MM
  monthLabel: string;
  currency: string;
  storageBoxDays: number;
  storageAmount: number;
  goodsInQty: number;
  goodsInAmount: number;
  goodsOutQty: number;
  goodsOutAmount: number;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  closingQty: number;
  billable: boolean;
  movements: WarehouseChargeMovementInput[];
}

export interface WarehouseChargesSummary {
  currency: string;
  currentMonth: string;
  thisMonth: MonthlyChargeBreakdown;
  earlierMonthsTotalCharged: number;
  earlierMonthsTotalPaid: number;
  earlierMonthsTotalDue: number;
  earlierMonthsLabel: string;
  allMonthsTotalCharged: number;
  allMonthsTotalPaid: number;
  allMonthsTotalDue: number;
  months: MonthlyChargeBreakdown[];
}

export interface ReceiptAllocationEntry {
  loadingId: string;
  date: string;
  wentOutIn: string;
  soldTo: string;
  document: string;
  status: string;
  qtyOut: number;
  leftAfter: number;
}

export interface ReceiptTraceability {
  receiptId: string;
  date: string;
  containerOrTruck: string;
  entryRef: string;
  goodsName: string;
  cameIn: number;
  wentOut: number;
  balance: number;
  allocations: ReceiptAllocationEntry[];
}

export interface LoadingReceiptSourceLink {
  receiptId: string;
  date: string;
  containerOrTruck: string;
  entryRef: string;
  cameIn: number;
  takenQty: number;
  leftOfReceipt: number;
}

export interface LoadingTraceability {
  loadingId: string;
  date: string;
  containerOrTruck: string;
  document: string;
  soldTo: string;
  status: string;
  qtyOut: number;
  receiptLinks: LoadingReceiptSourceLink[];
}

export const round2 = (n: number): number =>
  Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;

export const round4 = (n: number): number =>
  Math.round((Number.isFinite(n) ? n : 0) * 10000) / 10000;

function isoDateOnly(raw: string): string {
  const s = String(raw || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? new Date().toISOString().slice(0, 10) : d.toISOString().slice(0, 10);
}

function monthKeyOf(dateStr: string): string {
  return isoDateOnly(dateStr).slice(0, 7);
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split("-");
  const m = Number(mStr);
  if (!yStr || !Number.isFinite(m) || m < 1 || m > 12) return monthKey;
  return `${MONTH_NAMES[m - 1]} ${yStr}`;
}

function formatMonthShortLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split("-");
  const m = Number(mStr);
  if (!yStr || !Number.isFinite(m) || m < 1 || m > 12) return monthKey;
  return `${MONTH_SHORT[m - 1]} ${yStr}`;
}

function addDaysIso(dateIso: string, days: number): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function listMonthKeys(fromMonth: string, toMonth: string): string[] {
  const [fy, fm] = fromMonth.split("-").map(Number);
  const [ty, tm] = toMonth.split("-").map(Number);
  if (!Number.isFinite(fy) || !Number.isFinite(fm) || !Number.isFinite(ty) || !Number.isFinite(tm)) {
    return [toMonth];
  }
  const out: string[] = [];
  let y = fy;
  let m = fm;
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (out.length >= 60) break;
  }
  return out;
}

export function formatWarehouseInvoiceNo(billingMonth: string, serial: number): string {
  const [yStr = "2026", mStr = "01"] = billingMonth.split("-");
  const yy = yStr.slice(-2).padStart(2, "0");
  const mm = mStr.padStart(2, "0");
  const seq = String(Math.max(1, Math.trunc(serial))).padStart(4, "0");
  return `WHI-${yy}${mm}-${seq}`;
}

export function calculateMonthlyWarehouseCharges(input: {
  movements: WarehouseChargeMovementInput[];
  rates: WarehouseRateConfig;
  payments?: WarehousePaymentInput[];
  dateFrom?: string;
  dateTo?: string;
  currentDate?: string;
}): WarehouseChargesSummary {
  const todayIso = isoDateOnly(input.currentDate || new Date().toISOString().slice(0, 10));
  const currentMonth = monthKeyOf(todayIso);
  const currency = String(input.rates.currency || "AED").trim() || "AED";
  const storageRate = Math.max(0, Number(input.rates.storageRatePerUnitMonth || 0));
  const inRate = Math.max(0, Number(input.rates.goodsInRate || 0));
  const outRate = Math.max(0, Number(input.rates.goodsOutRate || 0));
  const freeDays = Math.max(0, Math.trunc(Number(input.rates.freeDays || 0)));

  const sorted = [...input.movements].sort((a, b) => a.date.localeCompare(b.date));
  const earliestMovMonth = sorted.length > 0 ? monthKeyOf(sorted[0].date) : currentMonth;
  const fromMonth = input.dateFrom ? monthKeyOf(input.dateFrom) : earliestMovMonth;
  const toMonth = input.dateTo ? monthKeyOf(input.dateTo) : currentMonth;
  const monthKeys = listMonthKeys(fromMonth <= toMonth ? fromMonth : toMonth, toMonth);
  if (!monthKeys.includes(currentMonth) && currentMonth >= fromMonth && currentMonth <= toMonth) {
    monthKeys.push(currentMonth);
    monthKeys.sort();
  }

  const endBoundaryIso = input.dateTo ? isoDateOnly(input.dateTo) : todayIso;
  const firstMonthStartIso = `${monthKeys[0]}-01`;

  // Pre-seed balance + active free-day lots prior to firstMonthStartIso
  let runningBalance = 0;
  const activeFreeLots: Array<{ expiryIso: string; qty: number }> = [];
  const movementsByDay = new Map<string, WarehouseChargeMovementInput[]>();
  const movementsByMonth = new Map<string, WarehouseChargeMovementInput[]>();

  for (const m of sorted) {
    const dayIso = isoDateOnly(m.date);
    const mKey = dayIso.slice(0, 7);
    const q = Math.max(0, Number(m.qty || 0));

    if (!movementsByMonth.has(mKey)) movementsByMonth.set(mKey, []);
    movementsByMonth.get(mKey)!.push(m);

    if (dayIso < firstMonthStartIso) {
      if (m.type === "STOCK_IN") {
        runningBalance = round4(runningBalance + q);
        if (freeDays > 0) {
          activeFreeLots.push({ expiryIso: addDaysIso(dayIso, freeDays), qty: q });
        }
      } else {
        runningBalance = round4(Math.max(0, runningBalance - q));
      }
    } else {
      if (!movementsByDay.has(dayIso)) movementsByDay.set(dayIso, []);
      movementsByDay.get(dayIso)!.push(m);
    }
  }

  const paymentsByMonth = new Map<string, number>();
  for (const p of input.payments ?? []) {
    const mKey = p.billingMonth && /^\d{4}-\d{2}$/.test(p.billingMonth)
      ? p.billingMonth
      : monthKeyOf(p.date);
    paymentsByMonth.set(mKey, round2((paymentsByMonth.get(mKey) ?? 0) + Math.max(0, Number(p.amount || 0))));
  }

  const months: MonthlyChargeBreakdown[] = [];

  for (const mKey of monthKeys) {
    const totalDays = daysInMonth(mKey);
    const maxDay =
      mKey === endBoundaryIso.slice(0, 7)
        ? Math.min(totalDays, Number(endBoundaryIso.slice(8, 10)))
        : mKey > endBoundaryIso.slice(0, 7)
          ? 0
          : totalDays;

    let boxDays = 0;
    let inQtyMonth = 0;
    let outQtyMonth = 0;

    for (let day = 1; day <= maxDay; day += 1) {
      const dayIso = `${mKey}-${String(day).padStart(2, "0")}`;
      const dayMoves = movementsByDay.get(dayIso) ?? [];
      for (const mv of dayMoves) {
        const q = Math.max(0, Number(mv.qty || 0));
        if (mv.type === "STOCK_IN") {
          runningBalance = round4(runningBalance + q);
          inQtyMonth = round4(inQtyMonth + q);
          if (freeDays > 0) {
            activeFreeLots.push({ expiryIso: addDaysIso(dayIso, freeDays), qty: q });
          }
        } else {
          runningBalance = round4(Math.max(0, runningBalance - q));
          outQtyMonth = round4(outQtyMonth + q);
        }
      }
      const freeToday =
        freeDays > 0
          ? activeFreeLots.reduce((sum, lot) => (dayIso < lot.expiryIso ? sum + lot.qty : sum), 0)
          : 0;
      const chargeableToday = Math.max(0, runningBalance - freeToday);
      boxDays = round4(boxDays + chargeableToday);
    }

    const storageAmount = round2(boxDays * (storageRate / 30));
    const goodsInAmount = round2(inQtyMonth * inRate);
    const goodsOutAmount = round2(outQtyMonth * outRate);
    const totalAmount = round2(storageAmount + goodsInAmount + goodsOutAmount);
    const paidAmount = round2(paymentsByMonth.get(mKey) ?? 0);
    const dueAmount = round2(Math.max(0, totalAmount - paidAmount));
    const monthMoves = movementsByMonth.get(mKey) ?? [];

    months.push({
      month: mKey,
      monthLabel: formatMonthLabel(mKey),
      currency,
      storageBoxDays: round4(boxDays),
      storageAmount,
      goodsInQty: inQtyMonth,
      goodsInAmount,
      goodsOutQty: outQtyMonth,
      goodsOutAmount,
      totalAmount,
      paidAmount,
      dueAmount,
      closingQty: runningBalance,
      billable: monthMoves.length > 0 || boxDays > 0,
      movements: monthMoves,
    });
  }

  const thisMonthRow =
    months.find((m) => m.month === currentMonth) ??
    months[months.length - 1] ?? {
      month: currentMonth,
      monthLabel: formatMonthLabel(currentMonth),
      currency,
      storageBoxDays: 0,
      storageAmount: 0,
      goodsInQty: 0,
      goodsInAmount: 0,
      goodsOutQty: 0,
      goodsOutAmount: 0,
      totalAmount: 0,
      paidAmount: 0,
      dueAmount: 0,
      closingQty: 0,
      billable: false,
      movements: [],
    };

  const earlier = months.filter((m) => m.month < thisMonthRow.month);
  const earlierMonthsTotalCharged = round2(earlier.reduce((s, m) => s + m.totalAmount, 0));
  const earlierMonthsTotalPaid = round2(earlier.reduce((s, m) => s + m.paidAmount, 0));
  const earlierMonthsTotalDue = round2(earlier.reduce((s, m) => s + m.dueAmount, 0));
  const earlierMonthsLabel =
    earlier.length > 0
      ? `${formatMonthShortLabel(earlier[0].month)} – ${formatMonthShortLabel(earlier[earlier.length - 1].month)}`
      : "";

  const allMonthsTotalCharged = round2(months.reduce((s, m) => s + m.totalAmount, 0));
  const allMonthsTotalPaid = round2(months.reduce((s, m) => s + m.paidAmount, 0));
  const allMonthsTotalDue = round2(months.reduce((s, m) => s + m.dueAmount, 0));

  return {
    currency,
    currentMonth: thisMonthRow.month,
    thisMonth: thisMonthRow,
    earlierMonthsTotalCharged,
    earlierMonthsTotalPaid,
    earlierMonthsTotalDue,
    earlierMonthsLabel,
    allMonthsTotalCharged,
    allMonthsTotalPaid,
    allMonthsTotalDue,
    months,
  };
}

/**
 * Links outgoing (STOCK_OUT) movements back to incoming (STOCK_IN) receipts.
 * Uses explicit linkedReceiptId when present; otherwise FIFO across prior STOCK_IN rows.
 */
export function computeReceiptAllocations(movements: WarehouseChargeMovementInput[]): {
  receiptsById: Map<string, ReceiptTraceability>;
  loadingsById: Map<string, LoadingTraceability>;
} {
  const chronological = [...movements].sort((a, b) => a.date.localeCompare(b.date));
  const receipts: ReceiptTraceability[] = [];
  const receiptsById = new Map<string, ReceiptTraceability>();
  const loadingsById = new Map<string, LoadingTraceability>();

  for (const m of chronological) {
    const qty = Math.max(0, Number(m.qty || 0));
    if (m.type === "STOCK_IN") {
      const rec: ReceiptTraceability = {
        receiptId: m.id,
        date: m.date,
        containerOrTruck: m.containerOrTruck || "—",
        entryRef: m.documentNo || "—",
        goodsName: m.goodsName || "—",
        cameIn: qty,
        wentOut: 0,
        balance: qty,
        allocations: [],
      };
      receipts.push(rec);
      receiptsById.set(m.id, rec);
    } else {
      const links: LoadingReceiptSourceLink[] = [];
      let remainingToAllocate = qty;

      const allocateFrom = (rec: ReceiptTraceability, take: number) => {
        if (take <= 0) return;
        rec.wentOut = round4(rec.wentOut + take);
        rec.balance = round4(Math.max(0, rec.cameIn - rec.wentOut));
        rec.allocations.push({
          loadingId: m.id,
          date: m.date,
          wentOutIn: m.containerOrTruck || "—",
          soldTo: m.partyName || "—",
          document: m.documentNo || "—",
          status: m.statusLabel || "Loaded out",
          qtyOut: take,
          leftAfter: rec.balance,
        });
        links.push({
          receiptId: rec.receiptId,
          date: rec.date,
          containerOrTruck: rec.containerOrTruck,
          entryRef: rec.entryRef,
          cameIn: rec.cameIn,
          takenQty: take,
          leftOfReceipt: rec.balance,
        });
      };

      if (m.linkedReceiptId && receiptsById.has(m.linkedReceiptId)) {
        const target = receiptsById.get(m.linkedReceiptId)!;
        const take = Math.min(remainingToAllocate, target.balance > 0 ? target.balance : remainingToAllocate);
        allocateFrom(target, take);
        remainingToAllocate = round4(Math.max(0, remainingToAllocate - take));
      }

      if (remainingToAllocate > 0) {
        for (const rec of receipts) {
          if (remainingToAllocate <= 0) break;
          if (rec.balance <= 0) continue;
          const take = Math.min(remainingToAllocate, rec.balance);
          allocateFrom(rec, take);
          remainingToAllocate = round4(Math.max(0, remainingToAllocate - take));
        }
      }

      loadingsById.set(m.id, {
        loadingId: m.id,
        date: m.date,
        containerOrTruck: m.containerOrTruck || "—",
        document: m.documentNo || "—",
        soldTo: m.partyName || "—",
        status: m.statusLabel || "Loaded out",
        qtyOut: qty,
        receiptLinks: links,
      });
    }
  }

  return { receiptsById, loadingsById };
}

export interface WarehouseInvoiceTemplateData {
  logo: string;
  warehouse_name: string;
  warehouse_full_name: string;
  warehouse_account_no: string;
  warehouse_branch: string;
  invoice_no: string;
  invoice_date: string;
  invoice_month: string;
  bill_to_name: string;
  bill_to_account: string;
  goods_name: string;
  lot_no: string;
  closing_qty: string;
  unit: string;
  currency: string;
  total: string;
  paid: string;
  amount_due: string;
  prepared_by: string;
  checked_by: string;
  keeper: string;
  lines: Array<{
    no: string;
    description: string;
    qty: string;
    rate: string;
    amount: string;
  }>;
  movements: Array<{
    date: string;
    movement: string;
    document: string;
    vehicle: string;
    qty: string;
  }>;
}

export const WAREHOUSE_INVOICE_PLACEHOLDERS = [
  "{{logo}}",
  "{{warehouse_name}}",
  "{{warehouse_full_name}}",
  "{{warehouse_account_no}}",
  "{{warehouse_branch}}",
  "{{invoice_no}}",
  "{{invoice_date}}",
  "{{invoice_month}}",
  "{{bill_to_name}}",
  "{{bill_to_account}}",
  "{{goods_name}}",
  "{{lot_no}}",
  "{{closing_qty}}",
  "{{unit}}",
  "{{#lines}} {{no}} {{description}} {{qty}} {{rate}} {{amount}} {{/lines}}",
  "{{currency}}",
  "{{total}}",
  "{{paid}}",
  "{{amount_due}}",
  "{{#movements}} {{date}} {{movement}} {{document}} {{vehicle}} {{qty}} {{/movements}}",
  "{{prepared_by}}",
  "{{checked_by}}",
  "{{keeper}}",
] as const;

export const DEFAULT_WAREHOUSE_INVOICE_TEMPLATE = `<!DOCTYPE html>
<html lang="{{lang}}" dir="{{dir}}">
<head>
<meta charset="utf-8" />
<title>Warehouse Charges Invoice — {{invoice_no}}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; color: #0f172a; background: #fff; font-size: 11px; line-height: 1.45; }
  .sheet { max-width: 794px; margin: 0 auto; padding: 18px 20px; border: 1px solid #cbd5e1; border-radius: 8px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid #0f172a; padding-bottom: 12px; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .logo-box { width: 58px; height: 42px; display: flex; align-items: center; justify-content: center; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; font-weight: 800; color: #64748b; font-size: 10px; }
  .logo-box img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .wh-name { font-size: 15px; font-weight: 800; color: #0f172a; }
  .wh-sub { font-size: 10px; color: #475569; margin-top: 2px; }
  .inv-title { text-align: end; }
  .inv-title h1 { margin: 0; font-size: 17px; font-weight: 900; letter-spacing: 0.04em; color: #0f172a; }
  .inv-meta { margin-top: 4px; font-size: 10px; color: #475569; }
  .inv-no { font-family: ui-monospace, monospace; font-weight: 800; font-size: 12px; color: #1d4ed8; }
  .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; }
  .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 9px 11px; background: #f8fafc; }
  .box-lbl { font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; margin-bottom: 3px; }
  .box-main { font-size: 12px; font-weight: 800; color: #0f172a; }
  .box-sub { font-size: 10px; color: #475569; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  th { background: #1e293b; color: #fff; font-size: 10px; font-weight: 800; padding: 6px 8px; text-align: start; border: 1px solid #1e293b; }
  td { padding: 6px 8px; border: 1px solid #cbd5e1; vertical-align: middle; }
  .num { text-align: end; font-family: ui-monospace, monospace; font-variant-numeric: tabular-nums; }
  .ltr { direction: ltr; unicode-bidi: isolate; }
  .totals-row td { font-weight: 800; background: #f8fafc; }
  .due-row td { font-weight: 900; font-size: 12px; background: #eff6ff; color: #1e3a8a; }
  .sec-title { margin-top: 14px; font-size: 11px; font-weight: 800; color: #0f172a; }
  .sigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; margin-top: 28px; padding-top: 8px; }
  .sig { border-top: 1px solid #94a3b8; padding-top: 5px; text-align: center; font-size: 10px; color: #475569; }
  .sig strong { display: block; color: #0f172a; font-size: 10.5px; margin-bottom: 2px; }
  @media print {
    body { margin: 0; }
    .sheet { border: none; border-radius: 0; padding: 0; max-width: none; }
  }
</style>
</head>
<body>
  <div class="sheet">
    <div class="top">
      <div class="brand">
        <div class="logo-box">{{logo}}</div>
        <div>
          <div class="wh-name">{{warehouse_name}}</div>
          <div class="wh-sub">{{warehouse_full_name}}</div>
          <div class="wh-sub"><span class="ltr">{{warehouse_account_no}}</span> · {{warehouse_branch}}</div>
        </div>
      </div>
      <div class="inv-title">
        <h1>WAREHOUSE CHARGES INVOICE</h1>
        <div class="inv-no ltr">{{invoice_no}}</div>
        <div class="inv-meta">Month: <span class="ltr">{{invoice_month}}</span></div>
        <div class="inv-meta">Date: <span class="ltr">{{invoice_date}}</span></div>
      </div>
    </div>

    <div class="parties">
      <div class="box">
        <div class="box-lbl">BILL TO (OWNER OF THE GOODS)</div>
        <div class="box-main">{{bill_to_name}}</div>
        <div class="box-sub ltr">{{bill_to_account}}</div>
      </div>
      <div class="box">
        <div class="box-lbl">GOODS</div>
        <div class="box-main">{{goods_name}}</div>
        <div class="box-sub">Lot <span class="ltr">{{lot_no}}</span> · <span class="ltr">{{closing_qty}} {{unit}}</span> at month end</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width: 36px;">#</th>
          <th>Description</th>
          <th class="num">Quantity</th>
          <th class="num">Rate ({{currency}})</th>
          <th class="num">Amount ({{currency}})</th>
        </tr>
      </thead>
      <tbody>
        {{#lines}}
        <tr>
          <td class="ltr">{{no}}</td>
          <td>{{description}}</td>
          <td class="num ltr">{{qty}}</td>
          <td class="num ltr">{{rate}}</td>
          <td class="num ltr">{{amount}}</td>
        </tr>
        {{/lines}}
        <tr class="totals-row">
          <td colspan="4" class="num">TOTAL ({{currency}})</td>
          <td class="num ltr">{{total}}</td>
        </tr>
        <tr>
          <td colspan="4" class="num">Paid</td>
          <td class="num ltr">{{paid}}</td>
        </tr>
        <tr class="due-row">
          <td colspan="4" class="num">AMOUNT DUE ({{currency}})</td>
          <td class="num ltr">{{amount_due}}</td>
        </tr>
      </tbody>
    </table>

    <div class="sec-title">Movements of the month</div>
    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th>Movement</th>
          <th>Document</th>
          <th>Container / Truck</th>
          <th class="num">Quantity</th>
        </tr>
      </thead>
      <tbody>
        {{#movements}}
        <tr>
          <td class="ltr">{{date}}</td>
          <td>{{movement}}</td>
          <td class="ltr">{{document}}</td>
          <td class="ltr">{{vehicle}}</td>
          <td class="num ltr">{{qty}}</td>
        </tr>
        {{/movements}}
      </tbody>
    </table>

    <div class="sigs">
      <div class="sig"><strong>{{prepared_by}}</strong>Prepared by</div>
      <div class="sig"><strong>{{checked_by}}</strong>Checked by</div>
      <div class="sig"><strong>{{keeper}}</strong>Warehouse keeper</div>
    </div>
  </div>
</body>
</html>`;

export function escapeHtml(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeLogoHtml(logoValue: string): string {
  const trimmed = String(logoValue || "").trim();
  if (!trimmed) return "LOGO";
  if (/^https?:\/\/|^data:image\//i.test(trimmed)) {
    return `<img src="${escapeHtml(trimmed)}" alt="Logo" />`;
  }
  return escapeHtml(trimmed);
}

function replaceSection(
  html: string,
  sectionName: string,
  items: Array<Record<string, string>>
): string {
  const pattern = new RegExp(`\\{\\{#${sectionName}\\}\\}([\\s\\S]*?)\\{\\{/${sectionName}\\}\\}`, "g");
  return html.replace(pattern, (_, block: string) => {
    if (!items || items.length === 0) return "";
    return items
      .map((item) => {
        let row = block;
        for (const [key, val] of Object.entries(item)) {
          row = row.split(`{{${key}}}`).join(escapeHtml(val));
        }
        return row;
      })
      .join("");
  });
}

export function renderWarehouseInvoiceHtml(
  templateHtml: string,
  data: WarehouseInvoiceTemplateData,
  lang = "en"
): string {
  const dir = ["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr";
  let out = String(templateHtml || DEFAULT_WAREHOUSE_INVOICE_TEMPLATE);

  out = replaceSection(out, "lines", data.lines);
  out = replaceSection(out, "movements", data.movements);

  const scalarEntries: Array<[string, string]> = [
    ["lang", escapeHtml(lang)],
    ["dir", dir],
    ["logo", sanitizeLogoHtml(data.logo)],
    ["warehouse_name", escapeHtml(data.warehouse_name)],
    ["warehouse_full_name", escapeHtml(data.warehouse_full_name)],
    ["warehouse_account_no", escapeHtml(data.warehouse_account_no)],
    ["warehouse_branch", escapeHtml(data.warehouse_branch)],
    ["invoice_no", escapeHtml(data.invoice_no)],
    ["invoice_date", escapeHtml(data.invoice_date)],
    ["invoice_month", escapeHtml(data.invoice_month)],
    ["bill_to_name", escapeHtml(data.bill_to_name)],
    ["bill_to_account", escapeHtml(data.bill_to_account)],
    ["goods_name", escapeHtml(data.goods_name)],
    ["lot_no", escapeHtml(data.lot_no)],
    ["closing_qty", escapeHtml(data.closing_qty)],
    ["unit", escapeHtml(data.unit)],
    ["currency", escapeHtml(data.currency)],
    ["total", escapeHtml(data.total)],
    ["paid", escapeHtml(data.paid)],
    ["amount_due", escapeHtml(data.amount_due)],
    ["prepared_by", escapeHtml(data.prepared_by)],
    ["checked_by", escapeHtml(data.checked_by)],
    ["keeper", escapeHtml(data.keeper)],
  ];

  for (const [key, val] of scalarEntries) {
    out = out.split(`{{${key}}}`).join(val);
  }
  return out;
}
