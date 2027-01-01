/**
 * What the bill screen of a sale needs beside its payments: which entry is the transfer to the ledger, the bill's own serials, and the real
 * name of goods that were sold while on the way. Pure and read only: saved records are never changed here.
 */
type Rec = Record<string, any>;
const s = (v: unknown) => String(v ?? "").trim();

/** The posting made by "Transfer to ledger". It debits the customer for the whole bill, so it must never count as money received. */
export function isSalesTransferEntry(order: Rec | null | undefined, payment: Rec): boolean {
  if (s(payment.payment_kind).toLowerCase() === "booking") return true;
  const data = order?.form_data ?? {}, ids = [data.workflow?.transferPostedPaymentId, data.transferTrace?.paymentId].map(s).filter(Boolean);
  if (ids.includes(s(payment.id))) return true;
  const journal = s(payment.roznamcha_entry_id), posted = s(data.transferTrace?.roznamchaEntryId);
  if (journal !== "" && journal === posted) return true;
  // a receipt credits the customer; only the transfer debits him
  const customer = s(order?.whole?.customer_ledger_id ?? order?.customer_ledger_id ?? data.transferTrace?.debitLedgerId);
  const lines: Rec[] = Array.isArray(payment.voucher_lines) ? payment.voucher_lines : [], on = (side: "debit" | "credit") => s(lines.find((l) => Number(l[side]) > 0)?.ledger_id);
  if (customer && on("debit") === customer) return true;
  if (customer && on("credit") === customer) return false;
  // "last journal" is overwritten by every receipt, so it names the transfer only on an old bill that has no other mark and no receipt yet
  const receiptSaved = s(data.workflow?.sourceTransactionType) === "sales_payment";
  return journal !== "" && !ids.length && !posted && !receiptSaved && s(data.workflow?.lastRoznamchaEntryId) === journal;
}

/** "PO AE-001-0015" is a purchase number standing where the name of the goods belongs. */
export const purchaseNoOf = (name: unknown): string | null => /^PO\s+(\S+)$/i.exec(s(name))?.[1] ?? null;

export type SalesBillFacts = {
  goods: Array<{ was: string; name: string; brand: string; size: string; origin: string }>;
  serials: { superAdmin: string | null; country: string | null; branch: string | null };
  posting: { postedAt: string | null; postedBy: string | null; superAdminSerial: string | null; countrySerial: string | null; branchSerial: string | null } | null;
};

export function salesBillFacts(order: Rec | null | undefined, payments: readonly Rec[], bought: readonly Rec[]): SalesBillFacts {
  const o = order?.whole ?? order ?? {}, goods: SalesBillFacts["goods"] = [];
  for (const p of bought) {
    const lines: Rec[] = Array.isArray(p.form_data?.goodsEntries) && p.form_data.goodsEntries.length ? p.form_data.goodsEntries : [p.form_data?.form ?? {}];
    const all = (k: string) => [...new Set(lines.map((g) => s(g[k])).filter(Boolean))].join(", "), name = all("goodsName");
    if (name) goods.push({ was: `PO ${p.purchase_order_no}`, name, brand: all("brand"), size: all("size"), origin: all("origin") });
  }
  const t = payments.find((p) => isSalesTransferEntry(order, p)), e = t?.roznamcha_entries;
  return {
    goods,
    serials: { superAdmin: s(o.super_admin_serial_number || o.super_admin_serial) || null, country: s(o.country_transaction_serial_number || o.country_serial) || null, branch: s(o.branch_transaction_serial_number || o.branch_serial) || null },
    posting: t ? { postedAt: e?.posted_at ?? t.created_at ?? null, postedBy: e?.profiles?.full_name ?? null, superAdminSerial: e?.super_admin_serial_number ?? null, countrySerial: e?.country_transaction_serial_number ?? null, branchSerial: e?.branch_transaction_serial_number ?? null } : null,
  };
}
