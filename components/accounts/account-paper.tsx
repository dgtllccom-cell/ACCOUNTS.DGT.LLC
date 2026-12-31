"use client";

/** Print window of one account: four looks and one on / off switch for every part. The linked companies, banks and warehouses are read from the account itself. */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Group, paperPick, PaperWindow, SwitchRow, useKept } from "@/components/design/paper-window";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { ACCOUNT_LOOKS, accountPaperParts, lookName, renderAccountPaper, type AccountLook, type AccountPaperData } from "@/lib/reports/account-paper";
import { qrAndBarcode } from "@/lib/reports/paper-codes";
import { resolveDocumentBranding } from "@/lib/reports/resolve-document-branding";
import { printStore } from "@/lib/store/print-store";
import { contactOf, type AccountsTableRow } from "./accounts-table";

type Kept = { look: AccountLook; off: Record<string, boolean>; z: number; landscape: boolean };
const FRESH: Kept = { look: "blue", off: {}, z: 1, landscape: false };
const real = (v: unknown) => { const x = String(v ?? "").trim(); return /^[-—]*$/.test(x) ? "" : x; };

export function AccountPaper({ row, onClose }: { row: AccountsTableRow & { countryId?: string | null; customerName?: string | null }; onClose: () => void }) {
  const s = useErpScreen("apr"), [lang, setLang] = useState<string>(s.lang), [cfg, setCfg] = useKept<Kept>("erp_account_paper", FRESH);
  const [notes, setNotes] = useKept<{ text: string }>(`erp_account_paper:${row.accountId}`, { text: "" });
  const [account, setAccount] = useState<Record<string, any>>({}), [brand, setBrand] = useState<{ name: string; logo: string; lines: string[] }>({ name: "", logo: "/images/damaan-logo.png", lines: [] }), [codes, setCodes] = useState("");
  useEffect(() => {
    let live = true;
    fetch(`/api/erp/accounting/accounts/${encodeURIComponent(row.accountId)}?language=${lang}`, { credentials: "same-origin", cache: "no-store" }).then((r) => r.json()).then((j) => { if (live) setAccount(j?.data?.account ?? {}); }).catch(() => { /* the row's own figures stay */ });
    return () => { live = false; };
  }, [row.accountId, lang]);
  useEffect(() => {
    let live = true;
    resolveDocumentBranding({ countryId: account.country_id ?? row.countryId ?? null, countryBranchId: account.country_branch_id ?? null, cityBranchId: account.city_branch_id ?? null }, lang as never)
      .then((b) => { if (live) setBrand({ name: b.legalName || b.entityName || "", logo: b.logoUrl || "/images/damaan-logo.png", lines: [b.address, [b.phone, b.email].filter(Boolean).join(" · ")].filter((x): x is string => Boolean(x)) }); }).catch(() => { /* logo only */ });
    return () => { live = false; };
  }, [account.country_id, account.country_branch_id, account.city_branch_id, row.countryId, lang]);
  useEffect(() => { let live = true; qrAndBarcode(row.accountCode).then((x) => { if (live) setCodes(x); }).catch(() => { /* printed without codes */ }); return () => { live = false; }; }, [row.accountCode]);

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
  const draw = useCallback((l: string, landscape: boolean) => renderAccountPaper(data, l, { look: cfg.look, landscape, z: cfg.z, notes: notes.text, shows: (k) => !cfg.off[k] }), [data, cfg, notes]);
  const html = useMemo(() => draw(lang, cfg.landscape), [draw, lang, cfg.landscape]);
  const send = (start?: "pdf" | "whatsapp") => printStore.openPrint(html, `account-${row.accountCode.replace(/[^\w.-]+/g, "_")}`, { lang, start, formKey: "account|profile", rebuild: ({ lang: l, orientation }) => draw(l, orientation === "landscape") });
  return (
    <PaperWindow title={s.t("title", "Account Profile")} sub={row.accountCode} html={html} landscape={cfg.landscape} onLandscape={(v) => setCfg({ ...cfg, landscape: v })} zoom={cfg.z} onZoom={(z) => setCfg({ ...cfg, z })} lang={lang} onLang={setLang} onReset={() => setCfg(FRESH)} onSend={send} onClose={onClose} testId="apr">
      <label className="block bg-[#eef2fb] px-3.5 py-3 text-xs font-bold text-[#1b2660]">{s.t("design", "Design")}<select className={paperPick} value={cfg.look} onChange={(e) => setCfg({ ...cfg, look: e.target.value as AccountLook })} data-testid="apr-look">{ACCOUNT_LOOKS.map((x) => <option key={x} value={x}>{lookName(s.lang, x)}</option>)}</select></label>
      <Group title={s.t("on_paper", "What to print")}>{accountPaperParts(s.lang, cfg.look).map((x) => <React.Fragment key={x.key}><SwitchRow label={x.label} on={!cfg.off[x.key]} onChange={() => setCfg({ ...cfg, off: { ...cfg.off, [x.key]: !cfg.off[x.key] } })} testId={`apr-sw-${x.key}`} />
        {x.key === "remarks" && !cfg.off.remarks ? <textarea aria-label={x.label} rows={3} value={notes.text} placeholder={s.t("write_here", "Write here")} onChange={(e) => setNotes({ text: e.target.value })} className="mx-3.5 mb-2 block w-[calc(100%-28px)] resize-y rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900" /> : null}</React.Fragment>)}</Group>
    </PaperWindow>
  );
}
