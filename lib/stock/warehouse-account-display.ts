const labels = {
  ur: { dateIn: "آمد کی تاریخ", dateOut: "روانگی کی تاریخ", print: "پرنٹ", transfer: "ٹرانسفر", bill: "بل", contract: "کنٹریکٹ نمبر", noLink: "اس اندراج کے ساتھ تصدیق شدہ لاٹ موجود نہیں۔" },
  ar: { dateIn: "تاريخ الدخول", dateOut: "تاريخ الخروج", print: "طباعة", transfer: "نقل", bill: "فاتورة", contract: "رقم العقد", noLink: "لا توجد دفعة مؤكدة مرتبطة بهذا القيد." },
  fa: { dateIn: "تاریخ ورود", dateOut: "تاریخ خروج", print: "چاپ", transfer: "انتقال", bill: "صورتحساب", contract: "شماره قرارداد", noLink: "هیچ محمولهٔ تأییدشده‌ای به این ثبت پیوند ندارد." },
  ps: { dateIn: "د راتګ نېټه", dateOut: "د وتلو نېټه", print: "چاپ", transfer: "لېږد", bill: "بل", contract: "د قرارداد شمېره", noLink: "له دې ثبت سره تایید شوې لاټ نه ده تړل شوې." },
  en: { dateIn: "DATE IN", dateOut: "DATE OUT", print: "Print", transfer: "Transfer", bill: "Bill", contract: "Contract Number", noLink: "No verified lot is linked to this entry." },
} as const;

export function warehouseAccountLabels(lang: string) {
  return labels[lang as keyof typeof labels] ?? labels.en;
}

/** Warehouse forms save contacts as [{type, value}]. Keep legacy plain numbers,
 * prefer stored contract/contact entries, and never display raw structure. */
export function warehouseMobileContact(value: unknown, contractLabel: string): string {
  if (typeof value === "string") {
    const text = value.trim();
    if (!text || text === "null") return "—";
    if (!/^[\[{"]/.test(text)) return text;
    try {
      return warehouseMobileContact(JSON.parse(text), contractLabel);
    } catch {
      return "—";
    }
  }
  const contacts = Array.isArray(value) ? value : value && typeof value === "object" ? [value] : [];
  const valid = contacts.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== "object") return [];
    const { type, value: stored } = entry as Record<string, unknown>;
    const text = typeof stored === "string" ? stored.trim() : "";
    if (!text) return [];
    return [{ type: typeof type === "string" ? type.trim().toLowerCase() : "", text }];
  });
  const contract = valid.find((entry) => entry.type === "contract number");
  if (contract) return `${contractLabel} ${contract.text}`;
  return valid.find((entry) => ["phone number", "mobile", "mobile number", "landline"].includes(entry.type))?.text ?? "—";
}

type AccountMovementDates = {
  movement_type: string;
  movement_date?: string | null;
  qty_direction?: "in" | "out" | null;
  date_in?: string | null;
  date_out?: string | null;
  billing_lot_ref?: string | null;
  lot_no?: string | null;
};

export function warehouseMovementDirection(movement: AccountMovementDates): "in" | "out" | null {
  if (movement.qty_direction === "in" || movement.qty_direction === "out") return movement.qty_direction;
  if (movement.qty_direction === null) return null;
  if (movement.movement_type === "STOCK_IN" || movement.movement_type === "WAREHOUSE_CONFIRMATION") return "in";
  return movement.movement_type === "STOCK_OUT" ? "out" : null;
}

function storedDay(date?: string | null): string | null {
  return date?.match(/^\d{4}-\d{2}-\d{2}(?=T|\s|$)/)?.[0] ?? null;
}

export function warehouseMovementDates(row: AccountMovementDates) {
  const direction = warehouseMovementDirection(row);
  const day = storedDay(row.movement_date);
  return {
    dateIn: storedDay(row.date_in) ?? (direction === "in" ? day : null),
    dateOut: storedDay(row.date_out) ?? (direction === "out" ? day : null),
  };
}

export function warehouseStockDates(rows: AccountMovementDates[], lotKey = "") {
  const key = lotKey.trim().toLowerCase();
  let dateIn: string | null = null;
  let dateOut: string | null = null;
  for (const row of rows) {
    if (key && ![row.billing_lot_ref, row.lot_no].some((name) => name?.trim().toLowerCase() === key)) continue;
    const dates = warehouseMovementDates(row);
    if (dates.dateIn && (!dateIn || dates.dateIn > dateIn)) dateIn = dates.dateIn;
    if (dates.dateOut && (!dateOut || dates.dateOut > dateOut)) dateOut = dates.dateOut;
  }
  return { dateIn, dateOut };
}
