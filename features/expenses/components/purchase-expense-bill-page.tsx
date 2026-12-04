"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Lock, Plus, Printer, Save, Trash2, Unlock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { apiFetch, apiGet } from "@/lib/api/client";
import { printStore } from "@/lib/store/print-store";
import { calculateExpenseLine, type ExpenseLineResult, type TaxMode } from "@/lib/finance/expense-line-calculator";
import {
  PURCHASE_EXPENSE_BILL_MODE,
  PURCHASE_EXPENSE_NAME_SUGGESTIONS,
  isPurchaseExpenseKind,
  projectedLedgerBalance,
  purchaseExpenseKindKey,
  type PurchaseExpenseKind
} from "@/lib/finance/purchase-expense-bill";
import { KIND_FALLBACK, KIND_ICON } from "@/features/expenses/components/purchase-expense-add-flow";
import type { LedgerLookupRow } from "@/lib/services/ledger-report-service";

type Row = {
  key: string;
  details: string;
  qty: number;
  unitPrice: number;
  currency: string;
  exchangeRate: number;
  taxOn: boolean;
  taxCode: string | null;
  taxPct: number;
  calc: ExpenseLineResult;
};

type LinkedBill = {
  id: string;
  serialNo: string;
  billDate: string | null;
  billName: string;
  expenseKind: string;
  referenceNo: string | null;
  baseCurrency: string;
  grandTotal: number;
  transferred: boolean;
  journalNo: string | null;
  debitLedgerId: string | null;
  creditLedgerId: string | null;
  branchName: string;
  countryName: string;
  createdByName: string;
  lines?: Array<{ rowSerial: number; details: string; qty: number; unitPrice: number; amount: number; currency: string; exchangeRate: number; taxOn: boolean; taxMode: TaxMode; taxCode: string | null; taxPct: number }>;
};

