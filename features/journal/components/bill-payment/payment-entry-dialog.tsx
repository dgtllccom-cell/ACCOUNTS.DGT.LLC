"use client";

import { VoiceDictateButton } from "@/components/voice-dictate-button";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Banknote, BookOpen, Briefcase, ChevronDown, Coins, Download, Landmark, Layers, Loader2, Lock, Paperclip, Pencil, Plus, RotateCcw, Save, Search, Users, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { entryProblems, factorOf, parseAmount, typedRate, type BillAccount, type BillPaymentBill } from "@/lib/payments/bill-payment-model";
import { ID_TYPES, missingEntryFields, PAYMENT_CATEGORIES, TRANSFER_TYPES, type PaymentCategory, type PaymentEntryDetails, type PaymentEntryFile } from "@/lib/payments/entry-details";
import { bookText, idText, kindText, money2, shownRate, Tag, transferText } from "./bill-payment-screen";
import { PaymentWindow } from "./payment-window";
import { listTransferModes, createTransferMode, type TransferMode } from "@/features/settings/transfer-mode-api";

export type PickAccount = BillAccount & { id: string };
type Draft = Partial<Omit<PaymentEntryDetails, "files">> & { files: PaymentEntryFile[] };
export type PaymentEntryValues = { entry: PaymentEntryDetails; accountId: string; amount: number; rate: number };
export type EditedPayment = { id: string; entry: Draft; accountId: string; amount: number; factor: number };
type Bank = { id: string; bank_name: string; account_number?: string | null; iban?: string | null };

const INPUT = "h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 text-[15px] text-slate-900 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-200 dark:border-slate-600 dark:bg-slate-950 dark:text-white";
const RED = "border-red-600 bg-red-50 dark:bg-red-950/40";
const OUTLINE = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-400 bg-white px-4 text-sm font-bold text-slate-900 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-white";

function Field({ label, required, children, className }: { label: string; required?: boolean; children: React.ReactNode; className?: string }) {
  return <label className={cn("block min-w-0", className)}><span className="mb-1 block text-[13px] font-semibold text-slate-700 dark:text-slate-300">{label}{required && <span className="text-red-700"> *</span>}</span>{children}</label>;
}
function Part({ number, icon, title, children, highlight }: { number: number; icon: React.ReactNode; title: string; children: React.ReactNode; highlight?: boolean }) {
  return (
    <section className={cn("space-y-3 rounded-xl border bg-white p-3.5 dark:bg-slate-900 sm:p-4", highlight ? "border-blue-300 ring-[3px] ring-blue-100 dark:border-blue-800 dark:ring-blue-950" : "border-slate-200 dark:border-slate-700")}>
      <h3 className="flex items-center gap-2.5 text-base font-bold text-slate-900 dark:text-white"><span className="grid h-7 w-7 place-items-center rounded-full bg-blue-700 text-sm text-white">{number}</span><span className="text-blue-700 dark:text-blue-300">{icon}</span>{title}</h3>
      {children}
    </section>
  );
}
function Side({ tone, icon, title, rows }: { tone: string; icon: React.ReactNode; title: string; rows: Array<[string, React.ReactNode]> }) {
  return (
    <section className={cn("rounded-xl border border-t-4 border-slate-200 p-4 dark:border-slate-700", tone)}>
      <h3 className="mb-2 flex items-center gap-2.5 text-base font-bold text-slate-900 dark:text-white">{icon}{title}</h3>
      <dl className="space-y-2">{rows.map(([label, value]) => <div key={label} className="flex justify-between gap-3 text-sm"><dt className="text-slate-600 dark:text-slate-400">{label}</dt><dd className="min-w-0 break-words text-end font-bold text-slate-900 dark:text-white"><bdi>{value || "—"}</bdi></dd></div>)}</dl>
    </section>
  );
}

