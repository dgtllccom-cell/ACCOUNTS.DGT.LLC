"use client";

import { VoiceDictateButton } from "@/components/voice-dictate-button";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Download, Loader2, Paperclip, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { entryProblems, factorOf, parseAmount, typedRate, type BillAccount, type BillPaymentBill, type FxOperator } from "@/lib/payments/bill-payment-model";
import { ID_TYPES, missingEntryFields, PAYMENT_CATEGORIES, TRANSFER_TYPES, type PaymentCategory, type PaymentEntryDetails, type PaymentEntryFile } from "@/lib/payments/entry-details";
import { bookText, idText, moduleText, money2, shownRate, stageText, transferText } from "./bill-payment-screen";
import { PaymentWindow } from "./payment-window";
import "./payment-form.css";
import { listTransferModes, createTransferMode, type TransferMode } from "@/features/settings/transfer-mode-api";

export type PickAccount = BillAccount & { id: string };
type Draft = Partial<Omit<PaymentEntryDetails, "files">> & { files: PaymentEntryFile[] };
export type PaymentEntryValues = { entry: PaymentEntryDetails; accountId: string; amount: number; rate: number; /** × or ÷ as chosen beside the rate */ operator: FxOperator; /** the day the entry is posted on */ date: string };
export type EditedPayment = { id: string; date?: string; entry: Draft; accountId: string; amount: number; factor: number };
type Bank = { id: string; bank_name: string; account_number?: string | null; iban?: string | null };

