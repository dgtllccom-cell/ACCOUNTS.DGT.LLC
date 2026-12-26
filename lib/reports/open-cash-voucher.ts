"use client";

/**
 * Opens the two-copy Cash Entry voucher (party copy + office copy on one A4) for one Roznamcha entry, from the entry's
 * own stored data and its branch company. Read-only: nothing is posted or changed.
 */
import { apiGet } from "@/lib/api/client";
import { printStore } from "@/lib/store/print-store";
import { buildCashVoucherHtml, readEntryDetails, type CashVoucherCompany, type CashVoucherData } from "./cash-voucher-two-copy";

const ISO_BY_CURRENCY: Record<string, string> = { AED: "AE", PKR: "PK", AFN: "AF", SAR: "SA", OMR: "OM", QAR: "QA", IRR: "IR", INR: "IN" };

export async function openCashVoucher(entryId: string): Promise<boolean> {
  const res = await apiGet<any>(`/api/erp/roznamcha/${entryId}`);
  if (!res?.found || !res.header) return false;
  const h = res.header;
  const lines: any[] = res.lines || [];
  const isCashBank = (l: any) => /\b(cash|bank|cashier)\b/i.test(String(l?.ledgers?.name || l?.accounts?.name || ""));
  const party = lines.find((l) => l.ledger_id && l.ledger_id === h.counter_ledger_id) || lines.find((l) => !isCashBank(l)) || lines[0] || {};
  const debit = Number(party.debit || 0);
  const credit = Number(party.credit || 0);
  const entryType = String(lines.find((l) => l.payment_entry_type)?.payment_entry_type || "").toLowerCase();
  const currency = String(party.currency || h.countries?.currency_code || "").toUpperCase();
  const details = readEntryDetails(h.narration);
  const pm = String(h.payment_method_id || h.source_transaction_type || "").toLowerCase();
  const kind = details.kind ?? (entryType === "bank_cheque" || /cheque|check/.test(pm) ? "cheque"
    : entryType === "bank_deposit" || /bank|transfer/.test(pm) ? "bank" : "cash");
  // The party's own line decides: debited = we paid them, credited = we received from them.
  const paid = debit > 0 || credit > 0 ? debit >= credit : /payment|cheque/.test(entryType);

  let company: CashVoucherCompany = { name: h.city_branches?.name || h.country_branches?.name || h.countries?.name || "" };
  try {
    const qs = new URLSearchParams();
    if (h.country_id) qs.set("countryId", h.country_id);
    if (h.country_branch_id) qs.set("countryBranchId", h.country_branch_id);
    if (h.city_branch_id) qs.set("cityBranchId", h.city_branch_id);
    const b = (await (await fetch(`/api/erp/branding?${qs.toString()}`)).json().catch(() => ({})))?.branding;
    if (b) {
      company = {
        name: b.companyName || company.name,
        nameLocal: [currency === "PKR" ? b.companyNameByLang?.ur : b.companyNameByLang?.ar]
          .find((n) => n && n !== b.companyName) || null,
        address: b.address, phone: b.phone, email: b.email, logoUrl: b.logoUrl,
        taxLabel: currency === "PKR" ? "NTN" : "TRN", taxNumber: b.taxNumber || b.trn || null,
      };
    }
  } catch { /* the branch name stands in */ }

  const data: CashVoucherData = {
    ...details,
    voucherNo: h.voucher_no || h.journal_no || "",
    date: h.entry_date || null,
    paid,
    kind,
    amount: debit || credit,
    currency,
    partyName: party.ledgers?.name || party.accounts?.name || party.description || "",
    partyAccount: party.account_number || party.ledgers?.code || null,
    narration: details.rest || null,
    referenceNo: details.referenceNo || h.reference_no || null,
    branchName: h.city_branches?.name || h.country_branches?.name || null,
    countryIso2: ISO_BY_CURRENCY[String(h.countries?.currency_code || currency).toUpperCase()] || null,
    preparedBy: h.profiles?.full_name || null,
    printedAt: new Date().toLocaleString("en-GB", { hour12: false }).replace(",", ""),
  };
  printStore.openPrint(buildCashVoucherHtml(data, company), `${data.paid ? "Payment" : "Receipt"} Voucher ${data.voucherNo}`);
  return true;
}
