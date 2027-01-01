"use client";

/** Print window of one account: the owner's Customer Account Profile and four more looks, and one on / off switch for every part. The linked companies, banks and warehouses are read from the account itself. */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Group, paperBtn, paperPick, PaperWindow, SwitchRow, useKept } from "@/components/design/paper-window";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { ACCOUNT_LOOKS, accountPaperParts, lookName, renderAccountFile, renderAccountPaper, usageWord, type AccountEntry, type AccountLook, type AccountPaperData } from "@/lib/reports/account-paper";
import { qrAndBarcode } from "@/lib/reports/paper-codes";
import { fillDocumentQr } from "@/lib/reports/document-link";
import { accountCardExtras } from "@/lib/reports/master-profiles/account-card-record";
import { buildAccountProfileCardConfig } from "@/lib/reports/master-profiles/build-account-profile-card";
import { buildMasterProfileReportHtml } from "@/lib/reports/open-master-profile-report-window";
import { translateValue } from "@/lib/i18n/table-values";
import { resolveDocumentBranding, type DocumentBranding } from "@/lib/reports/resolve-document-branding";
import { printStore } from "@/lib/store/print-store";
import { FileSpreadsheet } from "lucide-react";
import { accountFacts, mayOpenAccountLedger } from "@/lib/accounts/account-facts";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { contactOf, type AccountsTableRow } from "./accounts-table";

type Kept = { look: AccountLook; off: Record<string, boolean>; z: number; landscape: boolean };
const NO_BRAND: DocumentBranding = { entityName: null, legalName: null, logoUrl: null, stampUrl: null, address: null, phone: null, email: null, website: null, registrationNumber: null, taxNumber: null, countryName: null, branchName: null, baseCurrency: null, bank: null, raw: null };
const FRESH: Kept = { look: "profile", off: {}, z: 1, landscape: false };
const real = (v: unknown) => { const x = String(v ?? "").trim(); return /^[-—]*$/.test(x) ? "" : x; };