function Field({ label, required, children, className }: { label: string; required?: boolean; children: React.ReactNode; className?: string }) {
  return <label className={cn("l", className)}><span>{label}{required && <i> *</i>}</span>{children}</label>;
}
function Part({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return <section className="sec"><h3>{number}. {title}</h3>{children}</section>;
}
type InfoRow = [label: string, value: React.ReactNode];
/** A small card with a coloured head; "last" colours its bottom line, the figure this entry changes. */
function Info({ tone, title, rows, last, over, soft }: { tone: "pay" | "dr" | "cr" | "plain"; title: string; rows: InfoRow[]; last?: boolean; over?: boolean; /** the line that is only for information */ soft?: number }) {
  return (
    <section className={cn("cd", tone)}>
      <h3>{title}</h3>
      <dl>{rows.map(([label, value], i) => (
        <div key={label} className={cn("r", last && i === rows.length - 1 && "last", over && "over", i === soft && "soft")}><dt>{label}</dt><dd><bdi>{value || "—"}</bdi></dd></div>))}</dl>
    </section>
  );
}

function AccountPicker({ label, accounts, value, bad, onPick, pick, placeholder, none }: { label: string; pick: string; accounts: PickAccount[]; value: string; bad: boolean; onPick: (id: string) => void; placeholder: string; none: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const chosen = accounts.find((account) => account.id === value);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = accounts.filter((account) => words.every((word) => `${account.no} ${account.name} ${account.company ?? ""} ${account.branch ?? ""}`.toLowerCase().includes(word)));
  return (
    <div className="l">
      <span>{label}<i> *</i></span>
      <div>
        <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={label} data-testid="bpe-account" onClick={() => setOpen(!open)} className={cn("i sl", bad && "red")}>
          <span className="block truncate">{chosen ? <bdi>{[chosen.no, chosen.name].filter(Boolean).join(" · ")}</bdi> : pick}</span>
          <ChevronDown className="h-3.5 w-3.5" strokeWidth={3} />
        </button>
        {open && (
          <div className="pk">
            <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={placeholder} aria-label={placeholder} data-testid="bpe-account-search" className="i"
              onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); setOpen(false); } if (event.key === "Enter" && found[0]) { event.preventDefault(); onPick(found[0].id); setOpen(false); setQuery(""); } }} />
            <ul role="listbox" aria-label={label}>
              {found.slice(0, 80).map((account) => (
                <li key={account.id} role="option" aria-selected={account.id === value}>
                  <button type="button" onClick={() => { onPick(account.id); setOpen(false); setQuery(""); }}>
                    <span className="flex-1"><bdi>{[account.no, account.name].filter(Boolean).join(" · ")}</bdi><small><bdi>{[account.company, account.branch].filter(Boolean).join(" · ")}</bdi></small></span>
                    {account.balance != null && <span className="whitespace-nowrap"><bdi>{money2(account.balance)} {account.currency}</bdi></span>}
                  </button>
                </li>
              ))}
              {!found.length && <li className="p-3 text-center">{none}</li>}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/** New / Edit payment entry: the same window for Advance, Remaining and Credit of Purchase Booking, Local Purchase, Sales Booking and Local Sales. */
export function PaymentEntryDialog({ lang, bill, accounts, fixedAccount, countryId, categories: allCategories = PAYMENT_CATEGORIES, masterBankOnly, mobileRequired, rateLocked, limit: stageLimit, startAmount, editing, busy, error, saved, onClose, onSave }: {
  lang: string; bill: BillPaymentBill;
  /** the accounts the money can leave from (purchase) or arrive in (sales) */
  accounts: (category: PaymentCategory) => PickAccount[];
  /** the party account of the bill: never chosen here */
  fixedAccount: BillAccount;
  countryId?: string; categories?: readonly PaymentCategory[]; masterBankOnly?: boolean; mobileRequired?: boolean;
  /** the bill's own rate is the only one allowed */
  rateLocked?: boolean;
  /** less than the whole balance may be entered now, e.g. only the agreed advance (bill currency) */
  limit?: number;
  startAmount?: number | null;
  editing?: EditedPayment | null; busy: boolean; error?: string; saved?: string;
  onClose: () => void; onSave: (values: PaymentEntryValues, another: boolean) => Promise<boolean>;
}) {
  const s = useErpScreen("bpe", lang);
  // Exchange is no longer offered for new entries (owner, 24 Dec); an old Exchange entry still opens as it was saved.
  const categories = allCategories.filter((c) => c !== "exchange" || editing?.entry?.category === "exchange");
  const twoCurrencies = bill.billCurrency !== bill.finalCurrency;
  const blank = (category: PaymentCategory = categories[0]): Draft => ({ category, files: [] });
  const [draft, setDraft] = useState<Draft>(() => {
    const start = editing ? { ...editing.entry, files: editing.entry.files ?? [] } : blank();
    return { ...start, category: start.category && categories.includes(start.category) ? start.category : categories[0] };
  });
  const [accountId, setAccountId] = useState(editing?.accountId ?? "");
  const [amount, setAmount] = useState(editing ? String(Math.round(editing.amount * 10000) / 10000) : startAmount ? String(Math.round(startAmount * 100) / 100) : "");
  // no known rate: the box starts empty and has to be written, never 1
  const startRate = (editing?.factor ?? bill.factor) > 0 ? String(typedRate(editing?.factor ?? bill.factor, bill.operator)) : "";
  const [rate, setRate] = useState(startRate);
  const [operator, setOperator] = useState<FxOperator>(bill.operator);
  const today = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; };
  const [date, setDate] = useState(() => editing?.date?.slice(0, 10) || today());
  const [tried, setTried] = useState(false);
  /** the entry is read once more before it is saved (owner, 31-Dec-2026) */
  const [review, setReview] = useState(false);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [otherBank, setOtherBank] = useState(false);
  // Transfer types come from Settings → Transfer Modes (the same list Roznamcha uses); + New adds one there.
  const [modes, setModes] = useState<TransferMode[]>([]);
  const [newWhat, setNewWhat] = useState<"bank" | "mode" | null>(null);
  const [newName, setNewName] = useState("");
  const [newBusy, setNewBusy] = useState(false);
  const [newError, setNewError] = useState("");
  const [uploading, setUploading] = useState<"slip" | "id" | null>(null);
  const [fileError, setFileError] = useState("");
  const [local, setLocal] = useState<Record<string, string>>({});
  const made = useRef<string[]>([]);
  useEffect(() => () => made.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const category = draft.category ?? categories[0];
  useEffect(() => {
    if (category !== "bank") return;
    let gone = false;
    // Country-wise Bank Name master (Settings → Bank Names): names only, the banks of this bill's country.
    const query = new URLSearchParams({ ...(countryId ? { countryId } : {}) });
    fetch(`/api/erp/master-data/bank-names?${query}`, { credentials: "include" }).then((res) => res.json())
      .then((body) => { const list = body?.data?.banks ?? body?.banks; if (!gone && Array.isArray(list)) setBanks(list.map((b: any) => ({ id: b.id, bank_name: b.name }))); }).catch(() => {});
    listTransferModes().then((list) => { if (!gone && Array.isArray(list)) setModes(list.filter((m) => m && m.name)); }).catch(() => {});
    return () => { gone = true; };
  }, [category, countryId]);
  // a new bank payment starts on today's date
  useEffect(() => {
    if (category === "bank" && !draft.paymentDate) set({ paymentDate: new Date().toISOString().slice(0, 10) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);

  async function saveNew() {
    const name = newName.trim().replace(/\s+/g, " ");
    if (!name) { setNewError(s.t("new_name_needed", "Write the name first.")); return; }
    setNewBusy(true); setNewError("");
    try {
      if (newWhat === "mode") {
        const created = await createTransferMode({ name, referenceLabel: "Transaction Reference", referencePlaceholder: "Reference / number" });
        setModes(await listTransferModes().catch(() => modes));
        set({ transferType: created?.name || name });
      } else {
        const res = await fetch("/api/erp/master-data/bank-names", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, ...(countryId ? { countryId } : {}) }) });
        const body = await res.json().catch(() => null);
        const saved = res.ok && body?.success !== false && body?.ok !== false;
        const made = saved ? (body?.data?.bank ?? body?.bank) : null;
        const bank = made?.id ? { id: made.id, bank_name: made.name } : null;
        if (bank?.id) { setBanks((now) => [...now.filter((b) => b.id !== bank.id), bank]); set({ bankId: bank.id, bankName: bank.bank_name || name }); setOtherBank(false); }
        else if (res.status === 401 || res.status === 403) { setNewError(s.t("bank_not_allowed", "You are not allowed to add banks. Ask an admin to add this bank in Settings → Bank.")); return; }
        else if (masterBankOnly) { setNewError((body && (body.error?.message || body.error || body.message)) || s.t("new_failed", "Could not add it. Try again.")); return; }
        else set({ bankId: undefined, bankName: name });
      }
      setNewWhat(null); setNewName("");
    } catch (problem) {
      setNewError((problem instanceof Error && problem.message) || s.t("new_failed", "Could not add it. Try again."));
    } finally { setNewBusy(false); }
  }

  const list = useMemo(() => accounts(category), [accounts, category]);
  const picked = list.find((account) => account.id === accountId);
  const set = (patch: Partial<Draft>) => setDraft((now) => ({ ...now, ...patch }));
  // While editing, the old amount is free again: the limit is the balance as it was before this entry.
  const limit = Math.round((bill.balance + (editing?.amount ?? 0)) * 10000) / 10000;
  const typed = parseAmount(amount);
  const factor = twoCurrencies ? factorOf(parseAmount(rate), operator) : 1;
  const value = typed > 0 ? typed : 0;
  const final = Math.round(value * factor * 100) / 100;
  const before = { paid: bill.paid - (editing?.amount ?? 0) };
  const most = Math.min(limit, stageLimit ?? limit);
  const left = Math.max(0, limit - value);
  const problems = entryProblems({ amount, rate, needsRate: twoCurrencies, accountId: picked ? accountId : "", balance: most });
  const missing = new Set<string>(missingEntryFields({ ...draft, category }));
  if ((mobileRequired || !editing) && category === "cash" && String(draft.receiverMobile ?? "").replace(/\D/g, "").length < 5) missing.add("receiverMobile");
  if (masterBankOnly && category === "bank" && !draft.bankId) missing.add("bankName");
  if (category === "bank" && !String(draft.paymentDate ?? "").trim()) missing.add("paymentDate");
  if (!editing && category === "business" && !String(draft.number ?? "").trim()) missing.add("number");
  const badDate = !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today();
  const red = (key: string) => (tried && missing.has(key) ? "red" : "");
  const purchase = bill.side === "purchase";
  const closed = busy || uploading !== null;

  const look = () => { setTried(true); setReview(true); };
  async function save() {
    setTried(true);
    if (problems.length || missing.size || badDate) return;
    await onSave({ entry: { ...draft, category, bankId: undefined } as PaymentEntryDetails, accountId, amount: typed, rate: twoCurrencies ? parseAmount(rate) : 1, operator, date }, false);
  }
  async function attach(slot: "slip" | "id", file: File | undefined) {
    if (!file) return;
    setFileError(""); setUploading(slot);
    try {
      const body = new FormData(); body.append("slot", slot); body.append("file", file);
      const res = await fetch("/api/erp/payment-entries/files", { method: "POST", body, credentials: "include" });
      const answer = await res.json().catch(() => null);
      if (!res.ok || !answer?.data?.file) throw new Error(answer?.error?.message || "");
      const url = URL.createObjectURL(file); made.current.push(url);
      setLocal((now) => ({ ...now, [answer.data.file.key]: url }));
      setDraft((now) => ({ ...now, files: [...now.files.filter((item) => item.slot !== slot), answer.data.file] }));
    } catch (problem) {
      setFileError((problem instanceof Error && problem.message) || s.t("file_failed", "The file was not uploaded. Try again."));
    } finally { setUploading(null); }
  }

  const text = (key: keyof Omit<Draft, "files">, label: string, options: { required?: boolean; type?: string; className?: string } = {}) => (
    <Field label={label} required={options.required} className={options.className}>
      <input data-testid={`bpe-${key}`} type={options.type ?? "text"} value={String(draft[key] ?? "")} onChange={(event) => set({ [key]: event.target.value } as Partial<Draft>)} className={cn("i", red(key))} dir="auto" />
    </Field>
  );
  const fileRow = (slot: "slip" | "id", title: string) => {
    const file = draft.files.find((item) => item.slot === slot);
    const href = file ? local[file.key] ?? (editing ? `/api/erp/payment-entries/${editing.id}/file?slot=${slot}` : "") : "";
    return (
      <div className="l">
        <span>{title}</span>
        <div className="flex gap-1.5">
          <label className="at flex-1">
            <input type="file" aria-label={title} accept="application/pdf,image/jpeg,image/png,image/webp" data-testid={`bpe-file-${slot}`} disabled={closed} onChange={(event) => { const chosen = event.target.files?.[0]; event.target.value = ""; void attach(slot, chosen); }} />
            {uploading === slot ? <Loader2 className="h-[15px] w-[15px] animate-spin" /> : <Paperclip className="h-[15px] w-[15px]" />}<span className={file ? "truncate" : ""} title={file?.name}>{file ? <bdi>{file.name}</bdi> : s.t("attach", "Attach file")}</span>
          </label>
          {href && <a className="b px-2" href={href} download={file!.name} title={s.t("download", "Download")} aria-label={s.t("download", "Download")}><Download className="h-4 w-4" /></a>}
        </div>
      </div>
    );
  };
  const numberLabel = category === "bank"
    ? draft.transferType === "cheque" ? s.t("n_cheque", "Cheque number") : draft.transferType === "mobile" ? s.t("n_mobile", "Mobile transfer number") : s.t("n_bank", "Transfer number")
    : category === "business" ? s.t("n_business", "Bill or reference number") : s.t("n_bank", "Transfer number");

  const cur = (value: number) => `${money2(value)} ${bill.billCurrency}`;
  const posted = `${money2(final)} ${bill.finalCurrency}`;
  const accountCard = (side: "DR" | "CR", account?: BillAccount) => (
    <Info tone={side === "DR" ? "dr" : "cr"} title={side === "DR" ? s.t("dr_account", "DR account") : s.t("cr_account", "CR account")} last soft={2} rows={[
      [s.t("s_account_short", "Account"), account?.name || s.t("select_account", "Select account")], [s.t("account_no", "Account no."), account?.no],
      [s.t("current_balance", "Current balance"), account?.balance == null ? "" : `${money2(account.balance)} ${account.currency ?? ""}`.trim()],
      [side === "DR" ? s.t("entry_dr", "This entry DR") : s.t("entry_cr", "This entry CR"), account ? posted : ""]]} />
  );
  const drAccount = purchase ? fixedAccount : picked, crAccount = purchase ? picked : fixedAccount;
  const named = (account?: BillAccount) => [account?.no, account?.name].filter(Boolean).join(" · ");
  const partTitle = category === "bank" ? s.t("s_bank", "Bank details") : category === "cash" ? s.t("s_cash", "Cash details") : category === "exchange" ? s.t("s_exchange", "Exchange transfer details") : s.t("s_business", "Business customer details");
  const slip = (slot: "slip" | "id") => draft.files.find((file) => file.slot === slot)?.name;
  const slipLabel = category === "bank" ? s.t("slip_bank", "Transfer slip") : category === "exchange" ? s.t("slip_exchange", "Exchange slip") : s.t("slip_business", "Invoice copy");
  const filled: InfoRow[] = [
    ...(category === "bank" ? [[s.t("f_bank", "Bank name"), draft.bankName], [s.t("f_transfer", "Transfer type"), transferText(s.t, draft.transferType)], [numberLabel, draft.number], [s.t("f_pay_date", "Payment date"), String(draft.paymentDate ?? "").split("-").reverse().join("/")]]
      : category === "cash" ? [[purchase ? s.t("f_receiver", "Receiver name") : s.t("f_giver", "Name of the person who paid"), draft.receiverName], [s.t("f_mobile", "Mobile number"), draft.receiverMobile], [s.t("f_id_type", "ID type"), idText(s.t, draft.idType)], [s.t("f_id_number", "ID number"), draft.idNumber], [s.t("id_copy", "ID copy"), slip("id")]]
        : category === "exchange" ? [[s.t("f_sender", "Sender name"), draft.senderName], [s.t("f_sender_mobile", "Sender mobile"), draft.senderMobile], [s.t("f_through", "Through"), draft.through], [numberLabel, draft.number], [s.t("f_receiver", "Receiver name"), draft.receiverName], [s.t("f_receiver_mobile", "Receiver mobile"), draft.receiverMobile], [s.t("f_package", "Package details"), draft.packageDetails]]
          : [[s.t("f_invoice_name", "Invoice name"), draft.customerName], [s.t("f_invoice_no", "Invoice number"), draft.number]]),
    ...(category === "cash" ? (slip("slip") ? [[s.t("slip_cash", "Cash receipt"), slip("slip")]] : []) : [[slipLabel, slip("slip")]]),
  ] as InfoRow[];
  const names: Record<string, string> = {
    bankName: s.t("f_bank", "Bank name"), transferType: s.t("f_transfer", "Transfer type"), number: numberLabel, paymentDate: s.t("f_pay_date", "Payment date"),
    receiverName: purchase ? s.t("f_receiver", "Receiver name") : s.t("f_giver", "Name of the person who paid"), receiverMobile: s.t("f_mobile", "Mobile number"),
    senderName: s.t("f_sender", "Sender name"), customerName: s.t("f_invoice_name", "Invoice name"),
  };
  const empty = [
    ...(badDate ? [s.t("daily_date", "Daily Payment Date")] : []), ...(problems.includes("account") ? [purchase ? s.t("cr_account", "CR account") : s.t("dr_account", "DR account")] : []),
    ...[...missing].map((key) => names[key] ?? key), ...(problems.includes("amount") ? [s.t("amount", "Amount")] : []), ...(problems.includes("rate") ? [s.t("rate_short", "Rate")] : []),
  ];
  const over = problems.includes("over");
  const stop = over || empty.length > 0;
  const alert = error || (over ? `${s.t("over", "Amount is more than the balance")} (${money2(most)} ${bill.billCurrency}).` : review && empty.length ? `${s.t("please_fill", "Please fill")}: ${empty.join(", ")}` : "");
  // × chosen where the bill divides (or a slipped digit) turns 36,750 into 2,721: said before it is saved, never blocked
  const farRate = twoCurrencies && factor > 0 && bill.factor > 0 && Math.abs(factor / bill.factor - 1) > 0.25;

  return (
    <PaymentWindow form dir={s.dir} busy={closed} onClose={onClose} closeLabel={s.t("close", "Close")}
      title={review ? (purchase ? s.t("view_entry", "View payment entry") : s.t("view_entry_s", "View receipt entry")) : editing ? (purchase ? s.t("edit_entry", "Edit payment entry") : s.t("edit_entry_s", "Edit receipt entry")) : purchase ? s.t("new_entry", "New payment entry") : s.t("new_entry_s", "New receipt entry")}
      subtitle={`${moduleText(s.t, bill)} ${stageText(s.t, bill)} · ${bill.billNo}`}
      footer={<>
        <p role={alert ? "alert" : undefined}>{alert}</p>
        {review ? <>
          <button type="button" data-testid="bpe-edit" className="b" disabled={closed} onClick={() => setReview(false)}>{s.t("edit", "Edit")}</button>
          <button type="button" data-testid="bpe-save" className="b ok" disabled={closed || stop} onClick={() => void save()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{editing ? s.t("save_change", "Save change") : s.t("save", "Save Entry")}</button>
        </> : <>
          <button type="button" className="b" disabled={closed} onClick={onClose}>{s.t("cancel", "Cancel")}</button>
          <button type="button" data-testid="bpe-review" className="b go" disabled={closed} onClick={look}>{s.t("view", "View")}</button>
        </>}
      </>}>
      <div data-testid="bpe-dialog">
        {saved && !error && <p role="status" className="note">{saved}</p>}
        <div className="cards">
          <Info tone="pay" title={s.t("payment_c", "Payment")} last over={over} rows={[[purchase ? s.t("total_purchase", "Total purchase") : s.t("total_sale", "Total sale"), cur(bill.total)], [purchase ? s.t("paid", "Paid") : s.t("received_c", "Received"), cur(before.paid)], [s.t("this_entry", "This entry"), cur(value)], [s.t("balance_left", "Balance left"), cur(left)]]} />
          {accountCard("DR", drAccount)}{accountCard("CR", crAccount)}
        </div>
        {review ? <div data-testid="bpe-check" className="sec vw">
          <h3>{s.t("view_before", "View before saving")}</h3>
          {farRate && <p data-testid="bpe-far-rate" className="note">{s.t("far_rate", "This rate is far from the rate of the bill")}: {shownRate(factor, operator)} / {shownRate(bill.factor, bill.operator)}</p>}
          <div className="cards">
            <Info tone="plain" title={s.t("entry_accounts", "Entry & accounts")} rows={[[s.t("category", "Category"), bookText(s.t, category)], [s.t("daily_date", "Daily Payment Date"), date.split("-").reverse().join("/")], [s.t("ref_voucher", "Reference / Voucher No."), draft.reference], [s.t("dr_account", "DR account"), named(drAccount)], [s.t("cr_account", "CR account"), named(crAccount)]]} />
            <Info tone="plain" title={partTitle} rows={filled} />
            <Info tone="plain" title={s.t("amount_remarks", "Amount & remarks")} rows={[[s.t("amount", "Amount"), value > 0 ? cur(value) : ""], ...(twoCurrencies ? [[s.t("rate", "Exchange rate"), factor > 0 ? shownRate(factor, operator) : ""], [s.t("final_amount", "Final amount"), final > 0 ? posted : ""]] as InfoRow[] : []), [s.t("s_remarks", "Remarks"), draft.remarks]]} />
          </div>
        </div> : <>
          {editing && <p className="note mx-3.5 mb-2">{s.t("edit_note", "When you save, the old entry is reversed and the corrected entry is posted. Both stay in the record.")}</p>}
          <Part number={1} title={s.t("s_category", "Category and entry setup")}>
            <div className="g">
              <Field label={s.t("category", "Category")} required>
                <select data-testid="bpe-category" value={category} className="i" onChange={(event) => { const next = event.target.value as PaymentCategory; setDraft((now) => ({ ...blank(next), reference: now.reference, remarks: now.remarks, files: now.files.filter((file) => file.slot === "slip") })); if (!accounts(next).some((account) => account.id === accountId)) setAccountId(""); }}>
                  {categories.map((item) => <option key={item} value={item}>{bookText(s.t, item)}</option>)}
                </select>
              </Field>
              <Field label={s.t("daily_date", "Daily Payment Date")} required><input data-testid="bpe-date" type="date" max={today()} value={date} onChange={(event) => setDate(event.target.value)} className={cn("i", tried && badDate && "red")} /></Field>
              {text("reference", s.t("ref_voucher", "Reference / Voucher No."))}
              <Field label={s.t("bill_currency", "Bill currency")}><span className="i ro" data-testid="bpe-currency">{bill.billCurrency}</span></Field>
            </div>
          </Part>

          <Part number={2} title={s.t("s_account", "Account selection")}>
            <div className="g two">
              <Field label={purchase ? s.t("dr_account", "DR account") : s.t("cr_account", "CR account")}><span className="i ro"><bdi>{named(fixedAccount) || "—"}</bdi></span></Field>
              <AccountPicker label={purchase ? s.t("cr_account", "CR account") : s.t("dr_account", "DR account")} accounts={list} value={accountId} bad={tried && problems.includes("account")} onPick={setAccountId} pick={s.t("select_account", "Select account")} placeholder={s.t("search", "Search number or name")} none={s.t("no_account", "No account found.")} />
            </div>
          </Part>

          <Part number={3} title={partTitle}>
            {category === "bank" && <>
              <div className="g">
                <Field label={s.t("f_bank", "Bank name")} required>
                  {otherBank || (!masterBankOnly && draft.bankName && !draft.bankId && !banks.some((bank) => bank.bank_name === draft.bankName))
                    ? <input data-testid="bpe-bankName" autoFocus={otherBank} value={draft.bankName ?? ""} onChange={(event) => set({ bankName: event.target.value, bankId: undefined })} className={cn("i", red("bankName"))} dir="auto" />
                    : <select data-testid="bpe-bank" value={draft.bankId ?? ""} className={cn("i", red("bankName"))} onChange={(event) => {
                        if (event.target.value === "other") { setOtherBank(true); set({ bankId: undefined, bankName: "" }); return; }
                        if (event.target.value === "__new") { setNewWhat("bank"); setNewName(""); setNewError(""); return; }
                        set({ bankId: event.target.value || undefined, bankName: banks.find((bank) => bank.id === event.target.value)?.bank_name });
                      }}>
                        <option value="">{s.t("choose_bank", "Choose bank")}</option>
                        {draft.bankId && !banks.some((bank) => bank.id === draft.bankId) && <option value={draft.bankId}>{draft.bankName}</option>}
                        {banks.map((bank) => { const end = String(bank.account_number || bank.iban || "").slice(-4); return <option key={bank.id} value={bank.id}>{bank.bank_name}{end ? ` (••${end})` : ""}</option>; })}
                        {!masterBankOnly && <option value="other">{s.t("other_bank", "Write another bank name")}</option>}
                        <option value="__new">＋ {s.t("new_bank", "New bank")}</option>
                      </select>}
                </Field>
                <Field label={s.t("f_transfer", "Transfer type")} required>
                  <select data-testid="bpe-transferType" value={draft.transferType ?? ""} className={cn("i", red("transferType"))} onChange={(event) => {
                    if (event.target.value === "__new") { setNewWhat("mode"); setNewName(""); setNewError(""); return; }
                    set({ transferType: event.target.value || undefined });
                  }}>
                    <option value="">{s.t("choose", "Choose")}</option>
                    {modes.length
                      ? modes.map((mode) => <option key={mode.id} value={mode.name}>{mode.name}</option>)
                      : TRANSFER_TYPES.map((type) => <option key={type} value={type}>{transferText(s.t, type)}</option>)}
                    {draft.transferType && !modes.some((m) => m.name === draft.transferType) && !(TRANSFER_TYPES as readonly string[]).includes(draft.transferType) && <option value={draft.transferType}>{draft.transferType}</option>}
                    <option value="__new">＋ {s.t("new_transfer_type", "New transfer type")}</option>
                  </select>
                </Field>
                {text("number", numberLabel, { required: true })}
                {text("paymentDate", s.t("f_pay_date", "Payment date"), { required: true, type: "date" })}
                {fileRow("slip", slipLabel)}
              </div>
              {newWhat && (
                <div data-testid="bpe-new" className="note flex flex-wrap items-end gap-2">
                  <Field label={newWhat === "bank" ? s.t("new_bank_name", "New bank name") : s.t("new_transfer_name", "New transfer type name")} required className="min-w-[180px] flex-1">
                    <input autoFocus value={newName} onChange={(event) => setNewName(event.target.value)} className="i" dir="auto" data-testid="bpe-new-name" />
                  </Field>
                  <button type="button" onClick={() => { setNewWhat(null); setNewError(""); }} className="b">{s.t("cancel", "Cancel")}</button>
                  <button type="button" onClick={() => void saveNew()} disabled={newBusy} className="b go" data-testid="bpe-new-save">{newBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{s.t("add", "Add")}</button>
                  {newError && <p role="alert" className="err basis-full">{newError}</p>}
                </div>
              )}
            </>}
            {category === "cash" && <>
              <div className="g">
                {text("receiverName", purchase ? s.t("f_receiver", "Receiver name") : s.t("f_giver", "Name of the person who paid"), { required: true })}
                {text("receiverMobile", s.t("f_mobile", "Mobile number"), { type: "tel", required: mobileRequired || !editing })}
                <Field label={s.t("f_id_type", "ID type")}>
                  <select data-testid="bpe-idType" value={draft.idType ?? ""} className="i" onChange={(event) => set({ idType: (event.target.value || undefined) as Draft["idType"] })}><option value="">{s.t("choose", "Choose")}</option>{ID_TYPES.map((type) => <option key={type} value={type}>{idText(s.t, type)}</option>)}</select>
                </Field>
                {text("idNumber", s.t("f_id_number", "ID number"))}
                {fileRow("id", s.t("id_copy", "ID copy"))}{slip("slip") && fileRow("slip", s.t("slip_cash", "Cash receipt"))}
              </div>
            </>}
            {category === "exchange" && <>
              <div className="g">
                {text("senderName", s.t("f_sender", "Sender name"), { required: true })}{text("senderMobile", s.t("f_sender_mobile", "Sender mobile"), { type: "tel" })}{text("through", s.t("f_through", "Through"))}
                {text("number", numberLabel)}{text("receiverName", s.t("f_receiver", "Receiver name"), { required: true })}{text("receiverMobile", s.t("f_receiver_mobile", "Receiver mobile"), { type: "tel" })}
              </div>
              {text("packageDetails", s.t("f_package", "Package details"))}{fileRow("slip", s.t("slip_exchange", "Exchange slip"))}
            </>}
            {category === "business" && <>
              <div className="g">{text("customerName", s.t("f_invoice_name", "Invoice name"), { required: true })}{text("number", s.t("f_invoice_no", "Invoice number"), { required: !editing })}{fileRow("slip", slipLabel)}</div>
            </>}
            {fileError && <p role="alert" className="err">{fileError}</p>}
          </Part>

          <Part number={4} title={s.t("s_amount", "Amount and posting")}>
            <div className="am">
              <Field label={s.t("amount", "Amount")} required className="big"><span className="mn" dir="ltr"><input data-testid="bpe-amount" inputMode="decimal" dir="ltr" placeholder="0.00" value={amount} onChange={(event) => setAmount(event.target.value)} className={cn("i", tried && (problems.includes("amount") || problems.includes("over")) && "red")} /><b aria-hidden>{bill.billCurrency}</b></span></Field>
              {twoCurrencies && <div className="rt">
                <Field label={s.t("rate_short", "Rate")} required><input data-testid="bpe-rate" inputMode="decimal" dir="ltr" readOnly={rateLocked} value={rate} onChange={(event) => setRate(event.target.value)} className={cn("i", rateLocked && "ro", tried && problems.includes("rate") && "red")} /></Field>
                <Field label="× / ÷"><select data-testid="bpe-operator" dir="ltr" disabled={rateLocked} value={operator} onChange={(event) => setOperator(event.target.value as FxOperator)} className={cn("i", rateLocked && "ro")}><option value="mul">×</option><option value="div">÷</option></select></Field>
              </div>}
              {twoCurrencies && <div className="l big"><span>{s.t("final_amount", "Final amount")}</span><span className="mn" dir="ltr"><output className="i ro" data-testid="bpe-final">{money2(final)}</output><b>{bill.finalCurrency}</b></span></div>}
              <div className="l ps"><span>{s.t("posting_side", "Posting Side")}</span><span className="i ro">{purchase ? `DR · ${s.t("debit", "Debit")}` : `CR · ${s.t("credit", "Credit")}`}</span></div>
            </div>
          </Part>

          <Part number={5} title={s.t("s_remarks", "Remarks")}>
            <div className="rm">
              <textarea data-testid="bpe-remarks" aria-label={s.t("s_remarks", "Remarks")} rows={2} maxLength={600} value={draft.remarks ?? ""} onChange={(event) => set({ remarks: event.target.value })} className="i" dir="auto" />
              <span><VoiceDictateButton context="accounts" value={draft.remarks ?? ""} onChange={(v) => set({ remarks: v.slice(0, 600) })} /></span>
            </div>
          </Part>
        </>}
      </div>
    </PaymentWindow>
  );
}