function money(n: number | null | undefined) {
  return Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtDate(d: string | null | undefined) {
  return d ? new Date(d).toLocaleDateString("en-GB") : "—";
}
function esc(v: unknown) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function newKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

function KV({ k, v, strong }: { k: string; v: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 py-0.5 text-xs">
      <span className="shrink-0 text-slate-500">{k}</span>
      <span className={`text-end ${strong ? "font-black" : "font-semibold"} text-slate-800 dark:text-slate-100`}>{v ?? "—"}</span>
    </div>
  );
}

function Panel({ title, accent, children, badge }: { title: string; accent: string; children: React.ReactNode; badge?: React.ReactNode }) {
  return (
    <section className={`rounded-xl border border-t-4 ${accent} bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-black uppercase tracking-wide text-slate-700 dark:text-slate-200">{title}</h3>
        {badge}
      </div>
      {children}
    </section>
  );
}

/**
 * Purchase Expenses — the expense bill page (steps 5–6 of the owner brief).
 *
 * The bill is an ordinary Expenses Bill linked to the purchase bill: saved through POST /api/erp/expenses and transferred
 * through the existing balanced POST /api/erp/expenses/transfer (Dr = debit account, Cr = credit account). No new posting.
 */
export function PurchaseExpenseBillPage({ billExpenseId, lang: langProp }: { billExpenseId: string; lang?: string }) {
  const s = useErpScreen("pexp", langProp);
  const scope = useErpScope();
  const router = useRouter();

  const [params] = useState(() => (typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search)));
  const editId = params.get("expenseBillId");
  const initialKind = params.get("kind");

  const [data, setData] = useState<any>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [ledgers, setLedgers] = useState<LedgerLookupRow[]>([]);
  const [recent, setRecent] = useState<LinkedBill[]>([]);

  const [kind, setKind] = useState<PurchaseExpenseKind>(isPurchaseExpenseKind(initialKind) ? initialKind : "other");
  const [billName, setBillName] = useState(params.get("name") || "");
  const [billDate, setBillDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [referenceNo, setReferenceNo] = useState("");
  const [debitLedgerId, setDebitLedgerId] = useState("");
  const [creditLedgerId, setCreditLedgerId] = useState("");
  const [locked, setLocked] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [savedId, setSavedId] = useState<string | null>(editId);
  const [savedSerial, setSavedSerial] = useState<string | null>(null);

  const [entry, setEntry] = useState({ details: "", qty: "1", unitPrice: "", amount: "", currency: "", exchangeRate: "", taxOn: false, taxCode: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "transfer" | null>(null);

  const be = data?.billExpense;
  const src = data?.sourceBill;
  const baseCurrency: string = (be?.functionalCurrency || "").toUpperCase();
  const taxOptions: Array<{ code: string; name: string; rate: number }> = be?.taxOptions ?? [];

  const loadRecent = useCallback(async () => {
    try {
      const r = await apiGet<{ rows: LinkedBill[] }>(`/api/erp/bill-expenses/purchase-expense-bills?billExpenseIds=${billExpenseId}`);
      setRecent(r.rows || []);
    } catch {
      setRecent([]);
    }
  }, [billExpenseId]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const d = await apiGet<any>(`/api/erp/bill-expenses/${billExpenseId}`);
        if (!active) return;
        setData(d);
        setEntry((e) => ({ ...e, currency: e.currency || (d.billExpense.functionalCurrency || "").toUpperCase() }));
        const { listLedgerReportLedgers } = await import("@/features/reports/ledger-report/ledger-report-api");
        const res = await listLedgerReportLedgers({ reportScope: "super_admin", countryId: d.billExpense.countryId, limit: 2000 }).catch(() => null);
        if (active && res) setLedgers(Array.isArray(res.ledgers) ? res.ledgers : []);
      } catch (e) {
        if (active) setLoadErr(e instanceof Error ? e.message : String(e));
      }
    })();
    void loadRecent();
    return () => { active = false; };
  }, [billExpenseId, loadRecent]);

  // Editing an existing (not yet transferred) bill: load its header and rows.
  useEffect(() => {
    if (!editId || !baseCurrency) return;
    (async () => {
      try {
        const r = await apiGet<{ rows: LinkedBill[] }>(`/api/erp/bill-expenses/purchase-expense-bills?id=${editId}`);
        const b = r.rows?.[0];
        if (!b) return;
        if (isPurchaseExpenseKind(b.expenseKind)) setKind(b.expenseKind);
        setBillName(b.billName);
        if (b.billDate) setBillDate(String(b.billDate).slice(0, 10));
        setReferenceNo(b.referenceNo || "");
        setDebitLedgerId(b.debitLedgerId || "");
        setCreditLedgerId(b.creditLedgerId || "");
        setSavedSerial(b.serialNo);
        setLocked(true);
        setRows(
          (b.lines || []).map((l) => {
            const taxMode: TaxMode = l.taxOn ? (l.taxMode === "inclusive" ? "inclusive" : "exclusive") : "exempt";
            const rate = l.currency.toUpperCase() === baseCurrency ? 1 : l.exchangeRate;
            return {
              key: newKey(), details: l.details, qty: l.qty, unitPrice: l.unitPrice, currency: l.currency, exchangeRate: rate,
              taxOn: l.taxOn, taxCode: l.taxCode, taxPct: l.taxPct,
              calc: calculateExpenseLine({ qty: l.qty || null, unitPrice: l.unitPrice || null, amount: l.amount, currency: l.currency, baseCurrency, operation: "*", exchangeRate: rate, taxMode, taxPct: l.taxPct })
            };
          })
        );
      } catch {
        /* the page still works as a new bill */
      }
    })();
  }, [editId, baseCurrency]);

  // Debit account defaults to the purchase party's own account (prototype: "AUTO — purchase account of the linked bill").
  const partyLedger = useMemo(() => {
    const no = String(be?.partyAccountNo || "").trim().toLowerCase();
    if (!no) return null;
    return ledgers.find((l) => [l.accountCode, l.ledgerCode, l.rawAccountCode, l.manualReferenceNumber, l.customerNumber].some((c) => String(c || "").trim().toLowerCase() === no)) ?? null;
  }, [ledgers, be?.partyAccountNo]);
  useEffect(() => {
    if (!debitLedgerId && partyLedger && !editId) setDebitLedgerId(partyLedger.ledgerId);
  }, [partyLedger, debitLedgerId, editId]);

  const branchLedgers = useMemo(
    () => ledgers.filter((l) => l.isActive !== false && (!l.cityBranchId || !be?.cityBranchId || l.cityBranchId === be.cityBranchId)),
    [ledgers, be?.cityBranchId]
  );
  const debitLedger = ledgers.find((l) => l.ledgerId === debitLedgerId) ?? null;
  const creditLedger = ledgers.find((l) => l.ledgerId === creditLedgerId) ?? null;

  const grandTotal = useMemo(() => Math.round(rows.reduce((a, r) => a + r.calc.grandAmount, 0) * 100) / 100, [rows]);

  // Live calculation of the entry row (the same calculator the server re-runs).
  const entryCurrency = entry.currency.trim().toUpperCase();
  const entrySame = !!baseCurrency && entryCurrency === baseCurrency;
  const pickedTax = taxOptions.find((o) => o.code === entry.taxCode);
  const entryCalc = useMemo(() => {
    if (!baseCurrency || !entryCurrency) return null;
    const qty = Number(entry.qty) || 0;
    const price = Number(entry.unitPrice) || 0;
    const typed = Number(entry.amount) || 0;
    if (!(qty > 0 && price > 0) && !(typed > 0)) return null;
    try {
      return calculateExpenseLine({
        qty: qty > 0 && price > 0 ? qty : null,
        unitPrice: qty > 0 && price > 0 ? price : null,
        amount: typed,
        currency: entryCurrency,
        baseCurrency,
        operation: "*",
        exchangeRate: entrySame ? 1 : Number(entry.exchangeRate) || null,
        taxMode: entry.taxOn ? "exclusive" : "exempt",
        taxPct: entry.taxOn ? pickedTax?.rate ?? 0 : 0
      });
    } catch {
      return null;
    }
  }, [entry, entryCurrency, baseCurrency, entrySame, pickedTax?.rate]);

  function addRow() {
    setErr(null);
    if (!locked) return setErr(s.t("v_lock_first", "Lock the header first, then add rows."));
    if (!entry.details.trim()) return setErr(s.t("v_details", "Write the item or expense details."));
    if (!entrySame && !(Number(entry.exchangeRate) > 0)) return setErr(s.t("v_rate", "Exchange rate must be greater than zero."));
    if (entry.taxOn && !pickedTax) return setErr(s.t("v_tax_code", "Choose the tax code, or set Apply tax to No."));
    if (!entryCalc || !(entryCalc.grandAmount > 0)) return setErr(s.t("v_amount", "Enter an amount greater than zero."));
    const qty = Number(entry.qty) || 0;
    const price = Number(entry.unitPrice) || 0;
    setRows((rs) => [
      ...rs,
      {
        key: newKey(),
        details: entry.details.trim(),
        qty: qty > 0 && price > 0 ? qty : 1,
        unitPrice: qty > 0 && price > 0 ? price : entryCalc.originalAmount,
        currency: entryCurrency,
        exchangeRate: entrySame ? 1 : Number(entry.exchangeRate),
        taxOn: entry.taxOn,
        taxCode: entry.taxOn ? pickedTax?.code ?? null : null,
        taxPct: entry.taxOn ? pickedTax?.rate ?? 0 : 0,
        calc: entryCalc
      }
    ]);
    setEntry((e) => ({ ...e, details: "", qty: "1", unitPrice: "", amount: "" }));
  }

  async function save(transfer: boolean) {
    setErr(null);
    if (!be?.cityBranchId) return setErr(s.t("v_no_branch", "This purchase bill has no branch, so an expense bill cannot be saved."));
    if (!billName.trim()) return setErr(s.t("v_bill_name", "Write the bill name first."));
    if (rows.length === 0) return setErr(s.t("v_no_rows", "Add at least one row."));
    if (transfer && (!debitLedgerId || !creditLedgerId)) return setErr(s.t("v_accounts", "Choose both the debit and the credit account to transfer."));
    if (debitLedgerId && creditLedgerId && debitLedgerId === creditLedgerId) return setErr(s.t("v_same_account", "The debit and credit accounts must be different."));
    setBusy(transfer ? "transfer" : "save");
    try {
      const body = {
        header: {
          id: savedId || undefined,
          billSerial: savedSerial || "AUTO",
          branch: be.cityBranchId,
          billDate,
          billMode: PURCHASE_EXPENSE_BILL_MODE,
          billTitle: billName.trim(),
          referenceNo: referenceNo.trim() || null,
          debitLedgerId: debitLedgerId || null,
          creditLedgerId: creditLedgerId || null,
          billExpenseId,
          expenseKind: kind
        },
        entries: rows.map((r, i) => ({
          rowSerial: i + 1,
          details: r.details,
          qty: r.qty,
          unitPrice: r.unitPrice,
          amount: r.calc.originalAmount,
          currency: r.currency,
          operation: "*",
          exchangeRate: r.exchangeRate,
          finalAmount: r.calc.convertedAmount,
          taxOn: r.taxOn,
          taxPct: r.taxPct,
          taxAmt: r.calc.taxAmount,
          grandAmount: r.calc.grandAmount,
          taxMode: r.calc.taxMode,
          taxCode: r.taxCode
        }))
      };
      const res = await apiFetch<{ billId: string }>("/api/erp/expenses", {
        method: "POST",
        headers: { "content-type": "application/json", "x-idempotency-key": newKey() },
        body: JSON.stringify(body)
      });
      const id = res.billId;
      setSavedId(id);
      if (transfer) {
        await apiFetch("/api/erp/expenses/transfer", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ billId: id, debitLedgerId, creditLedgerId })
        });
      }
      // Back to the Purchase Expenses list; the purchase bill's expense summary opens with a "Bill saved" notice.
      router.push(`/dashboard/expenses/purchase?saved=${billExpenseId}`);
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : s.t("save_failed", "Could not save the bill. Please try again."));
      await loadRecent();
    } finally {
      setBusy(null);
    }
  }

  function printBill() {
    if (!be) return;
    const body = rows
      .map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.details)}</td><td class="n">${r.qty}</td><td class="n">${money(r.unitPrice)}</td><td class="n">${esc(r.currency)} ${money(r.calc.originalAmount)}</td><td class="n">${money(r.calc.convertedAmount)}</td><td class="n">${r.taxPct}%</td><td class="n">${money(r.calc.taxAmount)}</td><td class="n"><b>${money(r.calc.grandAmount)}</b></td></tr>`)
      .join("");
    const html = `<!doctype html><html dir="${s.dir}"><head><meta charset="utf-8"><style>
      @page{size:A4;margin:14mm} body{font-family:'Segoe UI',Tahoma,sans-serif;font-size:12px;color:#0f172a}
      h1{font-size:16px;margin:0} .m{color:#64748b;font-size:11px} table{width:100%;border-collapse:collapse;margin-top:10px}
      th,td{border:1px solid #cbd5e1;padding:5px 7px;text-align:start} th{background:#f1f5f9;font-size:10px;text-transform:uppercase} .n{text-align:end}
    </style></head><body>
      <h1>${esc(s.t(purchaseExpenseKindKey(kind), KIND_FALLBACK[kind]))} — ${esc(billName)}</h1>
      <div class="m">${esc(be.branch?.name || be.branchLabel || "")} · ${esc(s.t("this_bill_for", "This bill is for"))}: ${esc(be.billNo || "")} · ${esc(s.t("date", "Date"))}: ${esc(billDate)}</div>
      <div class="m">Dr: ${esc(debitLedger?.ledgerName || "—")} · Cr: ${esc(creditLedger?.ledgerName || "—")}</div>
      <table><thead><tr><th>${esc(s.t("col_no", "No."))}</th><th>${esc(s.t("col_details", "Details"))}</th><th>${esc(s.t("col_qty", "Qty"))}</th><th>${esc(s.t("col_unit_price", "Unit price"))}</th><th>${esc(s.t("col_amount", "Amount"))}</th><th>${esc(s.t("col_final", "Final"))} (${esc(baseCurrency)})</th><th>${esc(s.t("col_tax_pct", "Tax %"))}</th><th>${esc(s.t("col_tax_amt", "Tax amt"))}</th><th>${esc(s.t("col_total", "Total"))}</th></tr></thead>
      <tbody>${body}</tbody><tfoot><tr><td colspan="8" class="n"><b>${esc(s.t("grand_total_incl_tax", "Grand total (incl. tax)"))}</b></td><td class="n"><b>${esc(baseCurrency)} ${money(grandTotal)}</b></td></tr></tfoot></table>
    </body></html>`;
    printStore.openPrint(html, `${billName} — ${be.billNo ?? ""}`, { lang: s.lang });
  }

  const roleLabel = scope.isSuperAdmin ? s.t("role_super", "Super Admin") : scope.mode === "country" ? s.t("role_country", "Country Admin") : scope.mode ? s.t("role_branch", "Branch Admin") : s.t("role_user", "User");
  const KindIcon = KIND_ICON[kind];
  const sourceLabel = be?.sourceModule ? s.tGlobal(`bexp.tab_${be.sourceModule}`, String(be.sourceModule).replace(/_/g, " ")) : "—";
  const goods = src?.goods_name || src?.product_summary || null;
  const supplier = be?.partyName || src?.supplier_name || src?.purchase_account_name || null;

  if (loadErr) {
    return (
      <div dir={s.dir} className="p-6">
        <p className="rounded-md border border-rose-300 bg-rose-50 p-3 text-sm text-rose-700">{loadErr}</p>
        <Button asChild variant="outline" className="mt-3"><Link href="/dashboard/expenses/purchase">{s.t("back", "Back")}</Link></Button>
      </div>
    );
  }
  if (!be) {
    return (
      <div className="flex items-center justify-center p-16 text-slate-400"><Loader2 className="h-6 w-6 animate-spin" /></div>
    );
  }

  const inputCls = "w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:disabled:bg-slate-900";

  return (
    <div dir={s.dir} className="min-h-screen space-y-4 bg-slate-50 p-3 pb-24 text-sm md:p-5 dark:bg-slate-950" data-testid="pexp-bill-page">
      {/* Title bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="sm"><Link href="/dashboard/expenses/purchase"><ArrowLeft className="me-1 h-3.5 w-3.5 rtl:rotate-180" />{s.t("back", "Back")}</Link></Button>
          <div>
            <h1 className="text-base font-black text-slate-900 dark:text-white">{s.t(purchaseExpenseKindKey(kind), KIND_FALLBACK[kind])}</h1>
            <p className="text-[11px] text-slate-500">{s.t("crumb", "Dashboard › Expenses › Purchase Expenses")} › {be.billNo}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
            <KindIcon className="h-4 w-4 text-blue-600" /> {s.t(purchaseExpenseKindKey(kind), KIND_FALLBACK[kind])}
          </span>
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-700">{savedId ? s.t("badge_edit", "EDIT") : s.t("badge_new", "NEW")}</span>
          <Button asChild variant="outline" size="sm"><Link href="/dashboard/expenses/purchase">{s.t("cancel", "Cancel")}</Link></Button>
          <Button variant="outline" size="sm" onClick={printBill} disabled={rows.length === 0}><Printer className="me-1 h-3.5 w-3.5" />{s.t("print", "Print")}</Button>
        </div>
      </div>

      {/* Header: 5 cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
        <Panel title={`1. ${s.t("h_branch", "Branch details")}`} accent="border-t-blue-500">
          <KV k={s.t("branch", "Branch")} v={be.branch?.name || be.branchLabel} />
          <KV k={s.t("branch_code", "Branch code")} v={be.branch?.code} />
          <KV k={s.t("country", "Country")} v={be.countryName} />
          <KV k={s.t("city", "City")} v={be.branch?.city} />
          <KV k={s.t("address", "Address")} v={be.branch?.address} />
          <KV k={s.t("phone", "Phone")} v={be.branch?.phone} />
          <KV k={s.t("base_currency", "Base currency")} v={baseCurrency || "—"} />
          <KV k={s.t("branch_admin", "Branch admin")} v={be.branch?.admin} />
        </Panel>

        <Panel title={`2. ${s.t("h_bill_info", "Bill info")}`} accent="border-t-amber-400">
          <label className="block text-[11px] text-slate-500">
            {s.t("bill_name_type_choose", "Bill name — type or choose")}
            <input list="pexp-bill-names" value={billName} disabled={locked} onChange={(e) => setBillName(e.target.value)} className={`${inputCls} mt-1`} />
            <datalist id="pexp-bill-names">
              {PURCHASE_EXPENSE_NAME_SUGGESTIONS[kind].map(([key, en]) => <option key={key} value={s.t(key, en)} />)}
            </datalist>
          </label>
          <KV k={s.t("expense_bill_no", "Expense bill no.")} v={savedSerial || s.t("auto", "AUTO")} />
          <label className="flex items-center justify-between gap-2 py-0.5 text-xs text-slate-500">
            {s.t("date", "Date")}
            <input type="date" value={billDate} disabled={locked} onChange={(e) => setBillDate(e.target.value)} className="rounded border border-slate-300 px-1.5 py-0.5 text-xs disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950" />
          </label>
          <p className="mt-2 border-t pt-2 text-[10px] font-black uppercase text-slate-500 dark:border-slate-800">{s.t("linked_bill", "Linked bill (full details)")}</p>
          <KV k={s.t("type", "Type")} v={<span className="uppercase">{sourceLabel}</span>} />
          <KV k={s.t("bill_no", "Bill no.")} v={be.billNo} />
          <KV k={s.t("bill_date", "Bill date")} v={fmtDate(be.transactionDate || be.billDate)} />
          <KV k={s.t("manual_ref", "Manual ref")} v={be.manualBillNo || src?.manual_bill_number || src?.manual_bill_no || "—"} />
          <KV k={s.t("party", "Party")} v={supplier} />
          <KV k={s.t("country_branch", "Country · Branch")} v={`${be.countryName || "—"} · ${be.branch?.name || be.branchLabel || "—"}`} />
          <KV k={s.t("goods", "Goods")} v={goods} />
          <KV k={s.t("bill_amount", "Bill amount")} v={`${be.currency || ""} ${money(be.originalBillAmount)}`} />
          <KV k={s.t("expenses_so_far", "Expenses so far")} v={`${baseCurrency} ${money(recent.filter((b) => b.id !== savedId).reduce((a, b) => a + b.grandTotal, 0) + Number(be.expenseTotal || 0))}`} />
        </Panel>

        <Panel title={`3. ${s.t("h_debit", "Debit account (Dr)")}`} accent="border-t-blue-600">
          <select value={debitLedgerId} onChange={(e) => setDebitLedgerId(e.target.value)} className={inputCls} aria-label={s.t("h_debit", "Debit account (Dr)")}>
            <option value="">{s.t("select_account", "Select account…")}</option>
            {branchLedgers.map((l) => <option key={l.ledgerId} value={l.ledgerId}>{l.ledgerName}{l.accountCode ? ` · ${l.accountCode}` : ""}{l.ledgerCurrency ? ` (${l.ledgerCurrency})` : ""}</option>)}
          </select>
          {debitLedger && (
            <div className="mt-2 rounded-lg border border-dashed border-blue-300 bg-blue-50/60 p-2 dark:border-blue-900 dark:bg-blue-950/30">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{debitLedger.ledgerName}</p>
              <p className="font-mono text-[11px] text-slate-500">{debitLedger.accountCode || debitLedger.ledgerCode}</p>
              {partyLedger?.ledgerId === debitLedger.ledgerId && (
                <p className="mt-1 text-[10px]"><span className="rounded bg-slate-200 px-1 font-black text-slate-600 dark:bg-slate-800 dark:text-slate-300">{s.t("auto", "AUTO")}</span> <span className="text-blue-700 dark:text-blue-300">{s.t("party_account_hint", "Purchase account of the linked bill")}</span></p>
              )}
            </div>
          )}
          {debitLedger && (
            <div className="mt-2">
              <KV k={s.t("category", "Category")} v={debitLedger.accountCategory || debitLedger.accountKind} />
              <KV k={s.t("branch", "Branch")} v={debitLedger.cityBranchName || debitLedger.countryBranchName} />
              <KV k={s.t("balance_before", "Balance before")} v={`${debitLedger.ledgerCurrency} ${money(debitLedger.currentBalance)}`} />
              <KV k={s.t("dr_this_bill", "Dr — this bill")} v={`${baseCurrency} ${money(grandTotal)}`} />
              <KV k={s.t("balance_after", "Balance after")} v={`${debitLedger.ledgerCurrency} ${money(projectedLedgerBalance(debitLedger.currentBalance, grandTotal, "debit", debitLedger.normalBalance))}`} strong />
            </div>
          )}
          <p className="mt-2 text-[11px] text-slate-500">{s.t("debit_note", "This account will be debited for the expense amount.")}</p>
        </Panel>

        <Panel title={`4. ${s.t("h_credit", "Credit account (Cr)")}`} accent="border-t-emerald-500">
          <select value={creditLedgerId} onChange={(e) => setCreditLedgerId(e.target.value)} className={inputCls} aria-label={s.t("h_credit", "Credit account (Cr)")}>
            <option value="">{s.t("select_account", "Select account…")}</option>
            {branchLedgers.map((l) => <option key={l.ledgerId} value={l.ledgerId}>{l.ledgerName}{l.accountCode ? ` · ${l.accountCode}` : ""}{l.ledgerCurrency ? ` (${l.ledgerCurrency})` : ""}</option>)}
          </select>
          {creditLedger ? (
            <div className="mt-2">
              <KV k={s.t("account", "Account")} v={creditLedger.ledgerName} />
              <KV k={s.t("account_no", "Account no.")} v={creditLedger.accountCode || creditLedger.ledgerCode} />
              <KV k={s.t("type", "Type")} v={creditLedger.accountCategory || creditLedger.accountKind} />
              <KV k={s.t("balance_before", "Balance before")} v={`${creditLedger.ledgerCurrency} ${money(creditLedger.currentBalance)}`} />
              <KV k={s.t("cr_this_bill", "Cr — this bill")} v={`${baseCurrency} ${money(grandTotal)}`} />
              <KV k={s.t("balance_after", "Balance after")} v={`${creditLedger.ledgerCurrency} ${money(projectedLedgerBalance(creditLedger.currentBalance, grandTotal, "credit", creditLedger.normalBalance))}`} strong />
            </div>
          ) : (
            <p className="mt-2 text-[11px] text-slate-500">{s.t("credit_pick_hint", "Select an account to see its full details.")}</p>
          )}
          <p className="mt-2 text-[11px] text-slate-500">{s.t("credit_note", "This account will be credited (cash or bank the money is paid from).")}</p>
        </Panel>

        <Panel title={`5. ${s.t("h_summary", "Summary")}`} accent="border-t-orange-500" badge={<span className="rounded border px-1.5 text-[9px] font-black text-slate-500">{s.t("this_bill", "THIS BILL")}</span>}>
          <KV k={s.t("this_bill_for", "This bill is for")} v={be.billNo} />
          <KV k={s.t("branch", "Branch")} v={`${be.branch?.name || be.branchLabel || "—"}${be.branch?.code ? ` (${be.branch.code})` : ""}`} />
          <KV k={s.t("expense_bill_no", "Expense bill no.")} v={savedSerial || s.t("auto", "AUTO")} />
          <KV k={s.t("date", "Date")} v={billDate} />
          <KV k={s.t("created_by", "Created by")} v={scope.userName} />
          <KV k={s.t("role", "Role")} v={roleLabel} />
          <label className="mt-2 block text-[11px] text-slate-500">
            {s.t("reference_no", "Reference No")}
            <input value={referenceNo} disabled={locked} placeholder={s.t("reference_optional", "Optional reference…")} onChange={(e) => setReferenceNo(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
          <KV k={s.t("grand_total", "Grand total")} v={`${baseCurrency} ${money(grandTotal)}`} strong />
          <div className="mt-2 flex justify-end">
            <Button size="sm" onClick={() => { if (!locked && !billName.trim()) { setErr(s.t("v_bill_name", "Write the bill name first.")); return; } setErr(null); setLocked((v) => !v); }} className="h-7 bg-amber-500 text-xs font-bold text-white hover:bg-amber-600">
              {locked ? <Unlock className="me-1 h-3.5 w-3.5" /> : <Lock className="me-1 h-3.5 w-3.5" />}
              {locked ? s.t("unlock_header", "Unlock Header") : s.t("lock_header", "Lock Header")}
            </Button>
          </div>
        </Panel>
      </div>

      {/* Entry row */}
      <section className="rounded-xl border bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-2 text-sm font-black text-slate-800 dark:text-white">{s.t("add_new_entry", "Add New Entry")}</h2>
        <div className="grid grid-cols-2 items-end gap-2 md:grid-cols-4 xl:grid-cols-[3fr_0.7fr_1fr_1fr_0.9fr_0.9fr_1fr_auto_1fr_auto]">
          <label className="col-span-2 text-[10px] font-bold uppercase text-slate-500 md:col-span-4 xl:col-span-1">{s.t("col_details", "Details")}
            <input value={entry.details} disabled={!locked} placeholder={s.t("details_ph", "Item or expense details…")} onChange={(e) => setEntry({ ...entry, details: e.target.value })} onKeyDown={(e) => e.key === "Enter" && addRow()} className={`${inputCls} mt-1 font-normal normal-case`} />
          </label>
          <label className="text-[10px] font-bold uppercase text-slate-500">{s.t("col_qty", "Qty")}
            <input type="number" inputMode="decimal" value={entry.qty} disabled={!locked} onChange={(e) => setEntry({ ...entry, qty: e.target.value })} className={`${inputCls} mt-1 text-end font-mono`} />
          </label>
          <label className="text-[10px] font-bold uppercase text-slate-500">{s.t("col_unit_price", "Unit price")}
            <input type="number" inputMode="decimal" value={entry.unitPrice} disabled={!locked} onChange={(e) => setEntry({ ...entry, unitPrice: e.target.value })} className={`${inputCls} mt-1 text-end font-mono`} />
          </label>
          <label className="text-[10px] font-bold uppercase text-slate-500">{s.t("col_amount", "Amount")}
            <input type="number" inputMode="decimal" value={Number(entry.qty) > 0 && Number(entry.unitPrice) > 0 ? String(entryCalc?.originalAmount ?? "") : entry.amount} disabled={!locked || (Number(entry.qty) > 0 && Number(entry.unitPrice) > 0)} onChange={(e) => setEntry({ ...entry, amount: e.target.value })} className={`${inputCls} mt-1 text-end font-mono`} />
          </label>
          <label className="text-[10px] font-bold uppercase text-slate-500">{s.t("col_currency", "Currency")}
            <input list="pexp-currencies" value={entry.currency} disabled={!locked} onChange={(e) => setEntry({ ...entry, currency: e.target.value.toUpperCase() })} className={`${inputCls} mt-1 uppercase`} />
            <datalist id="pexp-currencies">{[...new Set([baseCurrency, String(be.currency || "").toUpperCase(), "USD"].filter(Boolean))].map((c) => <option key={c} value={c} />)}</datalist>
          </label>
          <label className="text-[10px] font-bold uppercase text-slate-500">{s.t("col_rate", "Rate")}
            <input type="number" inputMode="decimal" value={entrySame ? "" : entry.exchangeRate} disabled={!locked || entrySame} placeholder={entrySame ? "—" : ""} onChange={(e) => setEntry({ ...entry, exchangeRate: e.target.value })} className={`${inputCls} mt-1 text-end font-mono`} />
          </label>
          <div className="text-[10px] font-bold uppercase text-slate-500">{s.t("col_final", "Final")} ({baseCurrency})
            <div className="mt-1 rounded-md bg-slate-100 px-2.5 py-2 text-end font-mono text-xs dark:bg-slate-800">{money(entryCalc?.convertedAmount)}</div>
          </div>
          <div className="text-[10px] font-bold uppercase text-slate-500">{s.t("apply_tax", "Apply tax?")}
            <div className="mt-1 flex overflow-hidden rounded-md border border-slate-300 dark:border-slate-700">
              <button type="button" disabled={!locked} onClick={() => setEntry({ ...entry, taxOn: false, taxCode: "" })} className={`px-3 py-1.5 text-xs ${!entry.taxOn ? "bg-blue-600 text-white" : "bg-white dark:bg-slate-950"}`}>{s.t("no", "No")}</button>
              <button type="button" disabled={!locked || taxOptions.length === 0} onClick={() => setEntry({ ...entry, taxOn: true, taxCode: taxOptions[0]?.code ?? "" })} className={`px-3 py-1.5 text-xs disabled:opacity-40 ${entry.taxOn ? "bg-blue-600 text-white" : "bg-white dark:bg-slate-950"}`}>{s.t("yes", "Yes")}</button>
            </div>
          </div>
          <div className="text-[10px] font-bold uppercase text-slate-500">{s.t("total_incl_tax", "Total (incl. tax)")}
            <div className="mt-1 rounded-md bg-blue-50 px-2.5 py-2 text-end font-mono text-xs font-bold text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">{money(entryCalc?.grandAmount)}</div>
          </div>
          <Button onClick={addRow} disabled={!locked} className="bg-blue-600 text-white hover:bg-blue-700"><Plus className="me-1 h-4 w-4" />{s.t("add_row", "Add Row")}</Button>
        </div>
        {entry.taxOn && taxOptions.length > 0 && (
          <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-500">{s.t("tax_code", "Tax code")}
            <select value={entry.taxCode} onChange={(e) => setEntry({ ...entry, taxCode: e.target.value })} className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950">
              {taxOptions.map((o) => <option key={o.code} value={o.code}>{o.name} ({o.rate}%)</option>)}
            </select>
          </label>
        )}
        {taxOptions.length === 0 && <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-300">{s.t("no_tax_config", "No tax code is configured for this country, so rows can only be saved without tax.")}</p>}
      </section>

      {/* Rows */}
      <section className="overflow-hidden rounded-xl border bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800/60">
              <tr>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("col_no", "No.")}</th>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("col_details", "Details")}</th>
                <th className="px-3 py-2 text-end">{s.t("col_qty", "Qty")}</th>
                <th className="px-3 py-2 text-end">{s.t("col_unit_price", "Unit price")}</th>
                <th className="px-3 py-2 text-end">{s.t("col_amount", "Amount")}</th>
                <th className="px-3 py-2 text-center">{s.t("col_cur", "Cur")}</th>
                <th className="px-3 py-2 text-end">{s.t("col_rate", "Rate")}</th>
                <th className="px-3 py-2 text-end">{s.t("col_final", "Final")}</th>
                <th className="px-3 py-2 text-end">{s.t("col_tax_pct", "Tax %")}</th>
                <th className="px-3 py-2 text-end">{s.t("col_tax_amt", "Tax amt")}</th>
                <th className="px-3 py-2 text-end">{s.t("col_total", "Total")}</th>
                <th className="px-3 py-2 text-center">{s.t("col_act", "Act")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.length === 0 ? (
                <tr><td colSpan={12} className="px-3 py-8 text-center text-slate-400">{s.t("no_entries", "No entries added yet. Lock the header and add rows.")}</td></tr>
              ) : rows.map((r, i) => (
                <tr key={r.key}>
                  <td className="px-3 py-2">{i + 1}</td>
                  <td className="px-3 py-2 font-medium">{r.details}</td>
                  <td className="px-3 py-2 text-end font-mono">{r.qty}</td>
                  <td className="px-3 py-2 text-end font-mono">{money(r.unitPrice)}</td>
                  <td className="px-3 py-2 text-end font-mono">{money(r.calc.originalAmount)}</td>
                  <td className="px-3 py-2 text-center">{r.currency}</td>
                  <td className="px-3 py-2 text-end font-mono">{r.currency === baseCurrency ? "—" : r.exchangeRate}</td>
                  <td className="px-3 py-2 text-end font-mono">{money(r.calc.convertedAmount)}</td>
                  <td className="px-3 py-2 text-end">{r.taxPct}%</td>
                  <td className="px-3 py-2 text-end font-mono">{money(r.calc.taxAmount)}</td>
                  <td className="px-3 py-2 text-end font-mono font-bold">{money(r.calc.grandAmount)}</td>
                  <td className="px-3 py-2 text-center">
                    <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} className="rounded border p-1 text-rose-500 hover:bg-rose-50 dark:border-slate-700" aria-label={s.t("remove", "Remove")}><Trash2 className="h-3.5 w-3.5" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                <td colSpan={10} className="px-3 py-2 text-end font-black">{s.t("grand_total_incl_tax", "Grand total (incl. tax)")}</td>
                <td className="px-3 py-2 text-end font-mono font-black">{baseCurrency} {money(grandTotal)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {err && <p className="rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300" role="alert">{err}</p>}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => save(false)} disabled={busy !== null}>
          {busy === "save" ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : <Save className="me-1 h-4 w-4" />}{s.t("save_keep_open", "Save (keep open)")}
        </Button>
        <Button onClick={() => save(true)} disabled={busy !== null} className="bg-blue-600 text-white hover:bg-blue-700">
          {busy === "transfer" ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : <CheckCircle2 className="me-1 h-4 w-4" />}{s.t("save_transfer", "Save & Transfer to Journal")}
        </Button>
      </div>
      <p className="text-[11px] text-slate-500">{s.t("posting_note", "Transfer to Journal books one balanced entry through the existing Expenses Bill posting: Dr the debit account, Cr the credit account, for the grand total.")}</p>

      {/* Recent expense bills of this purchase bill */}
      <section className="overflow-hidden rounded-xl border bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="border-b px-3 py-2 text-sm font-black text-slate-800 dark:border-slate-800 dark:text-white">{s.t("recent_bills", "Recent Expenses Bills")}</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800/60">
              <tr>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("col_serial", "Serial")}</th>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("date", "Date")}</th>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("country", "Country")}</th>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("branch", "Branch")}</th>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("type", "Type")}</th>
                <th className={`px-3 py-2 ${s.textStart}`}>{s.t("user", "User")}</th>
                <th className="px-3 py-2 text-end">{s.t("total_amount", "Total amount")}</th>
                <th className="px-3 py-2 text-center">{s.t("transfer_status", "Transfer status")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {recent.length === 0 ? (
                <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-400">{s.t("no_bills_yet", "No expense bills for this purchase bill yet.")}</td></tr>
              ) : recent.map((b) => (
                <tr key={b.id}>
                  <td className="px-3 py-2 font-mono font-semibold">{b.serialNo}</td>
                  <td className="px-3 py-2">{fmtDate(b.billDate)}</td>
                  <td className="px-3 py-2">{b.countryName}</td>
                  <td className="px-3 py-2">{b.branchName}</td>
                  <td className="px-3 py-2">{isPurchaseExpenseKind(b.expenseKind) ? s.t(purchaseExpenseKindKey(b.expenseKind), KIND_FALLBACK[b.expenseKind]) : b.expenseKind} · {b.billName}</td>
                  <td className="px-3 py-2">{b.createdByName}</td>
                  <td className="px-3 py-2 text-end font-mono font-bold">{b.baseCurrency} {money(b.grandTotal)}</td>
                  <td className="px-3 py-2 text-center">
                    {b.transferred
                      ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-black text-emerald-700">{s.t("st_transferred", "TRANSFERRED")}</span>
                      : <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-black text-amber-700">{s.t("st_open", "OPEN")}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