export function AccountPaper({ row, onClose }: { row: AccountsTableRow & { countryId?: string | null; customerName?: string | null }; onClose: () => void }) {
  const s = useErpScreen("apr"), [lang, setLang] = useState<string>(s.lang), [kept, setCfg] = useKept<Kept>("erp_account_paper", FRESH);
  // the journal shows the ledger entries: Super Admin and Country Admin only, like the Ledger itself (owner, 1 Jan 2027)
  const scope = useErpScope(), admin = !scope.loading && mayOpenAccountLedger(scope), cfg = useMemo<Kept>(() => (kept.look === "journal" && !admin ? { ...kept, look: "profile" } : kept), [kept, admin]);
  const [ledger, setLedger] = useState<Record<string, any> | null>(null), [entries, setEntries] = useState<AccountEntry[] | null>(null);
  const [notes, setNotes] = useKept<{ text: string }>(`erp_account_paper:${row.accountId}`, { text: "" });
  const [account, setAccount] = useState<Record<string, any>>({}), [brand, setBrand] = useState<{ name: string; logo: string; lines: string[] }>({ name: "", logo: "/images/damaan-logo.png", lines: [] }), [branding, setBranding] = useState<DocumentBranding | null>(null), [me, setMe] = useState(""), [codes, setCodes] = useState("");
  useEffect(() => {
    let live = true;
    fetch(`/api/erp/accounting/accounts/${encodeURIComponent(row.accountId)}?usage=1&language=${lang}`, { credentials: "same-origin", cache: "no-store" }).then((r) => r.json()).then((j) => { if (live) { setAccount(j?.data?.account ?? {}); setLedger(j?.data?.ledger ?? null); } }).catch(() => { /* the row's own figures stay */ });
    return () => { live = false; };
  }, [row.accountId, lang]);
  useEffect(() => {
    let live = true;
    resolveDocumentBranding({ countryId: account.country_id ?? row.countryId ?? null, countryBranchId: account.country_branch_id ?? null, cityBranchId: account.city_branch_id ?? null }, lang as never)
      .then((b) => { if (live) setBranding(b); if (live) setBrand({ name: b.legalName || b.entityName || "", logo: b.logoUrl || "/images/damaan-logo.png", lines: [b.address, [b.phone, b.email].filter(Boolean).join(" · ")].filter((x): x is string => Boolean(x)) }); }).catch(() => { /* logo only */ });
    return () => { live = false; };
  }, [account.country_id, account.country_branch_id, account.city_branch_id, row.countryId, lang]);
  useEffect(() => { let live = true; qrAndBarcode(row.accountCode).then((x) => { if (live) setCodes(x); }).catch(() => { /* printed without codes */ }); return () => { live = false; }; }, [row.accountCode]);

  useEffect(() => { let live = true; fetch("/api/erp/auth/session", { credentials: "same-origin" }).then((r) => r.json()).then((j) => { if (live) setMe(j?.data?.user?.fullName ?? ""); }).catch(() => { /* printed without the name */ }); return () => { live = false; }; }, []);

  const data = useMemo<AccountPaperData>(() => {
    const cu = account.customer ?? {}, one = (v: string | null | undefined) => (real(v) ? [real(v)] : []);
    return {
      company: { ...brand, name: brand.name || real(row.branchName) }, codes,
      account: { code: row.accountCode, manualNo: real(row.manualReferenceNumber), name: row.accountName, type: real(row.subType), category: real(row.accountCategory), currency: real(row.currency), status: real(row.status).replace(/^./, (x) => x.toUpperCase()), created: row.createdAt ?? "", createdBy: real(row.creatorName), country: real(row.countryName), branch: real(row.branchName), branchCode: real(row.branchCode), mainBranch: real(row.mainBranchName) },
      customer: { name: real(cu.customer_name) || real(row.customerName) || row.accountName, father: real(cu.father_name), mobile: real(cu.mobile) || contactOf(row, row.mobile, ["mobile", "phone"]), whatsapp: real(cu.whatsapp) || contactOf(row, row.whatsapp, ["whatsapp"]), email: real(cu.email) || contactOf(row, row.email, ["email"]), address: real(cu.address) || real(account.full_address) || real(row.fullAddress) },
      companies: account.companies ? account.companies.map((x: any) => ({ name: real(x.name), code: real(x.code), country: real(x.country) })) : one(row.companyName).map((name) => ({ name, code: "", country: "" })),
      banks: account.banks ? account.banks.map((x: any) => ({ name: real(x.name), number: real(x.accountNumber), iban: real(x.ibanNumber), swift: real(x.swiftBic), branch: real(x.branchName), currency: real(x.currency) })) : one(row.bankName).map((name) => ({ name, number: "", iban: "", swift: "", branch: "", currency: "" })),
      warehouses: (account.warehouses ?? []).map((x: any) => ({ name: real(x.name), code: real(x.code), address: real(x.address) })),
    };
  }, [account, brand, codes, row]);
  const facts = useMemo(() => accountFacts(account, ledger), [account, ledger]), ledgerId = facts?.ledger?.id ?? "", journal = cfg.look === "journal";
  useEffect(() => {
    if (!journal || !facts) return;
    if (!ledgerId) { setEntries([]); return; }
    let live = true; setEntries(null);
    fetch(`/api/erp/accounting/ledgers/${ledgerId}/statement?fromDate=2000-01-01&toDate=${new Date().toISOString().slice(0, 10)}`, { credentials: "same-origin", cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (live) setEntries((j?.data?.statement ?? []).map((x: any): AccountEntry => ({ date: real(x.entry_date), no: real(x.reference_no), details: real(x.description), debit: Number(x.debit) || 0, credit: Number(x.credit) || 0, balance: Number(x.running_balance) || 0 }))); }).catch(() => { if (live) setEntries([]); });
    return () => { live = false; };
  }, [journal, ledgerId, facts]);
  const isOff = useCallback((k: string) => cfg.off[k] ?? Boolean(accountPaperParts("en", cfg.look).find((x) => x.key === k)?.off), [cfg]);
  const draw = useCallback((l: string, landscape: boolean) => {
    if (cfg.look === "master" || cfg.look === "journal") return facts ? renderAccountFile(facts, data.company, l, { look: cfg.look, landscape, z: cfg.z, notes: notes.text, codes, entries, shows: (k) => !isOff(k) }) : "";
    if (cfg.look !== "profile") return renderAccountPaper(data, l, { look: cfg.look, landscape, z: cfg.z, notes: notes.text, shows: (k) => !isOff(k) });
    const a = data.account, extra = accountCardExtras(account), typed = notes.text.split(/\n+/).filter((x) => x.trim());
    const config = buildAccountProfileCardConfig({
      accountId: row.accountId, accountCode: a.code, accountName: a.name, accountType: translateValue(l, a.type), accountCategory: translateValue(l, a.category), status: a.status, currency: a.currency, createdAt: a.created, countryName: translateValue(l, a.country), mainBranchName: a.mainBranch, mainBranchCode: account.main_branch_code, branchName: a.branch,
      branchCode: a.branchCode, cityBranchName: a.branch, companyName: data.companies[0]?.name, companyCode: data.companies[0]?.code, createdByName: account.created_by_name || a.createdBy, customerNumber: account.customer?.person_code, customerName: data.customer.name, customerFatherName: data.customer.father, customerPhotoUrl: account.customer?.photo_url, customerMobile: data.customer.mobile, customerEmail: data.customer.email, customerAddress: data.customer.address,
      banks: data.banks.map((x) => ({ name: x.name, accountNumber: x.number, ibanNumber: x.iban, branchName: x.branch, currency: x.currency })), activities: [], ...extra, manualNo: a.manualNo, contactRows: extra.contactRows?.length ? extra.contactRows : undefined, remarks: typed.length ? typed : extra.remarks, usage: extra.usage ?? [], printedBy: me, hidden: accountPaperParts(l, "profile").map((x) => x.key).filter(isOff), zoom: cfg.z,
    }, branding ?? NO_BRAND, l as never);
    const html = buildMasterProfileReportHtml({ ...config, profileCard: { ...config.profileCard!, brandEntityName: config.profileCard!.brandEntityName || data.company.name } });
    return landscape ? html.replace("size: A4 portrait", "size: A4 landscape").replace("width: 210mm; min-height: 297mm", "width: 297mm; min-height: 210mm") : html;
  }, [data, cfg, notes, account, branding, me, isOff, row.accountId, facts, entries, codes]);
  const html = useMemo(() => draw(lang, cfg.landscape), [draw, lang, cfg.landscape]);
  const shown = useMemo(() => fillDocumentQr(html, row.accountCode), [html, row.accountCode]);
  const send = (start?: "pdf" | "whatsapp") => printStore.openPrint(html, `account-${row.accountCode.replace(/[^\w.-]+/g, "_")}`, { lang, start, formKey: "account|profile", rebuild: ({ lang: l, orientation }) => draw(l, orientation === "landscape") });
  /** The same document as an Excel sheet (CSV that Excel opens in every language). */
  const excel = () => {
    const q = (x: unknown) => `"${String(x ?? "").replace(/^([=+@])/, "'$1").replace(/"/g, '""')}"`, a = data.account, c = data.customer, f = facts;
    const rows: unknown[][] = journal ? [[s.t("date", "Date"), s.t("voucher", "Voucher no."), s.t("details", "Details"), s.t("dr", "Debit (DR)"), s.t("cr", "Credit (CR)"), s.t("running", "Balance")], ...(entries ?? []).map((e) => [e.date, e.no, e.details, e.debit, e.credit, e.balance])]
      : [[s.t("account_no", "Account No."), a.code], [s.t("manual_no", "Manual Account No."), a.manualNo], [s.t("title", "Account Profile"), a.name], [s.t("type", "Account Type"), a.type], [s.t("category", "Category"), a.category], [s.t("country", "Country"), a.country], [s.t("main_branch", "Main Branch"), f?.mainBranch || a.mainBranch], [s.t("branch", "Branch"), a.branch], [s.t("branch_code", "Branch Code"), a.branchCode], [s.t("currency", "Currency"), a.currency], [s.t("status", "Status"), a.status], [s.t("created", "Created date"), a.created],
        [s.t("full_name", "Full Name"), c.name], [s.t("father", "Father's Name"), c.father], [s.t("mobile", "Mobile"), c.mobile], [s.t("whatsapp", "WhatsApp"), c.whatsapp], [s.t("email", "Email"), c.email], [s.t("address", "Address"), c.address],
        ...data.companies.map((x) => [s.t("companies", "Company information"), x.name, x.code, x.country]), ...data.banks.map((x) => [s.t("banks", "Bank accounts"), x.name, x.number, x.iban, x.swift, x.currency]), ...data.warehouses.map((x) => [s.t("warehouses", "Warehouses"), x.name, x.code, x.address]),
        ...(f ? [[s.t("opening", "Opening balance"), f.opening], [s.t("debit", "Total debit"), f.debit], [s.t("credit", "Total credit"), f.credit], [s.t("balance", "Current balance"), f.current], ...f.usage.map((x) => [usageWord(s.lang, x.key), x.records, x.last])] : [])];
    const url = URL.createObjectURL(new Blob(["\uFEFF" + rows.map((x) => x.map(q).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" })), el = document.createElement("a");
    el.href = url; el.download = `account-${row.accountCode.replace(/[^\w.-]+/g, "_")}${journal ? "-journal" : ""}.csv`; el.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <PaperWindow tools={<button type="button" onClick={excel} className={paperBtn} data-testid="apr-excel"><FileSpreadsheet className="h-3.5 w-3.5" aria-hidden />{s.t("excel", "Excel")}</button>} title={s.t("title", "Account Profile")} sub={row.accountCode} html={shown} landscape={cfg.landscape} onLandscape={(v) => setCfg({ ...cfg, landscape: v })} zoom={cfg.z} onZoom={(z) => setCfg({ ...cfg, z })} lang={lang} onLang={setLang} onReset={() => setCfg(FRESH)} onSend={send} onClose={onClose} testId="apr">
      <label className="block bg-[#eef2fb] px-3.5 py-3 text-xs font-bold text-[#1b2660]">{s.t("document", "Document")}<select className={paperPick} value={cfg.look} onChange={(e) => setCfg({ ...cfg, look: e.target.value as AccountLook })} data-testid="apr-look">{ACCOUNT_LOOKS.filter((x) => x !== "journal" || admin).map((x) => <option key={x} value={x}>{lookName(s.lang, x)}</option>)}</select></label>
      <Group title={s.t("on_paper", "What to print")}>{accountPaperParts(s.lang, cfg.look).map((x) => <React.Fragment key={x.key}><SwitchRow label={x.label} on={!isOff(x.key)} onChange={() => setCfg({ ...cfg, off: { ...cfg.off, [x.key]: !isOff(x.key) } })} testId={`apr-sw-${x.key}`} />
        {x.key === "remarks" && !isOff("remarks") ? <textarea aria-label={x.label} rows={3} value={notes.text} placeholder={s.t("write_here", "Write here")} onChange={(e) => setNotes({ text: e.target.value })} className="mx-3.5 mb-2 block w-[calc(100%-28px)] resize-y rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900" /> : null}</React.Fragment>)}</Group>
    </PaperWindow>
  );
}
