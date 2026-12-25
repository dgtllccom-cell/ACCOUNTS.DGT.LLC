"use client";

import { CurrencyName } from "@/components/i18n/currency-name";
import { pl } from "@/lib/reports/print-label";
import { useState, useEffect, useRef, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { 
  FileText, Plus, Eye, Save, MapPin, Settings2, Building2, 
  Lock, Unlock, Calculator, BadgePercent, Trash2, Printer, 
  MoreHorizontal, ArrowRightLeft, CheckCircle2, LayoutDashboard, Edit, Search
} from "lucide-react";
import { SupportedLanguage } from "@/lib/i18n/languages";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { SimpleModal } from "@/components/ui/simple-modal";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { ExpensesInvoicePrint } from "@/components/reports/expenses-invoice-print";
import { ExpensesInvoicePrintStyle2 } from "@/components/reports/expenses-invoice-print-style2";
import { openExpensesBillDocument } from "@/lib/reports/expenses-bill/open-expense-bill-document";
import { apiGet, apiPost } from "@/lib/api/client";
import { linkedBillTitle, type ExpenseKind } from "@/lib/expenses/linked-expense-kinds";
import { JournalPrintButton } from "@/components/reports/journal-print-button";
import { Th } from "@/components/ui/translated-th";
import { useIntakeDraft } from "@/lib/document-intelligence/use-intake-draft";
import { VoiceFormFill } from "@/components/voice-form-fill";
import { StepForm, StepPane } from "@/components/ui/step-form";
import { Sparkles, ArrowLeft, X } from "lucide-react";
import { DemoTopBar, DemoListBar, DemoTablePanel, demoGhostBtn, demoNewBtn, demoWhiteBtn } from "@/components/design/demo-kit";
import { calculateExpenseLine, ExpenseCalcError, type TaxMode } from "@/lib/finance/expense-line-calculator";
import { newUuid } from "@/lib/client/new-uuid";

type TaxCodeRow = {
  id: string;
  tax_code: string;
  tax_pct: number;
  country: string;
};

const ExpensesBillRow = ({ b, total, countryName, currencyCode, branchName, userName, onView, onTransfer, onEdit, canReopen }: any) => {
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const [menuOpen, setMenuOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <tr className="hover:bg-slate-50 transition-colors">
      <td className="px-4 py-3 font-medium text-slate-700">{b.serial_no}</td>
      <td className="px-4 py-3 text-slate-600">{b.bill_date}</td>
      <td className="px-4 py-3 text-slate-600 font-medium">{countryName}</td>
      <td className="px-4 py-3 text-slate-600">{branchName}</td>
      <td className="px-4 py-3 text-slate-600">
        <span className={`px-2 py-0.5 rounded text-[11px] uppercase font-bold ${b.bill_mode === 'attached' ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}>
          {b.bill_mode} - {b.bill_title}
        </span>
      </td>
      <td className="px-4 py-3 text-slate-600">{userName}</td>
      <td className="px-4 py-3 text-right font-bold text-slate-800">
        {currencyCode && <span className="text-slate-400 font-normal mr-1 text-xs"><CurrencyName code={currencyCode} /></span>}
        {total.toFixed(2)}
      </td>
      <td className="px-4 py-3 text-center">
        {b.transferred_to_roznamcha ? (
          <div className="flex flex-col items-center justify-center text-emerald-600 font-medium">
            <span className="flex items-center gap-1 text-xs"><CheckCircle2 className="w-3.5 h-3.5"/> {tt("exp.transferred", "Transferred")}</span>
            <span className="text-[11px] text-slate-400 mt-0.5">{new Date(b.updated_at || b.created_at || Date.now()).toLocaleString("en-GB", { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center">
            <span className="text-[11px] text-slate-500 mb-1">{tt("exp.no_transfer", "No Transfer")}</span>
            <Button size="sm" className="h-6 px-3 text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200" onClick={onTransfer}>
              {tt("exp.transfer_btn", "Transfer")}
            </Button>
          </div>
        )}
      </td>
      <td className="px-4 py-3 text-center relative">
        <div className="flex justify-center items-center gap-2" ref={ref}>
          <Button variant="ghost" size="sm" className="h-7 px-2 text-blue-600 hover:text-blue-700 hover:bg-blue-50" onClick={onView} title={tt("exp.view_print", "View Bill")}>
            <Eye className="h-4 w-4" />
          </Button>

          <div className="relative">
            <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setMenuOpen(!menuOpen)}>
              <MoreHorizontal className="h-4 w-4 text-slate-500" />
            </Button>
            {menuOpen && (
              <div className="absolute right-0 mt-1 w-36 bg-white border rounded-md shadow-lg z-50 overflow-hidden text-left text-sm py-1">
                <button className="flex w-full px-3 py-2 text-slate-700 hover:bg-slate-50 items-center gap-2" onClick={() => { onView(); setMenuOpen(false); }}>
                  <Eye className="w-4 h-4" /> {tt("exp.view_print", "View / Print")}
                </button>
                {(!b.transferred_to_roznamcha || canReopen) && (
                  <>
                    <button className="flex w-full px-3 py-2 text-blue-600 hover:bg-slate-50 items-center gap-2" onClick={() => { onEdit(); setMenuOpen(false); }}>
                      <Edit className="w-4 h-4" /> {tt("common.edit", "Edit")}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </td>
    </tr>
  );
};

type RowEntry = {
  id: string;
  rowSerial: string;
  details: string;
  qty: number | "";
  unitPrice: number | "";
  amount: number;
  currency: string;
  operation: string;
  exchangeRate: number | "";
  finalAmount: number;
  taxOn: boolean;
  taxPct: number | "";
  taxAmt: number;
  grandAmount: number;
  taxMode: TaxMode;
  taxCode: string;
};

const RenderAccountDetail = ({ ledger, colorClass, borderColorClass }: { ledger: any, colorClass: string, borderColorClass: string }) => {
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  if (!ledger) return null;
  // `ledgers` state holds camelCase LedgerLookupRow rows (ledgerId/ledgerName/ledgerCurrency/
  // countryName/cityBranchName/accountCode). Read those, with a fallback to the older raw shape
  // (id/name/currency/enterprise_accounts/countries/city_branches) so this stays correct if ever
  // handed a raw ledger. Previously it read only the raw keys, so every field came out blank.
  const displayName = ledger.ledgerName ?? ledger.name ?? "Unknown Ledger";
  const displayId = String(ledger.ledgerId ?? ledger.id ?? "");
  const accountNo = ledger.accountCode ?? ledger.manualReferenceNumber ?? ledger.customerNumber ?? ledger.enterprise_accounts?.account_number;
  const countryName = ledger.countryName ?? ledger.countries?.name;
  const branchName = ledger.cityBranchName ?? ledger.city_branches?.name;
  const currency = ledger.ledgerCurrency ?? ledger.currency;
  const contacts = ledger.contacts ?? ledger.enterprise_accounts?.contacts;

  return (
    <div className={`bg-white border ${borderColorClass} rounded p-2 text-xs relative shadow-sm mb-2 group flex flex-col gap-1.5`}>
       <p className="font-bold text-slate-800 break-words border-b pb-1 border-slate-100">{displayName}</p>
       <div className="grid grid-cols-2 gap-x-2 gap-y-1 mt-1 text-[11px]">
         {displayId && (
           <>
             <span className="text-slate-500">{tt("exp.id_label", "ID:")}</span>
             <span className="font-mono text-slate-700 text-right">{displayId.substring(0,8).toUpperCase()}</span>
           </>
         )}

         {accountNo && (
           <>
             <span className="text-slate-500">{tt("exp.account_no", "Account No:")}</span>
             <span className="font-mono text-slate-700 text-right">{accountNo}</span>
           </>
         )}

         {countryName && (
           <>
             <span className="text-slate-500">{tt("common.country", "Country:")}</span>
             <span className="text-slate-700 text-right">{countryName}</span>
           </>
         )}

         {branchName && (
           <>
             <span className="text-slate-500">{tt("common.branch", "Branch:")}</span>
             <span className="text-slate-700 text-right">{branchName}</span>
           </>
         )}

         {currency && (
           <>
             <span className="text-slate-500">{tt("exp.currency_label", "Currency:")}</span>
             <span className={`font-bold ${colorClass} text-right`}><CurrencyName code={currency} /></span>
           </>
         )}
       </div>
       
       {/* Contacts */}
       {contacts && Array.isArray(contacts) && contacts.length > 0 && (
         <div className="mt-1 pt-1 border-t border-slate-100 space-y-1">
           {contacts.map((c: any, i: number) => {
             if (typeof c === 'string') return <div key={i} className="text-[11px] text-right text-slate-700">{c}</div>;
             if (typeof c === 'object' && c !== null) {
               const type = c.type || c.contact_type || Object.keys(c)[0] || "Detail";
               const val = c.value || c.contact_value || Object.values(c)[0] || "";
               return (
                 <div key={i} className="flex justify-between text-[11px] items-start">
                   <span className="text-slate-500 capitalize">{String(type)}:</span>
                   <span className="text-slate-700 text-right break-all ml-2">{String(val)}</span>
                 </div>
               );
             }
             return null;
           })}
         </div>
       )}
    </div>
  );
};

/** A customer order the bill is made for (Order Transfer / General Received Bills); with billId, that order's bill to open. */
export type CustomerOrderBillContext = { orderId: string; orderNo: string; billId?: string | null; date?: string | null };

/**
 * Linked mode (Purchase / Sales Expenses → New Expense Bill): the SAME Office / Home Expenses Bill form, opened for ONE source bill.
 * Branch is the source bill's, the DEBIT account is the source bill's own account (read-only here, forced again by the server), the
 * user picks the CREDIT (cash / bank) account, and the kind (Customs, Clearing Agent, …) is chosen before the form opens.
 */
export type LinkedExpenseBill = {
  billExpenseId: string;
  billNo: string;
  kind: ExpenseKind;
  sourceModule: string;
  countryId: string | null;
  countryBranchId: string | null;
  cityBranchId: string | null;
  debitLedgerId: string;
  debitLedgerName: string;
  debitLedgerCode?: string | null;
  debitLedgerCurrency?: string | null;
  /** which kind of source bill this is — decides the card titles ("Purchase Bill" / "Sales Bill") and the debit hint */
  sourceKind: "purchase" | "sales" | "other";
  /** card 1: the original bill's own details, as [label key, value] */
  sourceRows: Array<{ key: string; value: string }>;
  /** when set, the form opens on this saved (not yet transferred) bill for editing */
  editBill?: any | null;
  /** the transfer form's pending bill type (saved without an amount) that this bill completes — owner 23-Dec-2026 */
  pendingBillId?: string | null;
  /** that pending type's own name (a name added in Settings → Option Masters), shown beside the kind */
  typeLabel?: string | null;
};

export function ExpensesBillEntryForm({
  lang: langProp,
  initialBillCategory = "office_home",
  customerOrderContext = null,
  linkedBill = null,
  onLinkedClose,
  onLinkedSaved,
  initialReferenceNo = ""
}: {
  lang: SupportedLanguage;
  linkedBill?: LinkedExpenseBill | null;
  /** Pre-filled Reference No. (e.g. the clearing agent chosen in the P/S Journal transfer form). */
  initialReferenceNo?: string;
  onLinkedClose?: () => void;
  onLinkedSaved?: () => void;
  customerOrderContext?: CustomerOrderBillContext | null;
  initialBillCategory?:
    | "office_home"
    | "daily_expenses"
    | "customer_expenses"
    | "customs_expenses"
    | "truck_expenses"
    | "truck_freight_rent"
    | "other_expenses"
    | string;
}) {
  const lang = useActiveLanguage(langProp);
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);

  // AI Document Intake — reviewed draft bridge. Prefills the bill header + first
  // row-entry line; the human locks the header, reviews the line and posts the
  // transfer through the existing expenses/transfer route. Draft is consumed
  // (audit) only after the real bill row is saved.
  const intake = useIntakeDraft("expenses");
  const intakePrefilled = useRef(false);

  const [viewMode, setViewMode] = useState<"list" | "form">(linkedBill ? "form" : "list");
  const [portalNode, setPortalNode] = useState<HTMLElement | null>(null);

  type SessionInfo = {
    user: { id: string; email: string | null; fullName: string | null };
    roles: string[];
    scopes?: {
      isSuperAdmin?: boolean;
      countryIds?: string[];
      countryBranchIds?: string[];
      cityBranchIds?: string[];
    };
  };
  const [sessionInfo, setSessionInfo] = useState<SessionInfo | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/erp/auth/session", { credentials: "include" })
      .then((res) => res.json())
      .then((info: SessionInfo) => {
        if (active) setSessionInfo(info);
      })
      .catch(console.error);

    // Tax codes are loaded by fetchTaxes() below from /api/erp/master-data/taxes (the real endpoint).
    // The earlier call to /api/erp/locations/taxes was a dead path — Next routed it to
    // /api/erp/locations/[id] with id="taxes", which 404'd with "Location not found"
    // (an unhandled promise rejection); removed so the page raises no error.

    // Fetch active ledgers for transfer dropdowns
    import("@/features/reports/ledger-report/ledger-report-api").then(({ listLedgerReportLedgers }) => {
      listLedgerReportLedgers({ reportScope: "super_admin", limit: 2000 }).then(res => {
        if (active) {
          const l = Array.isArray(res.ledgers) ? res.ledgers : [];
          setLedgers(l);
        }
      });
    });

    return () => { active = false; };
  }, []);

  useEffect(() => {
    setPortalNode(document.getElementById("erp-page-actions-slot"));
  }, []);

  // Overlay the AI reviewed draft once: open the form, prefill header ref/date +
  // seed the first line's details / amount / currency / FX / tax.
  useEffect(() => {
    if (intakePrefilled.current || !intake.draft) return;
    intakePrefilled.current = true;
    const p = intake.payload as Record<string, string | number | null>;
    setViewMode("form");
    if (p.billDate) setBillDate(String(p.billDate).slice(0, 10));
    if (p.referenceNo) { setReferenceNo(String(p.referenceNo)); setBillMode("attached"); }
    if (p.details) setDetails(String(p.details));
    if (p.amount != null && p.amount !== "") { setQty(1); setUnitPrice(Number(p.amount)); }
    if (p.currency) setCurrency(String(p.currency).toUpperCase().slice(0, 3));
    if (p.exchangeRate != null && p.exchangeRate !== "") setExchangeRate(Number(p.exchangeRate));
    if (p.taxAmt != null && p.taxAmt !== "") { setTaxOn(true); }
  }, [intake.draft]);

  // Header State
  const [headerLocked, setHeaderLocked] = useState(false);
  const [billSerial, setBillSerial] = useState("");
  const [billDate, setBillDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [billTitle, setBillTitle] = useState(linkedBill ? linkedBillTitle(linkedBill.kind, linkedBill.sourceModule) : (initialBillCategory || "office_home"));
  const [referenceNo, setReferenceNo] = useState(initialReferenceNo);
  const [billMode, setBillMode] = useState<string>("standard");

  useEffect(() => {
    if (initialBillCategory && !linkedBill) {
      setBillTitle(initialBillCategory);
    }
  }, [initialBillCategory, linkedBill]);

  const detailsRef = useRef<HTMLInputElement>(null);

  // Locations State
  const [countries, setCountries] = useState<any[]>([]);
  const [mainBranches, setMainBranches] = useState<any[]>([]);
  const [cityBranches, setCityBranches] = useState<any[]>([]);

  const [selectedCountry, setSelectedCountry] = useState(linkedBill?.countryId ?? "");
  const [selectedMainBranch, setSelectedMainBranch] = useState(linkedBill?.countryBranchId ?? "");
  const [branch, setBranch] = useState(linkedBill?.cityBranchId ?? ""); // City Branch ID
  // BASE currency of the selected branch, read from the configuration by the server (empty until a branch is chosen — never assumed)
  const [branchCurrency, setBranchCurrency] = useState("");
  const [contextError, setContextError] = useState("");

  // Row Entry State
  const [details, setDetails] = useState("");
  const [qty, setQty] = useState<number | "">("");
  const [unitPrice, setUnitPrice] = useState<number | "">("");
  const [amount, setAmount] = useState(0);
  const [currency, setCurrency] = useState("");
  const [operation, setOperation] = useState("*");
  const [exchangeRate, setExchangeRate] = useState<number | "">("");
  const [finalAmount, setFinalAmount] = useState(0);

  // Tax State
  const [taxOn, setTaxOn] = useState(false);
  const [taxPct, setTaxPct] = useState<number | "">("");
  const [taxMode, setTaxMode] = useState<"exclusive" | "inclusive">("exclusive");
  const [taxCode, setTaxCode] = useState("");
  const [taxBase, setTaxBase] = useState(0);
  const [calcError, setCalcError] = useState("");
  const [taxAmt, setTaxAmt] = useState(0);
  const [grandAmount, setGrandAmount] = useState(0);

  const [taxOptions, setTaxOptions] = useState<Array<{ code: string; name: string; rate: number }>>([]);
  const [contextCountryName, setContextCountryName] = useState("");
  const [newTaxOpen, setNewTaxOpen] = useState(false);
  const [newTaxForm, setNewTaxForm] = useState({ taxName: "", taxPct: "", countryName: "" });

  // Base currency + this country's configured tax codes for the selected branch (server-resolved).
  const fetchBranchContext = async (branchId: string) => {
    if (!branchId) {
      setBranchCurrency("");
      setTaxOptions([]);
      setContextCountryName("");
      setContextError("");
      return;
    }
    try {
      const res = await apiGet<any>(`/api/erp/expenses/branch-context?branchId=${encodeURIComponent(branchId)}`);
      const d = res?.data ?? res;
      setBranchCurrency(String(d?.baseCurrency || "").toUpperCase());
      setTaxOptions(Array.isArray(d?.taxOptions) ? d.taxOptions : []);
      setContextCountryName(String(d?.countryName || ""));
      setContextError("");
    } catch (err: any) {
      setBranchCurrency("");
      setTaxOptions([]);
      setContextError(err?.message || "The base currency of this branch could not be determined.");
    }
  };

  const saveNewTax = async () => {
    if (!newTaxForm.taxName || !newTaxForm.taxPct || !newTaxForm.countryName) {
      alert(tt("ebef.alert_fill_tax_fields", "Please fill all tax fields"));
      return;
    }
    
    try {
      const data = await apiPost<any>("/api/erp/master-data/taxes", {
        taxName: newTaxForm.taxName,
        taxPct: newTaxForm.taxPct,
        countryName: newTaxForm.countryName || contextCountryName
      });
      
      await fetchBranchContext(branch);
      setTaxPct(data.taxPct);
      setTaxCode(String(data.taxName || ""));
      setNewTaxOpen(false);
      setNewTaxForm({ taxName: "", taxPct: "", countryName: "" });
    } catch (err: any) {
      alert(err.message || "Failed to save tax code");
    }
  };

  // Rows Data
  const [rows, setRows] = useState<RowEntry[]>([]);
  const [saving, setSaving] = useState(false);

  const [recentBills, setRecentBills] = useState<any[]>([]);
  const [loadingBills, setLoadingBills] = useState(false);
  const [viewBill, setViewBill] = useState<any | null>(null);
  const [printStyle, setPrintStyle] = useState<1 | 2>(1);
  const [editingBillId, setEditingBillId] = useState<string | null>(null);

  // Transfer State
  const [transferBill, setTransferBill] = useState<any | null>(null);
  const [ledgers, setLedgers] = useState<any[]>([]);
  const [debitLedgerId, setDebitLedgerId] = useState("");
  const [creditLedgerId, setCreditLedgerId] = useState("");
  const [formDebitLedgerId, setFormDebitLedgerId] = useState(linkedBill?.debitLedgerId ?? "");
  const [formCreditLedgerId, setFormCreditLedgerId] = useState("");
  const [isDebitSearchOpen, setIsDebitSearchOpen] = useState(false);
  const [isCreditSearchOpen, setIsCreditSearchOpen] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setHeaderMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  /** Expenses Bill document (owner's sample layout) for the bill on screen, saved or not, from this branch's own branding. */
  const handleExpensesBillPrint = async () => {
    if (rows.length === 0) {
      alert(tt("ebef.alert_add_rows_first", "Please add some rows to the bill first."));
      return;
    }
    try {
      await openExpensesBillDocument(previewBill as any, lang as SupportedLanguage, {
        cityBranchId: branch || null,
        countryId: selectedCountry || null,
      });
    } catch (err) {
      console.error("expenses bill print failed", err);
    }
  };

  const handleGeneratePdf = (styleId: 1 | 2) => {
    if (rows.length === 0) {
      alert(tt("ebef.alert_add_rows_first", "Please add some rows to the bill first."));
      return;
    }
    setPrintStyle(styleId);
    
    setTimeout(async () => {
      try {
        if (!(window as any).html2pdf) {
          await new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js";
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
          });
        }
        
        const element = document.getElementById("pdf-print-container");
        if (!element) return;
        
        // Temporarily make it visible for html2canvas to capture
        const originalDisplay = element.style.display;
        element.style.display = "block";
        
        const opt = {
          margin: 0,
          filename: `Expense_Bill_${billSerial || "New"}.pdf`,
          image: { type: 'jpeg', quality: 1 },
          html2canvas: { scale: 2, useCORS: true },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };

        const pdfUrl = await (window as any).html2pdf().set(opt).from(element).outputPdf('bloburl');
        element.style.display = originalDisplay;
        
        window.open(pdfUrl, '_blank');
      } catch (err) {
        console.error("PDF generation failed:", err);
        alert(tt("ebef.alert_pdf_failed", "Failed to generate PDF. Please try again."));
      }
    }, 100);
  };

  const handleGeneratePdfModal = (styleId: 1 | 2) => {
    if (!viewBill) return;
    setPrintStyle(styleId);
    
    setTimeout(async () => {
      try {
        if (!(window as any).html2pdf) {
          await new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js";
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
          });
        }
        
        const element = document.getElementById("pdf-print-container-modal");
        if (!element) return;
        
        const originalDisplay = element.style.display;
        element.style.display = "block";
        
        const opt = {
          margin: 0,
          filename: `Expense_Bill_${viewBill.serial_no || "View"}.pdf`,
          image: { type: 'jpeg', quality: 1 },
          html2canvas: { scale: 2, useCORS: true },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };

        const pdfUrl = await (window as any).html2pdf().set(opt).from(element).outputPdf('bloburl');
        element.style.display = originalDisplay;
        
        window.open(pdfUrl, '_blank');
      } catch (err) {
        console.error("PDF generation failed:", err);
        alert(tt("ebef.alert_pdf_failed", "Failed to generate PDF. Please try again."));
      }
    }, 100);
  };

  const fetchRecentBills = async () => {
    try {
      setLoadingBills(true);
      // opened on a customer order: the list shows that order's bills of this category
      const qs = new URLSearchParams();
      if (linkedBill) qs.set("billExpenseId", linkedBill.billExpenseId);
      else if (initialBillCategory) qs.set("category", initialBillCategory);
      if (customerOrderContext?.orderNo) qs.set("referenceNos", customerOrderContext.orderNo);
      const url = `/api/erp/expenses${qs.toString() ? `?${qs.toString()}` : ""}`;
      const res = await apiGet<any>(url);
      if (res && res.bills) {
        setRecentBills(res.bills);
      }
    } catch (err) {
      console.error("Failed to fetch recent bills", err);
    } finally {
      setLoadingBills(false);
    }
  };

  const billPrintRow = (b: any) => ({
    serial_no: b.serial_no,
    bill_date: b.bill_date,
    country: b.city_branches?.countries?.name || "",
    branch: b.city_branches?.name || b.branch_id || "",
    type: [b.bill_mode, b.bill_title].filter(Boolean).join(" - "),
    user: b.profiles?.full_name || "",
    currency: b.base_currency || b.city_branches?.countries?.currency_code || "",
    total: b.expenses_bill_lines?.reduce((sum: number, l: any) => sum + Number(l.grand_amount), 0) || 0,
    transfer_status: b.transferred_to_roznamcha ? tt("exp.transferred", "Transferred") : tt("exp.no_transfer", "No Transfer"),
  }) as Record<string, unknown>;

  const filteredLedgers = useMemo(() => {
    if (!transferBill) return [];
    const countryId = transferBill.city_branches?.country_id;
    const branchId = transferBill.branch_id;
    return ledgers
      .filter(l => {
        // Must match branch if ledger has branch
        if (l.cityBranchId) return l.cityBranchId === branchId;
        // Must match country if ledger has country
        if (l.countryId) return l.countryId === countryId;
        return true;
      })
      // listLedgerReportLedgers returns camelCase LedgerLookupRow (ledgerId/ledgerName/…),
      // not id/name — using the wrong keys left value=undefined, which crashed the dropdown
      // (cmdk trims keywords) and showed "undefined" labels ("accounts not loading").
      .map(l => ({
        label: `${l.ledgerName ?? ""} - ${l.ledgerCurrency || ""}`,
        value: l.ledgerId
      }))
      .filter(o => o.value);
  }, [ledgers, transferBill]);

  const handleTransfer = async () => {
    if (!debitLedgerId || !creditLedgerId) {
      alert(tt("ebef.alert_select_debit_credit", "Please select both Debit and Credit ledgers"));
      return;
    }
    if (debitLedgerId === creditLedgerId) {
      alert(tt("ebef.alert_debit_credit_same", "Debit and Credit ledgers cannot be the same"));
      return;
    }
    setTransferring(true);
    try {
      await apiPost("/api/erp/expenses/transfer", {
        billId: transferBill.id,
        debitLedgerId,
        creditLedgerId
      });
      alert(tt("ebef.alert_transfer_success", "Successfully transferred to Roznamcha!"));
      setTransferBill(null);
      setDebitLedgerId("");
      setCreditLedgerId("");
      fetchRecentBills();
    } catch (err: any) {
      alert(err.message || "Failed to transfer bill");
    } finally {
      setTransferring(false);
    }
  };

  const canReopenTransferred = Boolean(sessionInfo?.scopes?.isSuperAdmin || (sessionInfo?.roles ?? []).some((r) => r === "super_admin" || r === "admin" || r === "country_admin"));
  const handleEditBill = async (bill: any) => {
    if (bill.transferred_to_roznamcha) {
      if (!canReopenTransferred) {
        alert(tt("ebef.alert_cannot_edit_transferred", "Cannot edit a bill that has already been transferred to Roznamcha."));
        return;
      }
      // Admin: reverse the posting (balanced contra entry, reason + user kept in the audit log), then correct and transfer again.
      const reason = (window.prompt(tt("ebl.reopen_reason", "Reason for reopening (required)")) || "").trim();
      if (reason.length < 5) return;
      try {
        await apiPost("/api/erp/expenses/reopen", { billId: bill.id, reason });
        bill = { ...bill, transferred_to_roznamcha: false, roznamcha_entry_id: null };
        void fetchRecentBills();
      } catch (e: any) {
        alert(e?.message || "Reopen failed");
        return;
      }
    }
    setEditingBillId(bill.id);
    setBillDate(bill.bill_date);
    setBillTitle(bill.bill_title);
    setReferenceNo(bill.reference_no || "");
    setFormDebitLedgerId(bill.debit_ledger_id || "");
    setFormCreditLedgerId(bill.credit_ledger_id || "");
    setBillMode(bill.bill_mode || "new");
    if (bill.city_branches) {
      setSelectedCountry(bill.city_branches.country_id);
      setSelectedMainBranch(bill.city_branches.country_branch_id || "");
      setBranch(bill.branch_id);
    } else {
      setBranch(bill.branch_id);
    }
    
    // Map lines
    if (bill.expenses_bill_lines) {
      setRows(bill.expenses_bill_lines.map((l: any) => ({
        id: newUuid(),
        rowSerial: l.row_serial,
        details: l.details,
        qty: l.qty,
        unitPrice: l.unit_price,
        amount: l.amount,
        currency: l.currency,
        operation: l.operation,
        exchangeRate: l.exchange_rate,
        finalAmount: l.final_amount,
        taxOn: l.tax_on,
        taxPct: l.tax_pct,
        taxAmt: l.tax_amt,
        grandAmount: l.grand_amount,
        taxMode: (l.tax_mode === "inclusive" || l.tax_mode === "exempt" ? l.tax_mode : l.tax_on ? "exclusive" : "exempt") as TaxMode,
        taxCode: l.tax_code || ""
      })));
    }
    setViewMode("form");
  };

  useEffect(() => {
    if (viewMode === "list") {
      fetchRecentBills();
      setEditingBillId(null);
    }
  }, [viewMode]);

  // Linked mode: "Edit" on a saved expense bill opens it here once (header values come from the bill itself).
  const linkedEditApplied = useRef<string | null>(null);
  useEffect(() => {
    const b = linkedBill?.editBill;
    if (!b || linkedEditApplied.current === String(b.id)) return;
    linkedEditApplied.current = String(b.id);
    handleEditBill(b);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedBill?.editBill?.id]);

  // Opened from a customer order: a new bill is ATTACHED to it (reference = the order number) and keeps this page's own bill
  // category; with billId the order's existing bill opens — for editing, or read-only once it is posted to Roznamcha.
  const orderContextApplied = useRef<string | null>(null);
  useEffect(() => {
    const ctx = customerOrderContext;
    if (!ctx?.orderNo) return;
    const key = `${ctx.orderId}:${ctx.billId ?? ""}`;
    if (orderContextApplied.current === key) return;
    orderContextApplied.current = key;
    if (ctx.billId) {
      void (async () => {
        const qs = new URLSearchParams({ referenceNos: ctx.orderNo, limit: "200" });
        if (initialBillCategory) qs.set("category", initialBillCategory);
        const res = await apiGet<any>(`/api/erp/expenses?${qs.toString()}`).catch(() => null);
        const bill = ((res?.bills ?? []) as any[]).find((b) => String(b.id) === String(ctx.billId));
        if (!bill) {
          alert(tt("obill.bill_not_found", "This bill was not found for the order (it may be outside your branch scope)."));
          return;
        }
        if (bill.transferred_to_roznamcha) {
          setViewMode("list");
          setViewBill(bill);
          return;
        }
        handleEditBill(bill);
      })();
      return;
    }
    setViewMode("form");
    setBillMode("attached");
    setReferenceNo(ctx.orderNo);
    if (ctx.date && /^\d{4}-\d{2}-\d{2}$/.test(ctx.date)) setBillDate(ctx.date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerOrderContext?.orderId, customerOrderContext?.orderNo, customerOrderContext?.billId]);

  // Fetch initial countries (operational entry: branches only)
  useEffect(() => {
    apiGet<any>("/api/erp/locations/countries?withBranchesOnly=true")
      .then((res) => {
        const list = res?.countries || res?.data || [];
        setCountries(list);
        const cId = sessionInfo?.scopes?.countryIds?.[0];
        if (cId && !selectedCountry) {
          setSelectedCountry(cId);
        } else if (list.length === 1 && !selectedCountry) {
          setSelectedCountry(list[0].id);
        }
      })
      .catch(console.error);
  }, [sessionInfo]);

  // Fetch main branches when country changes
  useEffect(() => {
    if (selectedCountry) {
      apiGet<any>(`/api/branch-management/country-branches?countryId=${selectedCountry}`)
        .then((res) => {
          const list = res?.countryBranches || res?.entries || res?.data || [];
          setMainBranches(list);
          const mbId = sessionInfo?.scopes?.countryBranchIds?.[0];
          const assigned = mbId ? list.find((b: any) => b.id === mbId) : null;
          if (assigned) {
            setSelectedMainBranch(assigned.id);
          } else if (list.length === 1) {
            setSelectedMainBranch(list[0].id);
          } else if (!selectedMainBranch || !list.some((b: any) => b.id === selectedMainBranch)) {
            setSelectedMainBranch("");
          }
        })
        .catch(console.error);
    } else {
      setMainBranches([]);
      setSelectedMainBranch("");
    }
  }, [selectedCountry, sessionInfo]);

  // Fetch city branches when main branch changes
  useEffect(() => {
    if (selectedMainBranch) {
      apiGet<any>(`/api/branch-management/city-branches?countryBranchId=${selectedMainBranch}`)
        .then((res) => {
          const list = res?.cityBranches || res?.entries || res?.data || [];
          setCityBranches(list);
          const cbId = sessionInfo?.scopes?.cityBranchIds?.[0];
          const assigned = cbId ? list.find((b: any) => b.id === cbId) : null;
          if (assigned) {
            setBranch(assigned.id);
          } else if (list.length === 1 && !sessionInfo?.scopes?.isSuperAdmin) {
            setBranch(list[0].id);
          } else if (!branch || !list.some((b: any) => b.id === branch)) {
            setBranch("");
          }
        })
        .catch(console.error);
    } else {
      setCityBranches([]);
      setBranch("");
    }
  }, [selectedMainBranch]);

  // Base currency + tax codes when the City Branch changes
  useEffect(() => {
    void fetchBranchContext(branch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branch]);

  const generateNextSerial = () => "AUTO";

  // Effects
  useEffect(() => {
    if (!headerLocked) {
      setBillSerial(generateNextSerial());
      setCurrency(branchCurrency);
    }
  }, [branch, billDate, headerLocked, branchCurrency]);

  useEffect(() => {
    const q = Number(qty) || 0;
    const u = Number(unitPrice) || 0;
    if (q > 0 || u > 0) {
      setAmount(q * u);
    }
  }, [qty, unitPrice]);

  // Original → converted (base currency) → tax → final, by the SAME calculator the server re-runs on save.
  useEffect(() => {
    if (!branchCurrency || !currency || !(amount > 0)) {
      setFinalAmount(0); setTaxAmt(0); setTaxBase(0); setGrandAmount(0); setCalcError("");
      return;
    }
    try {
      const r = calculateExpenseLine({
        amount, currency, baseCurrency: branchCurrency, operation: operation === "/" ? "/" : "*",
        exchangeRate: Number(exchangeRate) || 0,
        taxMode: taxOn ? taxMode : "exempt", taxPct: taxOn ? Number(taxPct) || 0 : 0
      });
      setFinalAmount(r.convertedAmount); setTaxAmt(r.taxAmount); setTaxBase(r.taxBase); setGrandAmount(r.grandAmount); setCalcError("");
    } catch (e) {
      setFinalAmount(0); setTaxAmt(0); setTaxBase(0); setGrandAmount(0);
      setCalcError(e instanceof ExpenseCalcError ? e.message : String(e));
    }
  }, [amount, currency, branchCurrency, operation, exchangeRate, taxOn, taxMode, taxPct]);

  const showFx = Boolean(currency) && Boolean(branchCurrency) && currency !== branchCurrency;
  // Currencies a row can be entered in: every currency configured on a country, plus the branch base currency and USD
  const currencyChoices = useMemo(() => {
    const set = new Set<string>();
    if (branchCurrency) set.add(branchCurrency);
    for (const c of countries) {
      const code = String(c?.currency_code ?? c?.currencyCode ?? "").toUpperCase();
      if (code) set.add(code);
    }
    set.add("USD");
    return [...set];
  }, [countries, branchCurrency]);

  const toggleHeaderLock = () => {
    setHeaderLocked(!headerLocked);
    if (!headerLocked && !billSerial) {
      setBillSerial(generateNextSerial());
    }
  };

  const addRow = () => {
    if (!headerLocked) {
      alert(tt("ebef.alert_lock_header_first", "Please Lock the Header first."));
      return;
    }
    const cleanRef = (referenceNo || "").trim();
    const cleanDetails = (details || "").trim();

    if (billMode === "attached" && !cleanRef) {
      alert(tt("ebef.alert_linked_ref_required", "Linked Reference No is required for attached bills."));
      return;
    }
    if (!cleanDetails) {
      alert(tt("ebef.alert_enter_bill_details", "Enter details for the bill."));
      return;
    }
    if (!branchCurrency) {
      alert(contextError || tt("ebef.alert_select_city_branch", "Please select a City Branch first."));
      return;
    }
    if (calcError) {
      alert(calcError);
      return;
    }
    if (finalAmount <= 0) {
      alert(tt("ebef.alert_final_amount_zero", "Final amount must be greater than 0. Check Qty, Unit Price and FX rate."));
      return;
    }
    if (taxOn && (taxPct === "" || isNaN(Number(taxPct)))) {
      alert(tt("ebef.alert_valid_tax_pct", "Enter a valid Tax %"));
      return;
    }
    if (taxOn && Number(taxPct) > 0 && !taxCode) {
      alert(tt("ebef.alert_tax_code_required", "Choose the tax code that applies to this expense."));
      return;
    }

    const newRow: any = {
      id: newUuid(),
      rowSerial: String(rows.length + 1),
      serial: billSerial,
      branch,
      date: billDate,
      title: billMode === "attached" ? billTitle : "-",
      referenceNo: billMode === "attached" ? cleanRef : "-",
      details: cleanDetails,
      qty: Number(qty),
      unitPrice: Number(unitPrice),
      amount,
      currency,
      operation: showFx ? operation : "",
      exchangeRate: showFx ? Number(exchangeRate) : 0,
      finalAmount,
      taxOn,
      taxPct: taxOn ? Number(taxPct) : 0,
      taxAmt,
      grandAmount,
      taxMode: taxOn ? taxMode : "exempt",
      taxCode: taxOn ? taxCode : ""
    };

    setRows([...rows, newRow]);

    // Reset Entry Form
    setDetails("");
    setQty("");
    setUnitPrice("");
    setAmount(0);
    setOperation("*");
    setTaxOn(false);
    setTaxPct("");
    setTaxCode("");
    setTaxMode("exclusive");
    
    // Focus details for next row
    setTimeout(() => {
      detailsRef.current?.focus();
    }, 10);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addRow();
    }
  };

  const removeRow = (id: string) => {
    setRows(rows.filter(r => r.id !== id));
  };

  const handleSaveToDatabase = async () => {
    if (!branch) {
      alert(tt("ebef.alert_select_city_branch", "Please select a City Branch first."));
      return;
    }
    if (linkedBill && !formCreditLedgerId) {
      alert(tt("ebl.credit_required", "Choose the credit (cash / bank) account."));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        header: {
          id: editingBillId || undefined,
          billSerial: "AUTO",
          branch,
          billDate,
          billMode,
          billTitle,
          referenceNo: referenceNo || undefined,
          debitLedgerId: formDebitLedgerId || undefined,
          creditLedgerId: formCreditLedgerId || undefined,
          ...(linkedBill ? { billExpenseId: linkedBill.billExpenseId, expenseKind: linkedBill.kind, ...(linkedBill.pendingBillId && !linkedBill.editBill ? { pendingBillId: linkedBill.pendingBillId } : {}) } : {})
        },
        entries: rows.map(r => ({
          rowSerial: Number(r.rowSerial),
          details: r.details,
          qty: r.qty,
          unitPrice: r.unitPrice,
          amount: r.amount,
          currency: r.currency,
          operation: r.operation,
          exchangeRate: r.exchangeRate,
          finalAmount: r.finalAmount,
          taxOn: r.taxOn,
          taxPct: r.taxPct,
          taxAmt: r.taxAmt,
          grandAmount: r.grandAmount,
          taxMode: r.taxMode,
          taxCode: r.taxCode || undefined
        }))
      };
      const res = await apiPost<any>("/api/erp/expenses", payload);
      if (res?.billId && intake.draft) await intake.consume(String(res.billId));
      alert(editingBillId ? "Expenses Bill updated successfully!" : "Expenses Bill saved successfully!");
      setRows([]);
      // the next bill keeps this page's category (an empty title saved bills outside every register) and, on an order, its reference
      setBillTitle(initialBillCategory || "");
      setReferenceNo(customerOrderContext?.orderNo ?? "");
      setEditingBillId(null);
      fetchRecentBills();
      if (linkedBill) { onLinkedSaved?.(); return; }
      setViewMode("list");
    } catch (err: any) {
      alert(err.message || "Failed to save bill.");
    } finally {
      setSaving(false);
    }
  };

  const totalFinal = rows.reduce((sum, r) => sum + r.grandAmount, 0);

  const previewBill = useMemo(() => {
    return {
      serial_no: billSerial,
      bill_date: billDate,
      reference_no: referenceNo,
      bill_title: billTitle,
      transferred_to_roznamcha: false,
      profiles: { full_name: sessionInfo?.user?.fullName || "—", id: sessionInfo?.user?.id || "SYS" },
      city_branches: { 
        name: cityBranches.find(b => b.id === branch)?.name || branch,
        countries: { 
          name: countries.find(c => c.id === selectedCountry)?.name || "Country", 
          currency_code: branchCurrency 
        }
      },
      expenses_bill_lines: rows.map(r => ({
        qty: r.qty,
        details: r.details,
        unit_price: r.unitPrice,
        tax_pct: r.taxPct,
        tax_amt: r.taxAmt,
        amount: r.amount,
        grand_amount: r.grandAmount
      })),
      debit_ledger_id: formDebitLedgerId,
      credit_ledger_id: formCreditLedgerId,
      debit_ledger_name: ledgers.find(l => l.ledgerId === formDebitLedgerId)?.ledgerName ?? linkedBill?.debitLedgerName,
      credit_ledger_name: ledgers.find(l => l.ledgerId === formCreditLedgerId)?.ledgerName
    };
  }, [billSerial, billDate, referenceNo, billTitle, sessionInfo, cityBranches, branch, countries, selectedCountry, branchCurrency, rows, formDebitLedgerId, formCreditLedgerId, ledgers]);

  const formFilteredLedgers = useMemo(() => {
    return ledgers
      .filter(l => {
        if (l.cityBranchId) return l.cityBranchId === branch;
        if (l.countryId) return l.countryId === selectedCountry;
        return true;
      })
      // camelCase LedgerLookupRow fields (ledgerId/ledgerName/ledgerCurrency); the old id/name
      // keys were always undefined, producing undefined option values that crashed cmdk.
      .map(l => ({
        label: `${l.ledgerName ?? ""} - ${l.ledgerCurrency || ""}`,
        value: l.ledgerId
      }))
      .filter(o => o.value);
  }, [ledgers, selectedCountry, branch]);

  return (
    <div dir={isRtl ? "rtl" : "ltr"} className="min-h-screen bg-slate-50 p-3 sm:p-4 md:p-6 pb-24 text-sm font-sans">
      <div id="pdf-print-container" className="hidden print:block">
        {printStyle === 1 ? (
          <ExpensesInvoicePrint bill={previewBill} />
        ) : (
          <ExpensesInvoicePrintStyle2 bill={previewBill} />
        )}
      </div>

      <div className="print:hidden">
      {/* Linked bill opens full screen over the page header, so it carries its own Back and ✕ (owner 15-Dec-2026):
          both return to the screen it was opened from (Bill Expenses / P/S Journal transfer form). */}
      {linkedBill && (
        <div className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 py-2 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95" data-testid="linked-bill-topbar">
          <button type="button" onClick={() => onLinkedClose?.()} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-[12px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" /> {tt("common.back", "Back")}
          </button>
          <div className="min-w-0 flex-1 break-words text-center text-[13px] font-black text-slate-800 dark:text-slate-100">
            {tt("ebl.title", "Expenses Bill")} — {tt(`ebl.kind_${linkedBill.kind}`, linkedBill.kind)} · <bdi className="font-mono">{linkedBill.billNo}</bdi>
          </div>
          <button type="button" aria-label={tt("common.close", "Close")} onClick={() => onLinkedClose?.()} className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {/* Page header — the demo kit's thin blue top bar (same title, NEW badge and buttons as before) */}
      <DemoTopBar
        className="mb-4"
        icon={<FileText />}
        title={<span className="inline-flex flex-wrap items-center gap-2">
            {linkedBill
              ? `${tt("ebl.title", "Expenses Bill")} — ${tt(`ebl.kind_${linkedBill.kind}`, linkedBill.kind)}`
              : initialBillCategory === "daily_expenses"
              ? tt("exp.daily_bill_title", "Daily Operational Expenses Bill")
              : initialBillCategory === "customer_expenses"
              ? tt("exp.customer_bill_title", "Customer Expenses Bill")
              : initialBillCategory === "customs_expenses"
              ? tt("exp.customs_bill_title", "Customs Expenses Bill")
              : initialBillCategory === "truck_expenses"
              ? tt("exp.truck_bill_title", "Truck Expenses Bill")
              : initialBillCategory === "truck_freight_rent"
              ? tt("exp.truck_freight_bill_title", "Truck Freight / Rent Bill")
              : initialBillCategory === "other_expenses"
              ? tt("exp.other_bill_title", "Other Expenses Bill")
              : tt("exp.office_bill_title", "Office / Home Expenses Bill")}
            <span className="bg-amber-400 text-amber-950 text-[11px] font-black px-1.5 py-0.5 rounded shadow-xs uppercase tracking-wider whitespace-nowrap">NEW</span>
          </span>}
      >
          {viewMode === "list" ? (
            <button type="button" onClick={() => setViewMode("form")} className={demoNewBtn}>
              <Plus className="h-3.5 w-3.5" /> {tt("exp.new_bill", "New Bill")}
            </button>
          ) : (
            <div className="flex flex-wrap gap-1.5 items-center" ref={headerMenuRef}>
              <button type="button" onClick={() => (linkedBill ? onLinkedClose?.() : setViewMode("list"))} className={demoGhostBtn}>
                {linkedBill ? tt("ebl.close", "Back to bill") : tt("common.cancel", "Cancel")}
              </button>
              <button type="button" className={demoWhiteBtn} onClick={() => setViewMode("list")}>
                <Eye className="h-3.5 w-3.5" /> {tt("exp.view_history", "View History")}
              </button>
              <div className="relative">
                <button type="button" className={demoGhostBtn} onClick={() => setHeaderMenuOpen(!headerMenuOpen)}>
                  {tt("exp.actions", "Actions")} <MoreHorizontal className="h-4 w-4" />
                </button>
                {headerMenuOpen && (
                  <div className="absolute end-0 mt-1 w-56 max-w-[calc(100vw-1.5rem)] bg-white border rounded-md shadow-lg z-50 overflow-hidden text-start text-sm py-1 text-slate-900">
                    <button className="flex w-full px-3 py-2 text-slate-700 hover:bg-slate-50 items-center gap-2" onClick={() => { setHeaderMenuOpen(false); handleGeneratePdf(1); }}>
                      <Printer className="w-4 h-4" /> {tt("exp.pdf_style1", "PDF / Print (Style 1)")}
                    </button>
                    <button className="flex w-full px-3 py-2 text-slate-700 hover:bg-slate-50 items-center gap-2" onClick={() => { setHeaderMenuOpen(false); handleGeneratePdf(2); }}>
                      <Printer className="w-4 h-4" /> {tt("exp.pdf_style2", "PDF / Print (Style 2)")}
                    </button>
                    <button className="flex w-full px-3 py-2 text-slate-700 hover:bg-slate-50 items-center gap-2" onClick={() => { setHeaderMenuOpen(false); handleExpensesBillPrint(); }}>
                      <Printer className="w-4 h-4" /> Expenses Bill (View / Print)
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
      </DemoTopBar>

      <div className={viewMode === "list" ? "hidden" : "space-y-4 mb-8"}>
          {intake.draft ? (
            <div className="flex items-start gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-900">
              <Sparkles className="h-4 w-4 mt-0.5 shrink-0 text-violet-600" />
              <span>
                {tt("dintake.wizard_prefilled", "Fields pre-filled from an AI-reviewed document draft")} — {intake.draftNo}. {tt("dintake.wizard_prefilled_hint", "Review every value, then save. The draft is recorded against this entry.")}
                {intake.consumed ? " ✓" : ""}
              </span>
            </div>
          ) : null}
          <StepForm storageKey="expenses-bill" steps={[
            { title: linkedBill ? (linkedBill.sourceKind === "purchase" ? tt("ebl.card_src_purchase", "1. Purchase Bill") : linkedBill.sourceKind === "sales" ? tt("ebl.card_src_sales", "1. Sales Bill") : tt("ebl.card_src_other", "1. Source Bill")) : tt("exp.branch_session", "1. Branch & Session Details") },
            { title: linkedBill ? tt("ebl.card_new_bill", "2. New Expense Bill") : tt("exp.bill_info", "2. Bill Info") },
            { title: tt("exp.debit_account", "3. Debit Account") },
            { title: tt("exp.credit_account", "4. Credit Account") },
            { title: tt("exp.summary_card", "5. Summary") },
            { title: tt("exp.add_new_entry", "Add New Entry"), hint: tt("exp.step_entries", "Bill lines") },
          ]}>
          {/* TOP REPORTS ROW (5 Steps) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
            
            <StepPane index={0} paneKey="expenses-bill">
            {/* Linked mode — card 1 is the ORIGINAL bill (Purchase / Sales) this expense bill belongs to */}
            {linkedBill && (
              <Card data-testid="linked-source-card" className="rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] border-t-[3px] border-t-indigo-500">
                <CardHeader className="pt-3 pb-2 px-3.5 bg-white border-b border-slate-100 dark:bg-slate-900 dark:border-slate-800">
                  <CardTitle className="text-xs uppercase font-bold text-slate-600 flex items-center gap-1.5"><Building2 className="w-3.5 h-3.5" /> {linkedBill.sourceKind === "purchase" ? tt("ebl.card_src_purchase", "1. Purchase Bill") : linkedBill.sourceKind === "sales" ? tt("ebl.card_src_sales", "1. Sales Bill") : tt("ebl.card_src_other", "1. Source Bill")}</CardTitle>
                </CardHeader>
                <CardContent className="p-3 space-y-1.5">
                  {linkedBill.sourceRows.map((r) => (
                    <div key={r.key} className="flex justify-between items-start gap-2 text-xs">
                      <span className="text-slate-500 font-medium">{tt(r.key, r.key)}</span>
                      <span className="font-semibold text-slate-800 text-end">{r.value || "—"}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Report 1: Branch & Session Details */}
            {!linkedBill && (
            <Card className="rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] border-t-[3px] border-t-indigo-500 opacity-90 hover:opacity-100 transition-opacity">
              <CardHeader className="pt-3 pb-2 px-3.5 bg-white border-b border-slate-100 dark:bg-slate-900 dark:border-slate-800">
                <CardTitle className="text-xs uppercase font-bold text-slate-600 flex items-center gap-1.5"><Building2 className="w-3.5 h-3.5" /> {tt("exp.branch_session", "1. Branch & Session Details")}</CardTitle>
              </CardHeader>
              <CardContent className="p-3 space-y-3">
                {/* User / Role Row */}
                <div className="flex justify-between items-center text-xs pb-2 border-b border-slate-100">
                  <span className="text-slate-500 font-medium">{tt("common.user", "User")}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-700">{sessionInfo?.user?.fullName || "superadmin"}</span>
                    <span className="font-semibold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded text-[11px] whitespace-nowrap">
                      {sessionInfo?.roles?.[0] ? sessionInfo.roles[0].replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase()) : "Super Admin"}
                    </span>
                  </div>
                </div>

                {/* Name Row */}
                <div className="flex justify-between items-center text-xs pb-2 border-b border-slate-100">
                  <span className="text-slate-500 font-medium">{tt("common.name", "Name")}</span>
                  <span className="font-semibold text-slate-700">{sessionInfo?.user?.fullName || "superadmin"}</span>
                </div>

                {/* Date Row */}
                <div className="flex justify-between items-center text-xs pb-2 border-b border-slate-100">
                  <span className="text-slate-500 font-medium">{tt("common.date", "Date")}</span>
                  <span className="font-semibold text-slate-700" suppressHydrationWarning>{new Date().toLocaleDateString()}</span>
                </div>

                {/* Day Row */}
                <div className="flex justify-between items-center text-xs pb-2 border-b border-slate-100">
                  <span className="text-slate-500 font-medium">{tt("exp.day_label", "Day")}</span>
                  <span className="font-semibold text-slate-700" suppressHydrationWarning>{new Date().toLocaleDateString(undefined, { weekday: 'long' })}</span>
                </div>

                {/* Country Row */}
                <div className="flex justify-between items-center text-xs pb-1 border-b border-slate-100">
                  <span className="text-slate-500 font-medium">{tt("common.country", "Country")}</span>
                  <div className="relative inline-flex items-center group cursor-pointer">
                    <select
                      className="appearance-none bg-transparent border-0 p-0 pr-5 font-bold text-slate-700 text-right focus:ring-0 cursor-pointer text-xs z-10 w-[140px]"
                      value={selectedCountry}
                      onChange={(e) => setSelectedCountry(e.target.value)}
                      disabled={headerLocked}
                    >
                      <option value="">{tt("exp.select_placeholder", "Select...")}</option>
                      {countries.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <MapPin className="w-3.5 h-3.5 text-blue-500 absolute right-0 pointer-events-none group-hover:scale-110 transition-transform" />
                  </div>
                </div>

                {/* Main Branch Row */}
                <div className="flex justify-between items-center text-xs pb-1 border-b border-slate-100">
                  <span className="text-slate-500 font-medium">{tt("exp.main_branch", "Main Branch")}</span>
                  <div className="relative inline-flex items-center group cursor-pointer">
                    <select
                      className="appearance-none bg-transparent border-0 p-0 pr-5 font-bold text-slate-700 text-right focus:ring-0 cursor-pointer text-xs z-10 w-[140px]"
                      value={selectedMainBranch}
                      onChange={(e) => setSelectedMainBranch(e.target.value)}
                      disabled={headerLocked}
                    >
                      <option value="">{tt("exp.select_placeholder", "Select...")}</option>
                      {mainBranches.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                    <MapPin className="w-3.5 h-3.5 text-blue-500 absolute right-0 pointer-events-none group-hover:scale-110 transition-transform" />
                  </div>
                </div>

                {/* City Branch Row */}
                <div className="flex justify-between items-center text-xs pb-1 border-b border-slate-100">
                  <span className="text-slate-500 font-medium">{tt("exp.city_branch", "City Branch")}</span>
                  <div className="relative inline-flex items-center group cursor-pointer">
                    <select
                      className="appearance-none bg-transparent border-0 p-0 pr-5 font-bold text-slate-700 text-right focus:ring-0 cursor-pointer text-xs z-10 w-[140px]"
                      disabled={headerLocked}
                      value={branch}
                      onChange={e=>setBranch(e.target.value)}
                    >
                      <option value="">{tt("exp.select_placeholder", "Select...")}</option>
                      {cityBranches.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <MapPin className="w-3.5 h-3.5 text-blue-500 absolute right-0 pointer-events-none group-hover:scale-110 transition-transform" />
                  </div>
                </div>

                {/* Base Currency Row */}
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500 font-medium">{tt("exp.base_currency", "Base Currency")}</span>
                  <span className="font-bold text-slate-700"><CurrencyName code={branchCurrency} /></span>
                </div>

                {/* Session Time */}
                <div className="flex justify-between items-center text-xs pt-1 border-t border-slate-50">
                  <span className="text-slate-500 font-medium">{tt("exp.session_time", "Session Time")}</span>
                  <span className="font-semibold text-slate-700" suppressHydrationWarning>{new Date().toLocaleDateString()} {new Date().toLocaleTimeString()}</span>
                </div>
              </CardContent>
            </Card>

            )}

            </StepPane>
            <StepPane index={1} paneKey="expenses-bill">
            {/* Report 2: Bill Info */}
            <Card className={`rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] border-t-[3px] transition-colors duration-300 opacity-90 hover:opacity-100 ${headerLocked ? "border-t-emerald-500 bg-emerald-50/10" : "border-t-amber-400"}`}>
              <CardHeader className="pt-3 pb-2 px-3.5 bg-white border-b border-slate-100 dark:bg-slate-900 dark:border-slate-800">
                <CardTitle className="text-xs uppercase font-bold text-slate-600 flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> {linkedBill ? tt("ebl.card_new_bill", "2. New Expense Bill") : tt("exp.bill_info", "2. Bill Info")}</CardTitle>
              </CardHeader>
              <CardContent className="p-3 space-y-2">
                {linkedBill && (
                  <div data-testid="linked-bill-block" className="text-[11px] bg-blue-50 p-1.5 rounded border border-blue-100 text-slate-700 space-y-0.5">
                    <div className="flex justify-between"><span className="text-slate-500">{tt("ebl.kind", "Expense for")}</span><span className="font-bold">{tt(`ebl.kind_${linkedBill.kind}`, linkedBill.kind)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">{tt("common.user", "User")}</span><span className="font-semibold">{sessionInfo?.user?.fullName || "—"}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">{tt("exp.base_currency", "Base Currency")}</span><span className="font-semibold"><CurrencyName code={branchCurrency || "—"} /></span></div>
                  </div>
                )}
                <div className={`flex justify-between items-center text-xs pb-2 border-b border-slate-100 ${linkedBill ? "hidden" : ""}`}>
                  <select 
                    className="appearance-none bg-transparent font-bold text-slate-700 text-xs focus:ring-0 cursor-pointer w-[140px]"
                    value={`${billMode}-${billTitle}`}
                    onChange={(e) => {
                       const parts = e.target.value.split('-');
                       const mode = parts[0];
                       const title = parts.slice(1).join('-');
                       setBillMode(mode);
                       setBillTitle(title);
                    }}
                    disabled={headerLocked}
                  >
                    <option value="new-customer_expenses">{tt("exp.customer_expenses_bill", "Customer Expenses Bill")}</option>
                    <option value="new-customs_expenses">{tt("exp.customs_expenses_bill", "Customs Expenses Bill")}</option>
                    <option value="new-truck_expenses">{tt("exp.truck_expenses_bill", "Truck Expenses Bill")}</option>
                    <option value="new-truck_freight_rent">{tt("exp.truck_freight_bill", "Truck Freight / Rent Bill")}</option>
                    <option value="new-other_expenses">{tt("exp.other_expenses_bill", "Other Expenses Bill")}</option>
                    <option value="new-office_home">{tt("exp.office_home_bill", "Office / Home Bill")}</option>
                    <option value="new-daily_expenses">{tt("exp.daily_ops_bill", "Daily Operational Bill")}</option>
                    <option value="new-purchase">{tt("exp.general_purchase_bill", "General Purchase Bill")}</option>
                    <option value="attached-purchase">{tt("exp.attached_purchase", "Attached (Purchase)")}</option>
                    <option value="attached-sale">{tt("exp.attached_sale", "Attached (Sale)")}</option>
                    <option value="attached-customer_order">{tt("exp.attached_customer_order", "Attached (Customer Order)")}</option>
                    {/* a bill attached to a customer order keeps its own category (customs / truck / customer / other) */}
                    {billMode === "attached" && !["purchase", "sale", "customer_order"].includes(billTitle) && (
                      <option value={`attached-${billTitle}`}>{tt("obill.attached_to_order", "Attached to customer order")}</option>
                    )}
                  </select>
                  <Input placeholder={tt("exp.search_bill_no", "Search Bill No...")} className="h-6 text-xs w-[130px] border-slate-200" disabled={headerLocked || billMode === 'new'} />
                </div>
                <div className={`text-[11px] bg-slate-50 p-1.5 rounded border border-slate-100 text-slate-600 italic ${linkedBill ? "hidden" : ""}`}>
                  {tt("exp.bill_type_hint", "Select bill type to attach references.")}
                </div>

                <div className="flex justify-between items-center text-xs pt-1">
                  <span className="text-slate-500 font-medium">{tt("exp.bill_number", "Bill Number")}</span>
                  <span className="font-bold text-slate-800 bg-slate-100 px-1 rounded">{billSerial}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500 font-medium">{tt("common.date", "Date")}</span>
                  <input type="date" className="border border-slate-200 rounded px-1 w-[110px] h-6 text-slate-700 bg-white" disabled={headerLocked} value={billDate} onChange={e=>setBillDate(e.target.value)} />
                </div>

                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500 font-medium">{tt("exp.super_admin_sr", "Super Admin Sr.")}</span>
                  <span className="font-semibold text-slate-600">—</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-500 font-medium">{tt("exp.country_sr", "Country Sr.")}</span>
                  <span className="font-semibold text-slate-600">—</span>
                </div>
              </CardContent>
            </Card>

            </StepPane>
            <StepPane index={2} paneKey="expenses-bill">
            {/* Report 3: Debit Account */}
            <Card className={`rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] border-t-[3px] transition-colors duration-300 opacity-90 hover:opacity-100 flex flex-col ${headerLocked ? "border-t-emerald-500 bg-emerald-50/10" : "border-t-blue-500"}`}>
              <CardHeader className="pt-3 pb-2 px-3.5 bg-white border-b border-slate-100 dark:bg-slate-900 dark:border-slate-800">
                <CardTitle className="text-xs uppercase font-bold text-blue-600 flex justify-between items-center">
                  <span className="flex items-center gap-1.5"><ArrowRightLeft className="w-3.5 h-3.5" /> {tt("exp.debit_account", "3. Debit Account")}</span>
                  <Button variant="ghost" size="sm" className={`h-5 w-5 p-0 text-blue-600 hover:bg-blue-100 ${linkedBill ? "hidden" : ""}`} onClick={() => setIsDebitSearchOpen(!isDebitSearchOpen)} disabled={headerLocked}>
                    <Search className="h-3 w-3" />
                  </Button>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3 flex flex-col flex-1">
                <div className="space-y-2 flex-1 flex flex-col">
                  {linkedBill ? (
                    <div data-testid="linked-debit-account" className="rounded border border-blue-100 bg-blue-50/60 p-2 text-xs font-bold text-blue-700">{linkedBill.debitLedgerName}{(linkedBill.debitLedgerCode || linkedBill.debitLedgerCurrency) && (<div className="mt-1 flex justify-between text-[11px] font-normal text-slate-600"><span>{linkedBill.debitLedgerCode || ""}</span><span className="font-semibold"><CurrencyName code={linkedBill.debitLedgerCurrency || ""} /></span></div>)}</div>
                  ) : isDebitSearchOpen ? (
                    <div className="w-full rounded border border-blue-200 bg-blue-50/50 p-1 mb-2">
                       <SearchableSelect
                         value={formDebitLedgerId}
                         onChange={(val) => { setFormDebitLedgerId(val); setIsDebitSearchOpen(false); }}
                         options={formFilteredLedgers}
                         placeholder={tt("exp.search_debit_ledger", "Search debit ledger...")}
                         className="text-xs"
                         disabled={headerLocked}
                       />
                    </div>
                  ) : formDebitLedgerId ? (
                    <RenderAccountDetail 
                      ledger={ledgers.find(l => l.ledgerId === formDebitLedgerId)}
                      colorClass="text-blue-600" 
                      borderColorClass="border-blue-100" 
                    />
                  ) : (
                    <Button 
                      variant="outline" 
                      size="sm" 
                      className="w-fit text-xs border-dashed border-blue-300 text-blue-600 bg-blue-50/50 hover:bg-blue-100 hover:text-blue-700 mb-2" 
                      onClick={() => !headerLocked && setIsDebitSearchOpen(true)} 
                      disabled={headerLocked}
                    >
                      <Search className="h-3.5 w-3.5 mr-1.5" /> {tt("exp.select_account", "Select Account")}
                    </Button>
                  )}

                  <div className="text-[11px] text-slate-500 bg-blue-50 p-1.5 rounded border border-blue-100 mt-auto">
                    {linkedBill ? (linkedBill.sourceKind === "sales" ? tt("ebl.debit_sales", "Debit: the sales account of this bill (the account that made the sale). It cannot be changed.") : tt("ebl.debit_purchase", "Debit: the purchase account of this bill (the account that took the goods). It cannot be changed.")) : tt("exp.debit_account_hint", "This account will be debited for the expense amount.")}
                  </div>
                </div>
              </CardContent>
            </Card>

            </StepPane>
            <StepPane index={3} paneKey="expenses-bill">
            {/* Report 4: Credit Account */}
            <Card className={`rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] border-t-[3px] transition-colors duration-300 opacity-90 hover:opacity-100 flex flex-col ${headerLocked ? "border-t-emerald-500 bg-emerald-50/10" : "border-t-emerald-500"}`}>
              <CardHeader className="pt-3 pb-2 px-3.5 bg-white border-b border-slate-100 dark:bg-slate-900 dark:border-slate-800">
                <CardTitle className="text-xs uppercase font-bold text-emerald-600 flex justify-between items-center">
                  <span className="flex items-center gap-1.5"><ArrowRightLeft className="w-3.5 h-3.5" /> {tt("exp.credit_account", "4. Credit Account")}</span>
                  <Button variant="ghost" size="sm" className="h-5 w-5 p-0 text-emerald-600 hover:bg-emerald-100" onClick={() => setIsCreditSearchOpen(!isCreditSearchOpen)} disabled={headerLocked}>
                    <Search className="h-3 w-3" />
                  </Button>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3 flex flex-col flex-1">
                <div className="space-y-2 flex-1 flex flex-col">
                  {isCreditSearchOpen ? (
                    <div className="w-full rounded border border-emerald-200 bg-emerald-50/50 p-1 mb-2">
                       <SearchableSelect
                         value={formCreditLedgerId}
                         onChange={(val) => { setFormCreditLedgerId(val); setIsCreditSearchOpen(false); }}
                         options={formFilteredLedgers}
                         placeholder={tt("exp.search_credit_ledger", "Search credit ledger...")}
                         className="text-xs"
                         disabled={headerLocked}
                       />
                    </div>
                  ) : formCreditLedgerId ? (
                    <RenderAccountDetail 
                      ledger={ledgers.find(l => l.ledgerId === formCreditLedgerId)}
                      colorClass="text-emerald-600" 
                      borderColorClass="border-emerald-100" 
                    />
                  ) : (
                    <Button 
                      variant="outline" 
                      size="sm" 
                      className="w-fit text-xs border-dashed border-emerald-300 text-emerald-600 bg-emerald-50/50 hover:bg-emerald-100 hover:text-emerald-700 mb-2" 
                      onClick={() => !headerLocked && setIsCreditSearchOpen(true)} 
                      disabled={headerLocked}
                    >
                      <Search className="h-3.5 w-3.5 mr-1.5" /> {tt("exp.select_account", "Select Account")}
                    </Button>
                  )}

                  <div className="text-[11px] text-slate-500 bg-emerald-50 p-1.5 rounded border border-emerald-100 mt-auto">
                    {linkedBill ? tt("ebl.credit_hint", "Credit: the cash / bank account the expense is paid from.") : tt("exp.credit_account_hint", "This account will be credited (e.g. Cash or Bank).")}
                  </div>
                </div>
              </CardContent>
            </Card>

            </StepPane>
            <StepPane index={4} paneKey="expenses-bill">
            {/* Report 5: Summary & Action */}
            <Card className={`rounded-2xl border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-18px_rgba(15,23,42,0.3)] border-t-[3px] transition-colors duration-300 opacity-90 hover:opacity-100 ${headerLocked ? "border-t-emerald-500 bg-emerald-50/10" : "border-t-amber-400"}`}>
              <CardHeader className="pt-3 pb-2 px-3.5 bg-white border-b border-slate-100 dark:bg-slate-900 dark:border-slate-800">
                <CardTitle className="text-xs uppercase font-bold text-slate-600 flex justify-between items-center">
                  <span className="flex items-center gap-1.5"><Settings2 className="w-3.5 h-3.5" /> {tt("exp.summary_card", "5. Summary")}</span>
                  <span className="text-[11px] font-mono text-amber-600 bg-amber-50 px-1 rounded border border-amber-200">{billSerial.split("-")[2] || billSerial}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3 flex flex-col h-full">
                {linkedBill && (
                  <div data-testid="linked-expense-bill-no" className="mb-2 rounded border border-amber-200 bg-amber-50/60 p-1.5 text-[11px]">
                    <div className="flex justify-between"><span className="text-slate-500">{tt("ebl.expense_bill_no", "Expense bill no.")}</span><span className="font-mono font-bold text-slate-800">{billSerial === "AUTO" ? "AUTO" : billSerial}</span></div>
                    <div className="mt-0.5 text-slate-500">{tt("ebl.bill_no_on_save", "Assigned automatically when saved")}</div>
                  </div>
                )}
                {billMode === "attached" ? (
                  <div className="space-y-1 mb-2">
                    <Label className="text-[11px] font-bold text-slate-600">{tt("exp.reference_no", "Reference No")}</Label>
                    <Input placeholder={tt("exp.ref_placeholder", "e.g. P-2025-0078")} className="h-7 text-xs border-primary/30" disabled={headerLocked} value={referenceNo} onChange={e=>setReferenceNo(e.target.value)}/>
                  </div>
                ) : (
                  <div className="space-y-1 mb-2">
                    <Label className="text-[11px] font-bold text-slate-600">{tt("exp.reference_no", "Reference No")}</Label>
                    <Input placeholder={tt("exp.ref_optional", "Optional reference...")} className="h-7 text-xs border-primary/30" disabled={headerLocked} value={referenceNo} onChange={e=>setReferenceNo(e.target.value)}/>
                  </div>
                )}
                
                <div className="mt-auto pt-2 border-t border-slate-100">
                  <Button 
                    variant={headerLocked ? "outline" : "default"}
                    onClick={toggleHeaderLock}
                    size="sm"
                    className={`w-full h-7 text-xs shadow-sm ${headerLocked ? "border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100" : "bg-amber-500 hover:bg-amber-600 text-white"}`}
                  >
                    {headerLocked ? <><Unlock className="h-3.5 w-3.5 mr-1" /> {tt("exp.unlock_header", "Unlock Header")}</> : <><Lock className="h-3.5 w-3.5 mr-1" /> {tt("exp.lock_header", "Lock Header")}</>}
                  </Button>
                </div>
              </CardContent>
            </Card>

            </StepPane>
          </div>

      <StepPane index={5} paneKey="expenses-bill" wide>
      {/* ENTRY CARD */}
      <Card className={`overflow-hidden rounded-[18px] border-slate-200 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)] transition-opacity duration-300 ${!headerLocked ? "opacity-50 pointer-events-none" : "opacity-100"}`}>
        <DemoListBar testId="exp-entry-bar" title={<span className="inline-flex items-center gap-2"><LayoutDashboard className="h-4 w-4" />{tt("exp.add_new_entry", "Add New Entry")}</span>} />
        <CardContent className="pt-4">
          <div className="mb-3">
            <VoiceFormFill
              context="expenses"
              lang={lang}
              compact
              onApply={(f) => {
                if (f.details) setDetails(String(f.details));
                if (f.expenseAmount != null && f.expenseAmount !== "") { setQty(1); setUnitPrice(Number(f.expenseAmount)); }
                if (f.currency) setCurrency(String(f.currency).toUpperCase().slice(0, 3));
              }}
            />
          </div>
          <div className="flex flex-wrap items-end gap-3">

            {/* Details */}
            <div className="flex-1 min-w-[200px] space-y-1">
              <Label className="text-xs">{tt("exp.details_label", "Details")}</Label>
              <Input ref={detailsRef} value={details} onChange={e => setDetails(e.target.value)} onKeyDown={handleKeyDown} placeholder={tt("exp.details_placeholder", "Item or expense details...")} />
            </div>

            {/* Qty & Unit Price */}
            <div className="w-20 space-y-1">
              <Label className="text-xs">{tt("exp.qty", "Qty")}</Label>
              <Input type="number" value={qty} onChange={e => setQty(e.target.value ? Number(e.target.value) : "")} onKeyDown={handleKeyDown} />
            </div>
            <div className="w-24 space-y-1">
              <Label className="text-xs">{tt("exp.unit_price", "Unit Price")}</Label>
              <Input type="number" step="0.01" value={unitPrice} onChange={e => setUnitPrice(e.target.value ? Number(e.target.value) : "")} onKeyDown={handleKeyDown} />
            </div>
            <div className="w-28 space-y-1">
              <Label className="text-xs text-slate-600 font-semibold">{tt("common.amount", "Amount")}</Label>
              <Input type="number" step="0.01" value={amount || ""} onChange={e => setAmount(Number(e.target.value) || 0)} onKeyDown={handleKeyDown} className="bg-white text-right font-mono" placeholder="0.00" />
            </div>

            {/* Currency & FX */}
            <div className="w-24 space-y-1">
              <Label className="text-xs">{tt("exp.currency_label", "Currency")}</Label>
              <select 
                value={currency} 
                onChange={e => setCurrency(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
              >
                {currencyChoices.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            
            {showFx && (
              <>
                <div className="w-16 space-y-1">
                  <Label className="text-xs">{tt("exp.op_label", "Op")}</Label>
                  <select
                    value={operation}
                    onChange={e => setOperation(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <option value="*">×</option>
                    <option value="/">÷</option>
                  </select>
                </div>
                <div className="w-24 space-y-1">
                  <Label className="text-xs">{tt("exp.ex_rate", "Ex. Rate")}</Label>
                  <Input type="number" step="0.0001" value={exchangeRate} onChange={e => setExchangeRate(e.target.value ? Number(e.target.value) : "")} onKeyDown={handleKeyDown} />
                </div>
              </>
            )}

            <div className="w-32 space-y-1">
              <Label className="text-xs font-semibold text-slate-600">{tt("exp.final_amount", "Final Amount")}{branchCurrency ? ` (${branchCurrency})` : ""}</Label>
              <Input readOnly value={finalAmount.toFixed(2)} className="bg-slate-100 text-right font-mono font-semibold" />
            </div>

            {/* TAX */}
            <div className="w-24 space-y-1">
              <Label className="text-xs">{tt("exp.apply_tax", "Apply Tax?")}</Label>
              <div className="flex bg-slate-100 p-0.5 rounded-md border">
                <button 
                  type="button"
                  className={`flex-1 text-xs py-1.5 rounded-sm transition-colors ${!taxOn ? "bg-white shadow-sm font-medium" : "text-slate-500 hover:text-slate-700"}`}
                  onClick={() => setTaxOn(false)}
                >
                  {tt("exp.tax_no", "No")}
                </button>
                <button
                  type="button"
                  className={`flex-1 text-xs py-1.5 rounded-sm transition-colors ${taxOn ? "bg-amber-100 text-amber-700 font-bold shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
                  onClick={() => setTaxOn(true)}
                >
                  {tt("exp.tax_yes", "Yes")}
                </button>
              </div>
            </div>

            {taxOn && (
              <>
                <div className="w-48 space-y-1 animate-in fade-in zoom-in duration-200">
                  <Label className="text-xs text-amber-600 font-bold">{tt("exp.tax_code", "Tax Code")}</Label>
                  <div className="flex flex-col gap-1">
                    <select
                      value={taxCode}
                      onChange={e => {
                        const selectedVal = e.target.value;
                        if (selectedVal === "NEW_TAX_CODE") {
                          setNewTaxOpen(true);
                          return;
                        }
                        if (!selectedVal) {
                          setTaxCode("");
                          setTaxPct("");
                          return;
                        }
                        const opt = taxOptions.find((o) => o.code === selectedVal);
                        setTaxCode(selectedVal);
                        setTaxPct(opt ? opt.rate : "");
                      }}
                      className="flex h-9 w-full rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-900 font-semibold cursor-pointer"
                    >
                      <option value="">{tt("exp.select_placeholder", "Select...")}</option>
                      {taxOptions.map(t => (
                        <option key={t.code} value={t.code}>{t.code} ({t.rate}%)</option>
                      ))}
                      <option value="NEW_TAX_CODE" className="font-bold text-primary">{tt("exp.add_new_tax", "+ Add New Tax")}</option>
                    </select>
                  </div>
                </div>
                <div className="w-32 space-y-1 animate-in fade-in zoom-in duration-200">
                  <Label className="text-xs text-slate-500">{tt("exp.tax_mode", "Tax treatment")}</Label>
                  <select
                    value={taxMode}
                    onChange={(e) => setTaxMode(e.target.value === "inclusive" ? "inclusive" : "exclusive")}
                    className="flex h-9 w-full rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-900 font-semibold cursor-pointer"
                  >
                    <option value="exclusive">{tt("exp.tax_exclusive", "Tax added on top")}</option>
                    <option value="inclusive">{tt("exp.tax_inclusive", "Tax included in price")}</option>
                  </select>
                </div>
                <div className="w-28 space-y-1 animate-in fade-in zoom-in duration-200">
                  <Label className="text-xs text-slate-500">{tt("exp.tax_amt", "Tax Amt")}</Label>
                  <Input readOnly value={taxAmt.toFixed(2)} className="bg-slate-50 text-right font-mono" />
                </div>
              </>
            )}

            <div className="w-32 space-y-1">
              <Label className="text-xs font-black text-slate-800">{tt("exp.total_incl_tax", "Total (Incl. Tax)")}{branchCurrency ? ` (${branchCurrency})` : ""}</Label>
              <Input readOnly value={grandAmount.toFixed(2)} onKeyDown={handleKeyDown} className="bg-primary/5 border-primary/20 text-right font-mono font-bold text-primary cursor-pointer focus:ring-2 focus:ring-primary" title={tt("ebef.press_enter_add_row", "Press Enter to Add Row")} />
            </div>

            {/* Submit */}
            <div className="ml-auto flex items-end pb-1">
              <Button type="button" onClick={addRow} className="bg-slate-800 hover:bg-slate-900 text-white shadow-md">
                <Plus className="h-4 w-4 mr-2" />
                {tt("exp.add_row", "Add Row")}
              </Button>
            </div>

          </div>
        </CardContent>
      </Card>

      {/* TABLE DATA */}
      <Card className="mt-3 overflow-hidden rounded-[18px] border-slate-200 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.3)]">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b">
              <tr>
                <Th className="px-3 py-3 font-semibold text-center w-10">No.</Th>
                <Th className="px-3 py-3 font-semibold">Details</Th>
                <Th className="px-3 py-3 font-semibold text-right">Qty</Th>
                <Th className="px-3 py-3 font-semibold text-right">Unit Price</Th>
                <Th className="px-3 py-3 font-semibold text-right">Amount</Th>
                <Th className="px-3 py-3 font-semibold text-center">Cur</Th>
                <Th className="px-3 py-3 font-semibold text-center">Op</Th>
                <Th className="px-3 py-3 font-semibold text-right">Rate</Th>
                <Th className="px-3 py-3 font-semibold text-right">Final</Th>
                <Th className="px-3 py-3 font-semibold text-right">Tax %</Th>
                <Th className="px-3 py-3 font-semibold text-right">Tax Amt</Th>
                <Th className="px-3 py-3 font-black text-slate-800 text-right bg-slate-100">Total</Th>
                <Th className="px-3 py-3 font-semibold text-center">Act</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-slate-400">
                    <Calculator className="h-8 w-8 mx-auto mb-3 opacity-20" />
                    {tt("exp.no_entries", "No entries added yet. Lock the header and add rows.")}
                  </td>
                </tr>
              ) : (
                rows.map((r, i) => (
                  <tr key={r.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-3 py-2 text-center font-bold text-slate-400">{r.rowSerial}</td>
                    <td className="px-3 py-2 text-slate-700 min-w-[160px] max-w-[260px] whitespace-normal break-words" title={r.details}>{r.details}</td>
                    <td className="px-3 py-2 text-right font-mono">{r.qty}</td>
                    <td className="px-3 py-2 text-right font-mono">{Number(r.unitPrice || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono text-slate-500">{Number(r.amount || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-center font-bold text-[11px]"><CurrencyName code={r.currency} /></td>
                    <td className="px-3 py-2 text-center font-mono">{r.operation}</td>
                    <td className="px-3 py-2 text-right font-mono">{Number(r.exchangeRate || 0) > 0 ? Number(r.exchangeRate || 0).toFixed(4) : "-"}</td>
                    <td className="px-3 py-2 text-right font-mono font-medium">{Number(r.finalAmount || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono">
                      {r.taxOn ? <span className="inline-flex items-center text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded text-[11px]"><BadgePercent className="w-3 h-3 mr-0.5"/> {r.taxPct}%</span> : "-"}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-amber-600">{r.taxOn ? r.taxAmt.toFixed(2) : "-"}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold bg-slate-50/50">{r.grandAmount.toFixed(2)}</td>
                    <td className="px-3 py-2 text-center">
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-red-400 hover:text-red-600 hover:bg-red-50" onClick={() => removeRow(r.id)}>
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot className="bg-slate-100 border-t-2 border-slate-200">
              <tr>
                <td colSpan={11} className="px-4 py-3 text-right font-black text-slate-600">
                  {tt("exp.grand_total", "GRAND TOTAL (Incl. Tax)")}
                </td>
                <td className="px-4 py-3 text-right font-mono font-black text-lg text-primary">
                  {branchCurrency ? `${branchCurrency} ` : ""}{totalFinal.toFixed(2)}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
        
        {rows.length > 0 && (
          <div className="p-4 bg-slate-50 border-t flex justify-end gap-2">
            <Button onClick={handleSaveToDatabase} disabled={saving} className="px-8 font-bold shadow-md shadow-primary/20 ml-2">
              {saving ? tt("exp.saving", "Saving Bill...") : tt("exp.save_bill", "Save Expenses Bill")}
              {!saving && <Save className="w-4 h-4 ml-2" />}
            </Button>
          </div>
        )}
      </Card>
      </StepPane>
      </StepForm>
      </div>
      
      {/* ALWAYS SHOW HISTORY LIST AT THE BOTTOM */}
      <DemoTablePanel className="mt-8">
        <DemoListBar testId="exp-recent-bar" title={<span className="inline-flex items-center gap-2"><FileText className="w-4 h-4" />{tt("exp.recent_bills", "Recent Expenses Bills")}</span>} count={recentBills.length}>
          <span className="text-slate-900">
            <JournalPrintButton
              title={tt("exp.recent_bills", "Recent Expenses Bills")}
              columns={[
                { key: "serial_no", label: pl("Serial"), align: "center" },
                { key: "bill_date", label: pl("Date"), align: "center", format: "date" },
                { key: "country", label: pl("Country") },
                { key: "branch", label: pl("Branch") },
                { key: "type", label: pl("Type") },
                { key: "user", label: pl("User") },
                { key: "currency", label: pl("Currency"), align: "center" },
                { key: "total", label: pl("Total Amount"), align: "right", format: "number" },
                { key: "transfer_status", label: pl("Transfer Status"), align: "center" },
              ]}
              rows={recentBills.map(billPrintRow)}
              fetchFullData={async () => {
                const qs = new URLSearchParams({ limit: "5000" });
                if (initialBillCategory) qs.set("category", initialBillCategory);
                const res = await apiGet<any>(`/api/erp/expenses?${qs.toString()}`);
                return ((res?.bills ?? []) as any[]).map(billPrintRow);
              }}
              orientation="landscape"
            />
          </span>
        </DemoListBar>
        <div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b">
                <tr>
                  <Th className="px-4 py-3 font-semibold">Serial</Th>
                  <Th className="px-4 py-3 font-semibold">Date</Th>
                  <Th className="px-4 py-3 font-semibold">Country</Th>
                  <Th className="px-4 py-3 font-semibold">Branch</Th>
                  <Th className="px-4 py-3 font-semibold">Type</Th>
                  <Th className="px-4 py-3 font-semibold">User</Th>
                  <Th className="px-4 py-3 font-semibold text-right">Total Amount</Th>
                  <Th className="px-4 py-3 font-semibold text-center w-32">Transfer Status</Th>
                  <Th className="px-4 py-3 font-semibold text-center w-10"></Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingBills ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">{tt("exp.loading_bills", "Loading bills...")}</td>
                  </tr>
                ) : recentBills.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-slate-500">
                      <FileText className="h-8 w-8 mx-auto mb-3 opacity-20" />
                      {tt("exp.no_recent_bills", "No recent bills found. Click \"New Bill\" to create one.")}
                    </td>
                  </tr>
                ) : (
                  recentBills.map((b: any) => {
                    const total = b.expenses_bill_lines?.reduce((sum: number, l: any) => sum + Number(l.grand_amount), 0) || 0;
                    const countryName = b.city_branches?.countries?.name || "-";
                    const currencyCode = b.base_currency || b.city_branches?.countries?.currency_code || "";
                    const branchName = b.city_branches?.name || b.branch_id;
                    const userName = b.profiles?.full_name || "—";

                    return (
                      <ExpensesBillRow 
                        key={b.id}
                        b={b}
                        total={total}
                        countryName={countryName}
                        currencyCode={currencyCode}
                        branchName={branchName}
                        userName={userName}
                        onView={() => setViewBill(b)}
                        onTransfer={() => setTransferBill(b)}
                        onEdit={() => handleEditBill(b)}
                        canReopen={canReopenTransferred}
                      />
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </DemoTablePanel>
      
      {/* New Tax Modal */}
      {newTaxOpen && (
      <SimpleModal onClose={() => setNewTaxOpen(false)} title={tt("exp.add_tax_modal", "Add New Tax Code")}>
        <div className="space-y-4 pt-4">
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-500 font-bold">{tt("common.country", "Country")}</Label>
            <select
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background"
              value={newTaxForm.countryName}
              onChange={e => setNewTaxForm({...newTaxForm, countryName: e.target.value})}
            >
              <option value="">{tt("exp.select_placeholder", "Select...")}...</option>
              {countries.map((c: any) => (
                <option key={c.id ?? c.name} value={c.name}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-500 font-bold">{tt("exp.tax_name", "Tax Name")}</Label>
            <Input placeholder={tt("ebef.tax_name_ph", "e.g. VAT, GST")} value={newTaxForm.taxName} onChange={e => setNewTaxForm({...newTaxForm, taxName: e.target.value})} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-500 font-bold">{tt("exp.tax_pct_label", "Percentage (%)")}</Label>
            <Input type="number" step="0.01" placeholder="e.g. 5.0" value={newTaxForm.taxPct} onChange={e => setNewTaxForm({...newTaxForm, taxPct: e.target.value})} />
          </div>
          <div className="pt-4 flex justify-end gap-2 border-t mt-6">
            <Button variant="outline" onClick={() => setNewTaxOpen(false)}>{tt("common.cancel", "Cancel")}</Button>
            <Button onClick={saveNewTax} className="font-bold">{tt("exp.save_tax_code", "Save Tax Code")}</Button>
          </div>
        </div>
      </SimpleModal>
      )}

      {/* View/Print Bill Modal */}
      {viewBill && (
        <SimpleModal onClose={() => setViewBill(null)} title={tt("exp.view_bill_modal", "View Expenses Bill")} className="max-w-[1200px] w-[95vw] print:w-full print:max-w-none print:m-0 print:p-0">
          <div className="bg-slate-600 p-6 md:p-12 rounded-md overflow-y-auto max-h-[80vh] flex justify-center print:hidden shadow-inner overflow-x-auto">
            <div 
              className="bg-white shadow-2xl w-[210mm] min-h-[297mm] flex-shrink-0 origin-top"
              style={{ transform: 'scale(1.25)', marginBottom: '75mm' }}
            >
              <div className="w-full h-full">
                {printStyle === 1 ? (
                  <ExpensesInvoicePrint bill={viewBill} />
                ) : (
                  <ExpensesInvoicePrintStyle2 bill={viewBill} />
                )}
              </div>
            </div>
          </div>
          
          <div id="pdf-print-container-modal" className="hidden print:block">
            {printStyle === 1 ? (
              <ExpensesInvoicePrint bill={viewBill} />
            ) : (
              <ExpensesInvoicePrintStyle2 bill={viewBill} />
            )}
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t mt-4 print:hidden">
            <Button variant="outline" onClick={() => setViewBill(null)}>{tt("common.close", "Close")}</Button>
            <Button onClick={() => handleGeneratePdfModal(1)} className="bg-blue-600 hover:bg-blue-700 text-white shadow-sm">
              <Printer className="w-4 h-4 mr-2" /> {tt("exp.pdf_style1_btn", "PDF (Style 1)")}
            </Button>
            <Button onClick={() => handleGeneratePdfModal(2)} className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm">
              <Printer className="w-4 h-4 mr-2" /> {tt("exp.pdf_style2_btn", "PDF (Style 2)")}
            </Button>
          </div>
        </SimpleModal>
      )}

      {/* Transfer Bill Modal */}
      {transferBill && (
        <SimpleModal onClose={() => setTransferBill(null)} title={tt("exp.transfer_to_roz", "Transfer to Roznamcha")} className="max-w-[1400px] w-[98vw] h-[95vh] print:w-full print:max-w-none print:m-0 print:p-0">
          <div className="flex flex-col lg:flex-row gap-6 h-full">
            
            {/* Left Side: A4 Preview */}
            <div className="w-full lg:w-[65%] bg-slate-600 p-6 md:p-8 rounded-xl overflow-y-auto max-h-[85vh] flex justify-center shadow-inner">
              <div 
                className="bg-white shadow-2xl w-[210mm] min-h-[297mm] flex-shrink-0 origin-top"
                style={{ transform: 'scale(1.1)', marginBottom: '35mm' }}
              >
                <div className="w-full h-full">
                  <ExpensesInvoicePrintStyle2 
                    bill={{
                      ...transferBill, 
                      debit_ledger_name: ledgers.find(l => l.ledgerId === debitLedgerId)?.ledgerName,
                      credit_ledger_name: ledgers.find(l => l.ledgerId === creditLedgerId)?.ledgerName,
                      debit_ledger_id: debitLedgerId,
                      credit_ledger_id: creditLedgerId
                    }} 
                  />
                </div>
              </div>
            </div>

            {/* Right Side: Transfer Form */}
            <div className="w-full lg:w-[35%] flex flex-col pt-2 max-h-[85vh] overflow-y-auto pr-2 pb-4">
              <div className="bg-slate-50 p-5 rounded-xl border border-slate-200 mb-5 shadow-sm">
                <h3 className="font-black text-lg text-slate-800 flex justify-between items-center">
                  <span>{transferBill.serial_no}</span>
                  <span className="text-primary font-mono">
                    <CurrencyName code={transferBill.base_currency || transferBill.city_branches?.countries?.currency_code} />{" "}
                    {(transferBill.expenses_bill_lines?.reduce((sum: number, l: any) => sum + Number(l.grand_amount), 0) || 0).toFixed(2)}
                  </span>
                </h3>
                <p className="text-sm text-slate-500 mt-1">{transferBill.bill_title} - {transferBill.city_branches?.name}</p>
              </div>

              <div className="space-y-6 flex-1">
                <div className="space-y-2 p-4 border border-blue-100 bg-blue-50/50 rounded-lg relative shadow-sm">
                  <div className="absolute -top-3 left-4 bg-blue-100 text-blue-700 font-black text-xs px-2 py-0.5 rounded shadow-sm border border-blue-200 whitespace-nowrap">DR</div>
                  <Label className="text-sm font-bold text-slate-700 flex items-center justify-between">
                    <span>{tt("exp.debit_acct_expense", "Debit Account (Expense)")}</span>
                  </Label>
                  <SearchableSelect
                    value={debitLedgerId}
                    onChange={setDebitLedgerId}
                    options={filteredLedgers}
                    placeholder={tt("exp.search_debit_ph", "Search & Select Debit Ledger...")}
                    className="w-full"
                  />
                  <p className="text-[11px] text-blue-600/80 font-medium">{tt("exp.debit_dr_hint", "This account will be debited (DR) for the expense.")}</p>
                </div>

                <div className="space-y-2 p-4 border border-emerald-100 bg-emerald-50/50 rounded-lg relative shadow-sm">
                  <div className="absolute -top-3 left-4 bg-emerald-100 text-emerald-700 font-black text-xs px-2 py-0.5 rounded shadow-sm border border-emerald-200 whitespace-nowrap">CR</div>
                  <Label className="text-sm font-bold text-slate-700 flex items-center justify-between">
                    <span>{tt("exp.credit_acct_payment", "Credit Account (Payment Source)")}</span>
                  </Label>
                  <SearchableSelect
                    value={creditLedgerId}
                    onChange={setCreditLedgerId}
                    options={filteredLedgers}
                    placeholder={tt("exp.search_credit_ph", "Search & Select Credit Ledger...")}
                    className="w-full"
                  />
                  <p className="text-[11px] text-emerald-600/80 font-medium">{tt("exp.credit_cr_hint", "This account will be credited (CR) (e.g. Cash, Bank).")}</p>
                </div>

                <div className="mt-4 p-4 border border-slate-200 bg-white rounded-lg shadow-sm text-[11px] leading-relaxed relative overflow-hidden">
                  <div className="absolute top-0 left-0 w-1 h-full bg-indigo-500"></div>
                  
                  <p className="text-slate-700 font-medium mb-3 pb-2 border-b border-slate-100">
                    {tt("exp.roz_note", "This case entry will go to the business Roznamcha.")}<br />
                  </p>

                  <div className="grid grid-cols-2 gap-x-4 gap-y-3 mb-3">
                    <div>
                      <span className="text-slate-500">{tt("exp.journal_serial", "Journal Serial:")}</span><br/>
                      <span className="font-mono font-bold text-slate-800 bg-slate-100 px-1 rounded mt-0.5 inline-block">AUTO</span>
                    </div>
                    <div>
                      <span className="text-slate-500">{tt("exp.transfer_serial", "Transfer Serial:")}</span><br/>
                      <span className="font-mono font-bold text-slate-800 bg-slate-100 px-1 rounded mt-0.5 inline-block">—</span>
                    </div>
                    <div>
                      <span className="text-slate-500">{tt("exp.country_serial", "Country Serial:")}</span><br/>
                      <span className="font-mono font-bold text-slate-800 bg-slate-100 px-1 rounded mt-0.5 inline-block">CT-{(transferBill.city_branches?.country_id || "CT0001").substring(0,6).toUpperCase()}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">{tt("exp.branch_serial_label", "Branch Serial:")}</span><br/>
                      <span className="font-mono font-bold text-slate-800 bg-slate-100 px-1 rounded mt-0.5 inline-block">BR-{(transferBill.branch_id || "BR0001").substring(0,6).toUpperCase()}</span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 mt-2 bg-slate-50 p-2 rounded">
                    <p className="flex justify-between items-center">
                      <span className="font-semibold text-slate-700">{tt("exp.transferred_on", "Transferred On:")}</span>
                      <span suppressHydrationWarning>{new Date().toLocaleDateString()} {new Date().toLocaleTimeString()}</span>
                    </p>
                    <p className="flex justify-between items-center mt-1.5">
                      <span className="font-semibold text-slate-700">{tt("exp.action_by_user", "Action By User:")}</span>
                      <span className="font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-100">{sessionInfo?.user?.fullName || "—"}</span>
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-6 mt-auto">
                <Button variant="outline" onClick={() => setTransferBill(null)} disabled={transferring} className="px-6 shadow-sm">{tt("common.cancel", "Cancel")}</Button>
                <Button onClick={handleTransfer} disabled={transferring || !debitLedgerId || !creditLedgerId} className="bg-primary hover:bg-primary/90 text-white font-bold px-8 shadow-md">
                  {transferring ? tt("exp.transferring", "Transferring...") : tt("exp.confirm_transfer", "Confirm Transfer")}
                </Button>
              </div>
            </div>
            
          </div>
        </SimpleModal>
      )}

      </div>
    </div>
  );
}