function AccountPicker({ label, accounts, value, bad, onPick, placeholder, none }: { label: string; accounts: PickAccount[]; value: string; bad: boolean; onPick: (id: string) => void; placeholder: string; none: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const chosen = accounts.find((account) => account.id === value);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = accounts.filter((account) => words.every((word) => `${account.no} ${account.name} ${account.company ?? ""} ${account.branch ?? ""}`.toLowerCase().includes(word)));
  return (
    <div>
      <span className="mb-1 block text-[13px] font-semibold text-slate-700 dark:text-slate-300">{label}<span className="text-red-700"> *</span></span>
      <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={label} data-testid="bpe-account" onClick={() => setOpen(!open)} className={cn(INPUT, "flex items-center gap-2.5 text-start", bad && RED)}>
        <Search className="h-5 w-5 shrink-0 text-blue-700 dark:text-blue-300" />
        <span className="min-w-0 flex-1 truncate">{chosen ? <><b><bdi>{chosen.no}</bdi></b> <bdi>{chosen.name}</bdi></> : <span className="text-slate-600 dark:text-slate-400">{placeholder}</span>}</span>
        <ChevronDown className="h-5 w-5 shrink-0" />
      </button>
      {open && (
        <div className="mt-1.5 overflow-hidden rounded-xl border border-slate-400 bg-white shadow-lg dark:border-slate-600 dark:bg-slate-950">
          <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={placeholder} aria-label={placeholder} data-testid="bpe-account-search" className="h-11 w-full border-b border-slate-300 bg-transparent px-3 text-[15px] outline-none dark:border-slate-700 dark:text-white"
            onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); setOpen(false); } if (event.key === "Enter" && found[0]) { event.preventDefault(); onPick(found[0].id); setOpen(false); setQuery(""); } }} />
          <ul role="listbox" aria-label={label} className="max-h-64 overflow-y-auto">
            {found.slice(0, 80).map((account) => (
              <li key={account.id} role="option" aria-selected={account.id === value}>
                <button type="button" onClick={() => { onPick(account.id); setOpen(false); setQuery(""); }} className="flex min-h-12 w-full items-center gap-3 border-t border-slate-100 px-3 py-1.5 text-start hover:bg-blue-50 dark:border-slate-800 dark:hover:bg-slate-800">
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-slate-900 dark:text-white"><bdi>{account.no}</bdi> <bdi>{account.name}</bdi></span><span className="block truncate text-xs text-slate-600 dark:text-slate-400"><bdi>{[account.company, account.branch].filter(Boolean).join(" · ")}</bdi></span></span>
                  {account.balance != null && <span className="whitespace-nowrap text-xs font-bold text-slate-700 dark:text-slate-300"><bdi>{money2(account.balance)} {account.currency}</bdi></span>}
                </button>
              </li>
            ))}
            {!found.length && <li className="p-4 text-center text-sm text-slate-600 dark:text-slate-400">{none}</li>}
          </ul>
        </div>
      )}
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
  const startRate = String(typedRate(editing?.factor ?? bill.factor, bill.operator));
  const [rate, setRate] = useState(startRate);
  const [tried, setTried] = useState(false);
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
  const factor = twoCurrencies ? factorOf(parseAmount(rate), bill.operator) : 1;
  const value = typed > 0 ? typed : 0;
  const final = Math.round(value * factor * 100) / 100;
  const before = { paid: bill.paid - (editing?.amount ?? 0), paidFinal: bill.paidFinal - (editing ? editing.amount * editing.factor : 0) };
  const beforeFinal = Math.max(0, bill.totalFinal - before.paidFinal);
  const most = Math.min(limit, stageLimit ?? limit);
  const left = Math.max(0, limit - value);
  const problems = entryProblems({ amount, rate, needsRate: twoCurrencies, accountId: picked ? accountId : "", balance: most });
  const missing = new Set<string>(missingEntryFields({ ...draft, category }));
  if (mobileRequired && category === "cash" && String(draft.receiverMobile ?? "").replace(/\D/g, "").length < 5) missing.add("receiverMobile");
  if (masterBankOnly && category === "bank" && !draft.bankId) missing.add("bankName");
  if (category === "bank" && !String(draft.paymentDate ?? "").trim()) missing.add("paymentDate");
  const red = (key: string) => (tried && missing.has(key) ? RED : "");
  const purchase = bill.side === "purchase";
  const mine = purchase ? "CR" : "DR"; const theirs = purchase ? "DR" : "CR";
  const closed = busy || uploading !== null;

  const clear = () => { setDraft(blank(category)); setAccountId(""); setAmount(""); setRate(String(typedRate(bill.factor, bill.operator))); setTried(false); setOtherBank(false); setFileError(""); };
  async function save(another: boolean) {
    setTried(true);
    if (problems.length || missing.size) return;
    const done = await onSave({ entry: { ...draft, category, bankId: undefined } as PaymentEntryDetails, accountId, amount: typed, rate: twoCurrencies ? parseAmount(rate) : 1 }, another);
    if (done && another) clear();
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
      <input data-testid={`bpe-${key}`} type={options.type ?? "text"} value={String(draft[key] ?? "")} onChange={(event) => set({ [key]: event.target.value } as Partial<Draft>)} className={cn(INPUT, red(key))} dir="auto" />
    </Field>
  );
  const fileRow = (slot: "slip" | "id", title: string) => {
    const file = draft.files.find((item) => item.slot === slot);
    const href = file ? local[file.key] ?? (editing ? `/api/erp/payment-entries/${editing.id}/file?slot=${slot}` : "") : "";
    return (
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="min-w-[130px] flex-1 text-sm font-semibold text-slate-700 dark:text-slate-300">{title}{file && <span className="block truncate text-xs font-normal text-slate-600 dark:text-slate-400"><bdi>{file.name}</bdi></span>}</span>
        <label className={cn(OUTLINE, "cursor-pointer border-blue-700 text-blue-800 dark:text-blue-300")}>
          {uploading === slot ? <Loader2 className="h-5 w-5 animate-spin" /> : <Paperclip className="h-5 w-5" />}{file ? s.t("change_file", "Change file") : s.t("attach", "Attach file")}
          <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" data-testid={`bpe-file-${slot}`} disabled={closed} onChange={(event) => { const chosen = event.target.files?.[0]; event.target.value = ""; void attach(slot, chosen); }} />
        </label>
        {href ? <a className={OUTLINE} href={href} download={file!.name}><Download className="h-5 w-5" />{s.t("download", "Download")}</a>
          : <button type="button" disabled className={OUTLINE}><Download className="h-5 w-5" />{s.t("download", "Download")}</button>}
      </div>
    );
  };
  // Demo "Payment entry — Bank details": every details section uses the same 4-column field grid (1 on phones, 2 on tablets).
  const grid = "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4";
  const detailsIcon = category === "cash" ? <Banknote className="h-5 w-5" /> : category === "business" ? <Briefcase className="h-5 w-5" /> : <Landmark className="h-5 w-5" />;
  const accountRows = (account?: BillAccount, balance?: boolean): Array<[string, React.ReactNode]> => [
    [s.t("account_name", "Account name"), account?.name], [s.t("account_no", "Account no."), account?.no], [s.t("account_type", "Account type"), account?.type], [s.t("branch", "Branch"), account?.branch],
    balance ? [s.t("current_balance", "Current balance"), account?.balance == null ? "" : `${money2(account.balance)} ${account.currency ?? ""}`] : [s.t("company", "Company"), account?.company],
  ];
  const statusRow = (label: string, a: number, b: number, tone = "") => (
    <tr><th scope="row" className={cn("py-1.5 text-start font-normal text-slate-600 dark:text-slate-400", tone)}>{label}</th><td className={cn("py-1.5 text-end font-bold tabular-nums text-slate-900 dark:text-white", tone)}>{money2(a)}</td>{twoCurrencies && <td className={cn("py-1.5 ps-3 text-end font-bold tabular-nums text-slate-900 dark:text-white", tone)}>{money2(b)}</td>}</tr>
  );
  const numberLabel = category === "bank"
    ? draft.transferType === "cheque" ? s.t("n_cheque", "Cheque number") : draft.transferType === "mobile" ? s.t("n_mobile", "Mobile transfer number") : s.t("n_bank", "Transfer number")
    : category === "business" ? s.t("n_business", "Bill or reference number") : s.t("n_bank", "Transfer number");

  return (
    <PaymentWindow dir={s.dir} busy={closed} onClose={onClose} closeLabel={s.t("close", "Close")}
      title={editing ? s.t("title_edit", "Edit Roznamcha entry") : s.t("title_new", "New Roznamcha entry")} subtitle={`${kindText(s.t, bill.side, bill.kind)} · ${bill.billNo}`}
      footer={<>
        <button type="button" className={OUTLINE} disabled={closed} onClick={clear}><RotateCcw className="h-5 w-5" />{s.t("clear", "Clear")}</button>
        <button type="button" className={OUTLINE} disabled={closed} onClick={onClose}><X className="h-5 w-5" />{s.t("cancel", "Cancel")}</button>
        <span className="flex-1" />
        {!editing && <button type="button" data-testid="bpe-save-new" className={cn(OUTLINE, "border-blue-700 text-blue-800 dark:text-blue-300")} disabled={closed} onClick={() => void save(true)}><Plus className="h-5 w-5" />{s.t("save_new", "Save and new")}</button>}
        <button type="button" data-testid="bpe-save" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50" disabled={closed} onClick={() => void save(false)}>
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-5 w-5" />}{editing ? s.t("save_change", "Save change") : s.t("save", "Save entry")}</button>
      </>}>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[2fr_1.2fr]" data-testid="bpe-dialog">
        <div className="min-w-0 space-y-4">
          {(error || (tried && (problems.length > 0 || missing.size > 0))) && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800 dark:bg-red-950 dark:text-red-200">
            {error || (problems.includes("over") ? `${s.t("over", "The amount is more than the balance")}: ${money2(most)} ${bill.billCurrency}` : s.t("fill_red", "Fill in the red boxes, then save."))}</p>}
          {saved && !error && <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{saved}</p>}
          {editing && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">{s.t("edit_note", "When you save, the old entry is reversed and the corrected entry is posted. Both stay in the record.")}</p>}

          <Part number={1} icon={<Layers className="h-5 w-5" />} title={s.t("s_category", "Category and entry setup")}>
            <div className={grid}>
              <Field label={s.t("category", "Category")} required>
                <select data-testid="bpe-category" value={category} className={INPUT} onChange={(event) => { const next = event.target.value as PaymentCategory; setDraft((now) => ({ ...blank(next), reference: now.reference, remarks: now.remarks, files: now.files.filter((file) => file.slot === "slip") })); if (!accounts(next).some((account) => account.id === accountId)) setAccountId(""); }}>
                  {categories.map((item) => <option key={item} value={item}>{bookText(s.t, item)}</option>)}
                </select>
              </Field>
              {text("reference", s.t("f_reference", "Reference no."))}
              <Field label={s.t("bill_currency", "Bill currency")}><span className={cn(INPUT, "flex items-center gap-2 bg-slate-200 font-bold dark:bg-slate-800")} data-testid="bpe-currency"><Lock className="h-4 w-4" />{bill.billCurrency}</span></Field>
            </div>
          </Part>

          <Part number={2} icon={<Users className="h-5 w-5" />} title={s.t("s_account", "Account selection")}>
            <AccountPicker label={purchase ? s.t("cr_search", "CR account: search number or name") : s.t("dr_search", "DR account: search number or name")} accounts={list} value={accountId} bad={tried && problems.includes("account")} onPick={setAccountId} placeholder={s.t("search", "Search number or name")} none={s.t("no_account", "No account found.")} />
            {picked && (
              <div role="status" data-testid="bpe-picked-account" className="mt-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100">
                <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">{s.t("selected_account", "Selected account")}</div>
                <div className="mt-0.5 font-bold" dir="auto">{picked.no} · {picked.name}</div>
                <div className="mt-0.5 text-xs">{[picked.type, picked.branch, picked.balance == null ? "" : `${money2(picked.balance)} ${picked.currency ?? ""}`].filter(Boolean).join(" · ")}</div>
              </div>
            )}
          </Part>

          <Part number={3} highlight icon={detailsIcon} title={category === "bank" ? s.t("s_bank", "Bank details") : category === "cash" ? s.t("s_cash", "Cash details") : category === "exchange" ? s.t("s_exchange", "Exchange transfer details") : s.t("s_business", "Business customer details")}>
            {category === "bank" && <>
              <div className={grid}>
                <Field label={s.t("f_bank", "Bank name")} required>
                  {otherBank || (!masterBankOnly && draft.bankName && !draft.bankId && !banks.some((bank) => bank.bank_name === draft.bankName))
                    ? <input data-testid="bpe-bankName" autoFocus={otherBank} value={draft.bankName ?? ""} onChange={(event) => set({ bankName: event.target.value, bankId: undefined })} className={cn(INPUT, red("bankName"))} dir="auto" />
                    : <select data-testid="bpe-bank" value={draft.bankId ?? ""} className={cn(INPUT, red("bankName"))} onChange={(event) => {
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
                  <select data-testid="bpe-transferType" value={draft.transferType ?? ""} className={cn(INPUT, red("transferType"))} onChange={(event) => {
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
              </div>
              {newWhat && (
                <div data-testid="bpe-new" className="flex flex-wrap items-end gap-2 rounded-lg border border-blue-200 bg-blue-50/60 p-3 dark:border-blue-900 dark:bg-blue-950/30">
                  <Field label={newWhat === "bank" ? s.t("new_bank_name", "New bank name") : s.t("new_transfer_name", "New transfer type name")} required className="min-w-[180px] flex-1">
                    <input autoFocus value={newName} onChange={(event) => setNewName(event.target.value)} className={INPUT} dir="auto" data-testid="bpe-new-name" />
                  </Field>
                  <button type="button" onClick={() => { setNewWhat(null); setNewError(""); }} className={OUTLINE}>{s.t("cancel", "Cancel")}</button>
                  <button type="button" onClick={() => void saveNew()} disabled={newBusy} className={cn(OUTLINE, "border-blue-700 bg-blue-700 text-white hover:bg-blue-800")} data-testid="bpe-new-save">{newBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}{s.t("add", "Add")}</button>
                  {newError && <p role="alert" className="basis-full text-sm font-semibold text-red-700">{newError}</p>}
                </div>
              )}
              {fileRow("slip", s.t("slip_bank", "Transfer slip"))}
            </>}
            {category === "cash" && <>
              <div className={grid}>
                {text("receiverName", purchase ? s.t("f_receiver", "Receiver name") : s.t("f_giver", "Name of the person who paid"), { required: true })}
                {text("receiverMobile", s.t("f_mobile", "Mobile number"), { type: "tel", required: mobileRequired })}
                <Field label={s.t("f_id_type", "ID type")}>
                  <select data-testid="bpe-idType" value={draft.idType ?? ""} className={INPUT} onChange={(event) => set({ idType: (event.target.value || undefined) as Draft["idType"] })}><option value="">{s.t("choose", "Choose")}</option>{ID_TYPES.map((type) => <option key={type} value={type}>{idText(s.t, type)}</option>)}</select>
                </Field>
                {text("idNumber", s.t("f_id_number", "ID number"))}
              </div>
              {fileRow("id", s.t("id_picture", "ID picture"))}{fileRow("slip", s.t("slip_cash", "Cash receipt"))}
            </>}
            {category === "exchange" && <>
              <div className={grid}>
                {text("senderName", s.t("f_sender", "Sender name"), { required: true })}{text("senderMobile", s.t("f_sender_mobile", "Sender mobile"), { type: "tel" })}{text("through", s.t("f_through", "Through"))}
                {text("number", numberLabel)}{text("receiverName", s.t("f_receiver", "Receiver name"), { required: true })}{text("receiverMobile", s.t("f_receiver_mobile", "Receiver mobile"), { type: "tel" })}
              </div>
              {text("packageDetails", s.t("f_package", "Package details"))}{fileRow("slip", s.t("slip_exchange", "Exchange slip"))}
            </>}
            {category === "business" && <>
              <div className={grid}>{text("customerName", s.t("f_invoice_name", "Invoice name"), { required: true })}{text("number", s.t("f_invoice_no", "Invoice number"))}</div>
              {fileRow("slip", s.t("slip_business", "Document"))}
            </>}
            {fileError && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">{fileError}</p>}
          </Part>

          <Part number={4} icon={<Coins className="h-5 w-5" />} title={s.t("s_amount", "Amount and posting")}>
            <div className={cn("grid gap-3", twoCurrencies && "sm:grid-cols-3")}>
              <Field label={`${s.t("amount", "Amount")} (${bill.billCurrency})`} required><input data-testid="bpe-amount" inputMode="decimal" dir="ltr" value={amount} onChange={(event) => setAmount(event.target.value)} className={cn(INPUT, "h-12 text-end text-lg font-bold tabular-nums", tried && (problems.includes("amount") || problems.includes("over")) && RED)} /></Field>
              {twoCurrencies && <Field label={s.t("rate", "Exchange rate")} required><span className="relative block"><span aria-hidden className="absolute left-3 top-2.5 text-lg font-bold">{bill.operator === "div" ? "÷" : "×"}</span><input data-testid="bpe-rate" inputMode="decimal" dir="ltr" readOnly={rateLocked} value={rate} onChange={(event) => setRate(event.target.value)} className={cn(INPUT, "h-12 pl-9 text-center text-lg font-bold tabular-nums", rateLocked && "bg-slate-200 dark:bg-slate-800", tried && problems.includes("rate") && RED)} /></span></Field>}
              {twoCurrencies && <div><span className="mb-1 block text-[13px] font-semibold text-slate-700 dark:text-slate-300">{s.t("final_amount", "Final amount")} ({bill.finalCurrency})</span><output data-testid="bpe-final" dir="ltr" className="flex h-12 items-center justify-end rounded-lg bg-emerald-100 px-3 text-xl font-extrabold tabular-nums text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{money2(final)}</output></div>}
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-900 dark:text-white">
              {([[mine, picked], [theirs, fixedAccount]] as Array<["DR" | "CR", BillAccount | undefined]>).map(([side, account]) => <span key={side} className="inline-flex flex-wrap items-center gap-1.5"><Tag side={side} /><b><bdi>{account?.no || "—"}</bdi></b> <bdi>{account?.name}</bdi> <bdi>{money2(final)} {bill.finalCurrency}</bdi></span>)}
            </div>
          </Part>

          <Part number={5} icon={<Pencil className="h-5 w-5" />} title={s.t("s_remarks", "Remarks")}>
            <div className="relative">
            <textarea data-testid="bpe-remarks" aria-label={s.t("s_remarks", "Remarks")} rows={2} maxLength={600} value={draft.remarks ?? ""} onChange={(event) => set({ remarks: event.target.value })} placeholder={s.t("remarks_ph", "Write remarks or details (optional)")} className={cn(INPUT, "h-auto min-h-[68px] py-2 pe-10")} dir="auto" />
              <span className="absolute top-1.5 end-1.5"><VoiceDictateButton context="accounts" value={draft.remarks ?? ""} onChange={(v) => set({ remarks: v.slice(0, 600) })} /></span>
            </div>
          </Part>
        </div>

        <div className="min-w-0 space-y-4">
          {(purchase ? ["mine", "fixed"] : ["fixed", "mine"]).map((which) => which === "mine"
            ? <Side key="mine" tone={purchase ? "border-t-blue-700" : "border-t-red-700"} icon={<BookOpen className="h-5 w-5 text-blue-700 dark:text-blue-300" />} title={purchase ? s.t("cr_details", "CR account details") : s.t("dr_details", "DR account details")} rows={accountRows(picked, true)} />
            : <Side key="fixed" tone={purchase ? "border-t-red-700" : "border-t-blue-700"} icon={<Lock className="h-5 w-5 text-slate-700 dark:text-slate-300" />} title={purchase ? s.t("dr_details", "DR account details") : s.t("cr_details", "CR account details")} rows={accountRows(fixedAccount)} />)}
          <section className="overflow-hidden rounded-xl border border-t-4 border-slate-200 border-t-emerald-700 dark:border-slate-700">
            <div className="p-4 pb-2">
              <h3 className="mb-1 text-base font-bold text-slate-900 dark:text-white">{s.t("final_status", "Final status")}</h3>
              <table className="w-full text-sm" dir={s.dir}><thead><tr className="text-[13px] text-slate-600 dark:text-slate-400"><td /><th className="!px-0 !text-end font-bold">{bill.billCurrency}</th>{twoCurrencies && <th className="!pe-0 ps-3 !text-end font-bold">{bill.finalCurrency}</th>}</tr></thead>
                <tbody>
                  {statusRow(purchase ? s.t("total_purchase", "Total purchase") : s.t("total_sale", "Total sale"), bill.total, bill.totalFinal)}
                  {twoCurrencies && <tr className="bg-blue-50 text-blue-900 dark:bg-blue-950 dark:text-blue-200"><th scope="row" className="px-2 py-1.5 text-start font-bold">{s.t("rate", "Exchange rate")}</th><td colSpan={2} className="px-2 py-1.5 text-end font-bold"><bdi dir="ltr">{shownRate(bill.factor, bill.operator)}</bdi></td></tr>}
                  {statusRow(s.t("paid", "Paid"), before.paid, before.paidFinal, "!text-emerald-700 dark:!text-emerald-300")}
                  {statusRow(s.t("balance", "Balance"), limit, beforeFinal, "!text-red-700 dark:!text-red-300")}
                </tbody></table>
            </div>
            <table className="w-full bg-red-50 text-sm dark:bg-red-950/40" style={{ borderCollapse: "separate", borderSpacing: "0", padding: "4px 16px 10px" }}><tbody>
              {statusRow(s.t("this_entry", "This entry"), value, final, "!text-blue-800 dark:!text-blue-300 !font-bold")}
              {statusRow(s.t("balance_left", "Balance left"), left, left <= 0.005 ? 0 : Math.max(0, beforeFinal - final), "!text-red-700 dark:!text-red-300 !font-bold")}
            </tbody></table>
          </section>
        </div>
      </div>
    </PaymentWindow>
  );
}
