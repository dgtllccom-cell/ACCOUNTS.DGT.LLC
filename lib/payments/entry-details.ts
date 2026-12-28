import { z } from "zod";

/** The four ways a bill payment is entered, on every Advance / Remaining / Credit screen. */
export const PAYMENT_CATEGORIES = ["bank", "cash", "exchange", "business"] as const;
export type PaymentCategory = (typeof PAYMENT_CATEGORIES)[number];
export const TRANSFER_TYPES = ["bank", "mobile", "cheque"] as const;
export const ID_TYPES = ["national_id", "passport", "emirates_id"] as const;

const text = (max: number) => z.string().trim().max(max).optional();
export const PAYMENT_FILE_PREFIX = "payment-entries/";
export const PAYMENT_FILE_TYPES: Record<string, string> = {
  "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
};
export const PAYMENT_FILE_MAX_BYTES = 10 * 1024 * 1024;

const fileSchema = z.object({
  slot: z.enum(["slip", "id"]),
  key: z.string().regex(/^payment-entries\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/),
  name: z.string().trim().min(1).max(200),
  type: z.string().max(100),
  size: z.number().int().nonnegative(),
});
export type PaymentEntryFile = z.infer<typeof fileSchema>;

const fields = {
  category: z.enum(PAYMENT_CATEGORIES),
  reference: text(80),
  entryType: text(40),
  bankId: z.string().uuid().optional(),
  bankName: text(160),
  /** A Transfer Mode from Settings (the same list Roznamcha uses); the old codes bank / mobile / cheque stay valid. */
  transferType: text(80),
  /** Payment date (ادائیگی کی تاریخ), YYYY-MM-DD. */
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  number: text(80),
  receiverName: text(160),
  receiverMobile: text(40),
  idType: z.enum(ID_TYPES).optional(),
  idNumber: text(60),
  senderName: text(160),
  senderMobile: text(40),
  through: text(160),
  packageDetails: text(300),
  customerName: text(160),
  customerMobile: text(40),
  remarks: text(600),
};

/** What must be written before a payment of this kind can be saved. */
export function missingEntryFields(entry: Partial<Record<keyof typeof fields, unknown>>): Array<keyof typeof fields> {
  const need: Record<PaymentCategory, Array<keyof typeof fields>> = {
    bank: ["bankName", "transferType", "number", "paymentDate"],
    cash: ["receiverName"],
    exchange: ["senderName", "receiverName"],
    business: ["customerName"],
  };
  return (need[entry.category as PaymentCategory] ?? ["category"]).filter((key) => !String(entry[key] ?? "").trim());
}

export const paymentEntrySchema = z
  .object({ ...fields, files: z.array(fileSchema).max(2).default([]) })
  .superRefine((entry, ctx) => {
    for (const key of missingEntryFields(entry)) ctx.addIssue({ code: "custom", path: [key], message: "Required" });
    if (new Set(entry.files.map((f) => f.slot)).size !== entry.files.length) ctx.addIssue({ code: "custom", path: ["files"], message: "Duplicate file" });
  });
export type PaymentEntryDetails = z.infer<typeof paymentEntrySchema>;

/** Fields that belong to the chosen category; a leftover of another category is never saved. */
const FIELDS_OF: Record<PaymentCategory, string[]> = {
  bank: ["bankId", "bankName", "transferType", "number", "paymentDate"],
  cash: ["receiverName", "receiverMobile", "idType", "idNumber"],
  exchange: ["senderName", "senderMobile", "through", "number", "receiverName", "receiverMobile", "packageDetails"],
  business: ["customerName", "customerMobile", "number"],
};
export function cleanEntryDetails(entry: PaymentEntryDetails): PaymentEntryDetails {
  const keep = new Set(["category", "reference", "entryType", "remarks", ...FIELDS_OF[entry.category]]);
  const picked = Object.fromEntries(Object.entries(entry).filter(([key, value]) => keep.has(key) && value !== undefined && value !== ""));
  return { ...picked, files: entry.files.filter((f) => f.slot === "slip" || entry.category === "cash") } as PaymentEntryDetails;
}

const MARK = { bank: "Bank", cash: "Cash", exchange: "Exchange", business: "Business" } as const;
const TRANSFER = { bank: "Bank", mobile: "Mobile", cheque: "Cheque" } as const;
/** One line for the Roznamcha narration. The ID number is shortened: the ledger is read by more people than the payment itself. */
export function entryNarration(entry: PaymentEntryDetails): string {
  const safe = (value?: string) => (value || "").replace(/[|\s]+/g, " ").trim();
  const part = (label: string, value?: string) => (safe(value) ? `${label}: ${safe(value)}` : "");
  const bits = entry.category === "bank"
    ? [part("Bank", entry.bankName), part("Transfer Type", entry.transferType && (TRANSFER[entry.transferType as keyof typeof TRANSFER] ?? entry.transferType)), part("No", entry.number), part("Date", entry.paymentDate)]
    : entry.category === "cash"
      ? ["Cash", part("Receiver", entry.receiverName), part("Mobile", entry.receiverMobile), entry.idNumber ? `ID: •••• ${safe(entry.idNumber).slice(-4)}` : ""]
      : entry.category === "exchange"
        ? ["Exchange", part("Sender", entry.senderName), part("Receiver", entry.receiverName), part("Through", entry.through), part("No", entry.number), part("Package", entry.packageDetails)]
        : ["Business", part("Customer", entry.customerName), part("Mobile", entry.customerMobile), part("Reference", entry.number)];
  return bits.filter(Boolean).join(" | ") || MARK[entry.category];
}

/** roznamcha_entries.entry_category accepts only: business, bank, cash, invoice, transfer. */
export const roznamchaCategoryOf = (category: PaymentCategory) => (category === "exchange" ? "transfer" : category);
