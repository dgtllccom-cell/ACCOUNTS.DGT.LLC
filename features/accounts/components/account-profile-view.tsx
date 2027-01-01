"use client";

/**
 * Account View in the owner's design (1 Jan 2027), the same page design as the Customer View: everything saved with the account's form,
 * from GET /api/erp/accounting/accounts/[id]?usage=1. What the ERP does not hold is shown as a dash; nothing here is made up or written.
 *  - Print opens the one print window of the account (profile, master profile, journal, PDF, Excel, WhatsApp).
 *  - The Ledger opens for Super Admin and Country Admin only.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, BookOpen, Building2, FileText, Landmark, Loader2, MapPin, MoreVertical, PencilLine, Phone, Plus, Printer, Receipt, User, Warehouse, X, type LucideIcon } from "lucide-react";
import { AccountPaper } from "@/components/accounts/account-paper";
import type { AccountsTableRow } from "@/components/accounts/accounts-table";
import { useErpPageNav } from "@/components/layout/erp-page-actions";
import { CUSTOMER_VIEW_CSS, LinkTable, type LinkCol } from "@/features/customers/components/customer-view";
import { TaskHandoverModal } from "@/features/transfer-center/components/task-handover-modal";
import { KycLinkButton } from "./kyc-link-button";
import { accountFacts, mayOpenAccountLedger, type AccountFacts } from "@/lib/accounts/account-facts";
import { customerWord } from "@/lib/customers/customer-words";
import { dateText } from "@/lib/bill-check/sections";
import { useAccountLedger, withLedger } from "@/lib/accounts/use-account-ledger";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { usageWord } from "@/lib/reports/account-paper";
import { openMasterProfile } from "@/lib/reports/master-profiles/open";
import { profileCertificateShareMessage } from "@/lib/whatsapp/share-messages";

const money = (v: number | null) => v === null ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
type Part = "all" | "companies" | "banks" | "warehouses" | "documents" | "usage";

/** The account as the rows of the accounts table carry it, for the print window. */
const rowOf = (f: AccountFacts): AccountsTableRow & { countryId?: string | null; customerName?: string | null } => ({
  accountId: f.id, accountCode: f.code, accountName: f.name, manualReferenceNumber: f.manualNo, accountCategory: f.category, subType: f.type, currency: f.currency, status: f.status, createdAt: f.created, branchName: f.cityBranch || f.mainBranch, mainBranchName: f.mainBranch,
  cityBranchName: f.cityBranch, branchCode: f.cityBranchCode, countryName: f.country, creatorName: f.createdBy, mobile: f.mobile, whatsapp: f.whatsapp, email: f.email, contacts: f.contacts, fullAddress: f.address, currentBalance: f.current, countryId: f.countryId, customerName: f.customer?.name ?? null,
});

function Card({ color, icon: Icon, title, rows }: { color: string; icon: LucideIcon; title: string; rows: [string, ReactNode][] }) {
  return <section className="k" style={{ "--c": color } as CSSProperties}><h3><Icon className="h-4 w-4" aria-hidden />{title}</h3><dl>{rows.map(([k, x], i) => <div key={i} className="kv"><dt>{k}</dt><dd>{typeof x === "string" ? <bdi>{x || "—"}</bdi> : x}</dd></div>)}</dl></section>;
}

export function AccountProfileView({ lang: langProp, accountId }: { lang: SupportedLanguage; accountId: string }) {
  const s = useErpScreen("aview", langProp), lang = s.lang as SupportedLanguage, router = useRouter(), nav = useErpPageNav(), scope = useErpScope();
  const admin = !scope.loading && mayOpenAccountLedger(scope);
  const P = (k: string, en: string) => s.tGlobal(`apr.${k}`, en), w = (x: string) => customerWord(lang, x), day = (x: string) => (x ? dateText(x.slice(0, 10), lang) : ""), ltr = (x: string) => <bdi dir="ltr">{x || "—"}</bdi>;
  const [saved, setF] = useState<AccountFacts | null | undefined>(undefined), [part, setPart] = useState<Part>("all"), [open, setOpen] = useState(false), [paper, setPaper] = useState(false), [handover, setHandover] = useState(false);
  const lists = useRef<HTMLDivElement>(null), go = (href: string) => router.push(href as never);
  useEffect(() => {
    let live = true; setF(undefined);
    if (!accountId) { setF(null); return; }
    fetch(`/api/erp/accounting/accounts/${encodeURIComponent(accountId)}?usage=1&language=${lang}`, { credentials: "same-origin", cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (live) setF(j?.ok === false ? null : accountFacts(j?.data?.account, j?.data?.ledger)); }).catch(() => { if (live) setF(null); });
    return () => { live = false; };
  }, [accountId, lang]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [open]);
  const moves = useAccountLedger(saved, lang), f = useMemo(() => (saved ? withLedger(saved, moves) : saved), [saved, moves]);
  const row = useMemo(() => (f ? rowOf(f) : null), [f]);

  if (f === undefined) return <p role="status" dir={s.dir} className="flex items-center justify-center gap-2 p-16 text-sm text-slate-600"><Loader2 className="h-5 w-5 animate-spin" aria-hidden />{s.t("loading", "Opening the account…")}</p>;
  if (!f || !row) return <div dir={s.dir} className="space-y-3 p-10 text-center text-sm" data-testid="account-view-missing"><p role="alert">{s.t("missing", "This account could not be opened. It may be outside your country or branch.")}</p><button type="button" onClick={nav.back} className="rounded-lg border border-slate-400 bg-white px-4 py-2 font-semibold text-slate-900">{s.t("back", "Back")}</button></div>;

  const edit = `/dashboard/accounts/setup?accountId=${f.id}`, scan = (x?: string) => x || "—", mainFirst = <T extends { main: boolean }>(l: T[]) => [...l].sort((a, b) => Number(b.main) - Number(a.main));
  const two = (a: string, main: boolean) => <><b><bdi>{a || "—"}</bdi></b>{main ? <small>{s.t("main", "Main")}</small> : null}</>, opener = (run: () => void) => <button type="button" className="lb" onClick={run}>{s.t("open", "Open")}</button>;
  const owner = f.customer?.name || f.name, branch = f.cityBranch || f.mainBranch;
  const openCustomer = () => f.customer && void openMasterProfile({ entity: "customer", lang, record: { id: f.customer.id, customer_name: f.customer.name, company_name: f.customer.company, customer_number: f.customer.code, mobile: f.customer.mobile, email: f.customer.email, address: f.customer.address, is_active: true }, scope: { countryId: f.countryId, countryName: f.country, branchName: branch } });
  const openCompany = (c: AccountFacts["companies"][number]) => void openMasterProfile({ entity: "company", lang, record: { id: c.id, name: c.name, code: c.code, is_active: true }, scope: { countryId: f.countryId || null, countryName: f.country } });
  const email = () => { window.location.href = `mailto:?subject=${encodeURIComponent(`${s.t("title", "Account View")}: ${f.name} (${f.code})`)}&body=${encodeURIComponent([`${P("account_no", "Account No.")}: ${f.code}`, `${P("holder", "Account holder")}: ${owner}`, `${P("branch", "Branch")}: ${branch}`, `${P("balance", "Current balance")}: ${money(f.current)} ${f.currency}`, window.location.href].join("\n"))}`; };
  const whatsapp = () => window.open(`https://wa.me/?text=${encodeURIComponent(profileCertificateShareMessage(lang, { accountCode: f.code, accountName: f.name, owner, branchName: branch, branchCode: f.cityBranchCode, countryName: f.country, status: w(f.status), balance: money(f.current), currency: f.currency, link: window.location.href }))}`, "_blank", "noopener,noreferrer");
  const menu: [string, string, () => void][] = [
    ["edit", s.t("edit", "Edit"), () => go(edit)], ["print", s.t("print", "Print"), () => setPaper(true)],
    ...(admin && f.ledger ? [["ledger", P("ledger", "Ledger"), () => go(`/dashboard/ledger/general-report?ledgerId=${f.ledger!.id}`)], ["roznamcha", s.t("roznamcha", "Roznamcha"), () => go("/dashboard/roznamcha")]] as [string, string, () => void][] : []),
    ...(f.customer ? [["customer", s.t("customer", "Customer profile"), openCustomer]] as [string, string, () => void][] : []),
    ["email", P("email", "Email"), email], ["whatsapp", P("whatsapp", "WhatsApp"), whatsapp], ["handover", s.tGlobal("tc.handover_task", "Handover"), () => setHandover(true)],
  ];
  const add = s.t("add", "Add in the form");
  const groups: { key: Exclude<Part, "all">; icon: LucideIcon; color: string; title: string; add?: boolean; cols: LinkCol[]; rows: ReactNode[][]; empty: string }[] = [
    { key: "companies", icon: Building2, color: "#4338ca", title: P("companies", "Company information"), add: true, empty: s.t("no_companies", "No company is linked."), cols: ["#", P("company_name", "Company Name"), P("code", "Code"), P("license", "Trade License No."), P("tax_no", "VAT / Tax No."), s.t("activity", "Type and activity"), P("country", "Country"), s.t("open", "Open")],
      rows: mainFirst(f.companies).map((c, i) => [String(i + 1), two(c.name, c.main), scan(c.code), scan(c.license), scan(c.taxNo), <bdi key="a">{[c.type, c.activity].filter(Boolean).map(w).join(", ") || "—"}</bdi>, w(c.country) || "—", opener(() => openCompany(c))]) },
    { key: "banks", icon: Landmark, color: "#a35a06", title: P("banks", "Bank accounts"), add: true, empty: s.t("no_banks", "No bank account is linked."), cols: ["#", P("bank_name", "Bank Name"), P("bank_account", "Account No."), "IBAN", "SWIFT", P("branch", "Branch"), P("currency", "Currency"), s.t("open", "Open")],
      rows: mainFirst(f.banks).map((b, i) => [String(i + 1), two(b.name, b.main), ltr(b.number), ltr(b.iban), ltr(b.swift), scan(b.branch), scan(b.currency), opener(() => go(`/dashboard/settings/bank?bankId=${b.id}`))]) },
    { key: "warehouses", icon: Warehouse, color: "#0e6f7f", title: P("warehouses", "Warehouses"), add: true, empty: s.t("no_warehouses", "No warehouse is linked."), cols: ["#", P("warehouse_name", "Warehouse Name"), P("code", "Code"), P("address", "Address"), s.t("open", "Open")],
      rows: mainFirst(f.warehouses).map((x, i) => [String(i + 1), two(x.name, x.main), scan(x.code), scan(x.address), opener(() => go(`/dashboard/settings/warehouse?warehouseId=${x.id}`))]) },
    { key: "documents", icon: FileText, color: "#9b1fa8", title: P("documents", "Attached documents"), empty: s.t("no_documents", "No document is saved for this account or its customer."), cols: ["#", P("document", "Document"), P("number", "Number"), P("expiry", "Expiry")],
      rows: f.documents.map((d, i) => [String(i + 1), <b key="d">{w(d.type) || "—"}</b>, ltr(d.number), day(d.expiry) || "—"]) },
    { key: "usage", icon: Receipt, color: "#0d7a3f", title: P("usage", "Where this account is used"), empty: P("no_entry", "No entry is posted to this account yet."), cols: ["#", P("module", "Page"), "DR / CR", [P("entries", "Entries"), "r"], P("last_entry", "Last entry")],
      rows: f.usage.map((x, i) => [String(i + 1), <b key="m">{usageWord(lang, x.key)}</b>, ltr(x.side), ltr(String(x.records)), day(x.last) || "—"]) },
  ];
  const pick = (k: Part) => { setPart(k); lists.current?.scrollIntoView({ block: "nearest" }); };
  const status = <span className={`st${/^active$/i.test(f.status) ? "" : " off"}`}>{w(f.status) || "—"}</span>, initials = f.name.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => Array.from(x)[0]).join("").toUpperCase();
  return (
    <div className="cvw min-h-screen bg-[#eef2f8] p-2 sm:p-3" style={{ "--h": "#1b2f7a", "--l": "#e6ebfb" } as CSSProperties} dir={s.dir} data-page-chrome="account-view" data-testid="account-view">
      <style dangerouslySetInnerHTML={{ __html: CUSTOMER_VIEW_CSS + ".cvw.cvw{--h:#1b2f7a;--l:#e6ebfb}.cvw .bar,.cvw .g{width:100%;max-width:1120px;margin-inline:auto}@media(min-width:1100px){.cvw .g{grid-template-columns:minmax(0,1fr) 260px}}@media(max-width:560px){.cvw .bar .hm{display:none}}.cvw .ad{padding:2px 12px;border:1px solid #9fb0c6;border-radius:8px}.cvw .m4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin:14px 0 2px;border:1px solid #9fb0d6;border-radius:10px;overflow:hidden}.cvw .m4 div{padding:9px 14px;border-inline-start:1px solid #cfd8ea}.cvw .m4 div:first-child{border:0}.cvw .m4 div:last-child{background:var(--l)}.cvw .m4 span{display:block;color:#45536b}.cvw .m4 b{font-size:18px;line-height:26px;font-variant-numeric:tabular-nums}.cvw .m4 small{font-size:12px;font-weight:600}@media(max-width:700px){.cvw .m4{grid-template-columns:repeat(2,minmax(0,1fr))}.cvw .m4 div:nth-child(3){border-inline-start:0}.cvw .m4 div:nth-child(n+3){border-top:1px solid #cfd8ea}}" }} />
      <header className="bar">
        <button type="button" className="b wh" onClick={nav.back} data-testid="account-back"><ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />{s.t("back", "Back")}</button>
        <h1>{s.t("title", "Account View")}</h1>{status}
        <KycLinkButton accountId={f.id} lang={lang} className="b" />
        <button type="button" className="b hm" onClick={() => go(edit)} data-testid="account-edit"><PencilLine className="h-3.5 w-3.5" aria-hidden />{s.t("edit", "Edit")}</button>
        <button type="button" className="b wh" onClick={() => setPaper(true)} data-testid="account-print"><Printer className="h-3.5 w-3.5" aria-hidden />{s.t("print", "Print")}</button>
        <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
          <button type="button" className="b sq" aria-haspopup="menu" aria-expanded={open} aria-label={s.tGlobal("jbc.actions", "Actions")} onClick={() => setOpen((x) => !x)} data-testid="account-menu"><MoreVertical className="h-4 w-4" aria-hidden /></button>
          {open ? <div role="menu" className="mu">{menu.map(([k, label, run]) => <button key={k} type="button" role="menuitem" data-testid={`account-menu-${k}`} onClick={() => { setOpen(false); run(); }}>{label}</button>)}</div> : null}
        </div>
        <button type="button" className="b sq" aria-label={s.t("close", "Close")} onClick={nav.close}><X className="h-4 w-4" aria-hidden /></button>
      </header>
      <div className="g">
        <main className="sh">
          <div className="hd"><div><h2><bdi>{f.name}</bdi></h2><small>{[f.code, f.manualNo, w(f.type), f.currency].filter(Boolean).map((x, i) => <span key={i}>{i ? " · " : ""}<bdi>{x}</bdi></span>)}</small></div><div className="e"><b><bdi>{branch || "—"}</bdi></b><small><bdi>{w(f.country) || "—"}</bdi></small></div></div>
          <div className="m4" data-testid="account-money">{([[P("opening", "Opening balance"), f.opening], [P("debit", "Total debit"), f.debit], [P("credit", "Total credit"), f.credit], [P("balance", "Current balance"), f.current]] as [string, number | null][]).map(([k, x]) => <div key={k}><span>{k}</span><b dir="ltr">{money(x)} {x === null ? null : <small>{f.currency}</small>}</b></div>)}</div>
          {moves === null ? <p className="nl mb-3 mt-2" data-testid="account-money-note">{s.t("money_own", "The totals need the whole ledger of this account, which your login does not open.")}</p> : null}
          <div className="k3">
            <Card color="#1b2f7a" icon={BookOpen} title={P("account", "Account details")} rows={[[P("account_no", "Account No."), ltr(f.code)], [P("global_no", "Global No."), ltr(f.globalNo)], [P("manual_no", "Manual Account No."), ltr(f.manualNo)], [P("type", "Account Type"), w(f.type)], [P("category", "Category"), w(f.category)], [P("kind", "Kind"), w(f.kind)], [P("domain", "Business side"), w(f.domain)], [P("currency", "Currency"), f.currency], [P("created", "Created date"), day(f.created)], [P("created_by", "Created by"), f.createdBy]]} />
            <Card color="#0f5a5c" icon={MapPin} title={P("place", "Branch and serial numbers")} rows={[[P("country", "Country"), w(f.country)], [P("main_branch", "Main Branch"), [f.mainBranch, f.mainBranchCode].filter(Boolean).join(" · ")], [P("branch", "Branch"), [f.cityBranch, f.cityBranchCode].filter(Boolean).join(" · ")], [P("country_serial", "Country serial"), ltr(f.countrySerial)], [P("branch_serial", "Branch serial"), ltr(f.branchSerial)], [P("customer_no", "Customer No."), ltr(f.customerNo)], [P("ledger", "Ledger"), f.ledger?.name ?? ""], [P("linked_countries", "Linked countries"), f.linkedCountries.map(w).join(", ")], [P("shipping_line", "Shipping line"), f.shippingLine], [P("last_entry", "Last entry"), day(f.lastEntry)]]} />
            <Card color="#7a3b08" icon={User} title={P("customer", "Customer / party information")} rows={[[P("full_name", "Full Name"), f.customer?.name ?? ""], [P("father", "Father's Name"), f.customer?.father ?? ""], [P("customer_id", "Customer ID"), ltr(f.customer?.code ?? "")], [P("customer_type", "Customer Type"), w(f.customerType)], [P("company_name", "Company Name"), f.customer?.company || mainFirst(f.companies).map((c) => c.name).filter(Boolean).join(", ")], [P("address", "Address"), f.customer?.address || (f.customer ? "" : f.address)], ...(f.customer ? [["", <button key="o" type="button" className="lb" onClick={openCustomer}>{s.t("customer", "Customer profile")}</button>] as [string, ReactNode]] : [])]} />
          </div>
          <div className="t2">
            <section className="sec"><h3><Phone className="h-4 w-4" aria-hidden />{s.t("contacts", "Contacts")}</h3>{f.contacts.length ? <LinkTable cols={["#", s.t("contact_type", "Type"), P("number", "Number")]} rows={f.contacts.map((c, i) => [String(i + 1), <b key="t">{w(c.type)}</b>, ltr(c.value)])} /> : <p className="nl">{s.t("no_contacts", "No contact is saved.")}</p>}</section>
            <section className="sec"><h3><MapPin className="h-4 w-4" aria-hidden />{P("address", "Address")}</h3><dl className="ad">{([[s.t("full_address", "Full address"), f.address], [s.t("city", "City"), f.addressCity], [s.t("state", "State / Province"), f.addressState], [P("country", "Country"), w(f.addressCountry)], [s.t("postal", "Postal code"), f.postalCode]] as [string, string][]).map(([k, x]) => <div key={k} className="kv"><dt>{k}</dt><dd><bdi>{x || "—"}</bdi></dd></div>)}</dl></section>
          </div>
          <div className="lk" ref={lists}>{groups.filter((g) => part === "all" || part === g.key).map((g) => <section key={g.key} className="sec" data-testid={`account-${g.key}`}>
            <h3><g.icon className="h-4 w-4" aria-hidden />{g.title} ({g.rows.length}){g.add ? <button type="button" className="lb" onClick={() => go(edit)}><Plus className="h-3.5 w-3.5" aria-hidden />{add}</button> : null}</h3>
            {g.rows.length ? <LinkTable cols={g.cols} rows={g.rows} /> : <p className="nl">{g.empty}</p>}</section>)}</div>
          {f.remarks ? <section className="sec"><h3><PencilLine className="h-4 w-4" aria-hidden />{P("remarks", "Remarks")}</h3><p className="rem"><bdi>{f.remarks}</bdi></p></section> : null}
        </main>
        <aside className="pn">
          <div className="pt"><i>{f.customer?.photo ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={f.customer.photo} alt="" className="h-full w-full object-cover" /> : initials || "—"}</i><div><b><bdi>{f.name}</bdi></b><span><bdi dir="ltr">{f.code}</bdi></span><span><bdi>{branch}</bdi></span></div></div>
          <div className="nv"><button type="button" aria-pressed={part === "all"} onClick={() => pick("all")} style={{ "--c": "#1b2f7a" } as CSSProperties}><BookOpen className="h-4 w-4" aria-hidden /><span>{s.t("all", "Everything")}</span><b>{groups.reduce((n, g) => n + g.rows.length, 0)}</b></button>
            {groups.map((g) => <button key={g.key} type="button" aria-pressed={part === g.key} onClick={() => pick(g.key)} style={{ "--c": g.color } as CSSProperties}><g.icon className="h-4 w-4" aria-hidden /><span>{g.title}</span><b>{g.rows.length}</b></button>)}</div>
          <div className="ac"><button type="button" className="go" onClick={() => go(edit)}><PencilLine className="h-4 w-4" aria-hidden />{s.t("edit", "Edit")}</button><button type="button" className="pr" onClick={() => setPaper(true)}><Printer className="h-4 w-4" aria-hidden />{s.t("print", "Print")}</button>
            {admin && f.ledger ? <button type="button" onClick={() => go(`/dashboard/ledger/general-report?ledgerId=${f.ledger!.id}`)} data-testid="account-ledger"><BookOpen className="h-4 w-4" aria-hidden />{P("ledger", "Ledger")}</button> : null}</div>
        </aside>
      </div>
      {paper ? <AccountPaper row={row} onClose={() => setPaper(false)} /> : null}
      <TaskHandoverModal open={handover} onClose={() => setHandover(false)} orderReference={f.code} sourceTable="enterprise_accounts" sourceId={f.id} targetUrl={edit} defaultTask={s.tGlobal("tc.handover_task", "Account Review / Handover")} sourceCountryId={f.countryId || null} sourceCityBranchId={f.cityBranchId || null} domain="business" customerPartyName={f.name} onSuccess={() => setHandover(false)} lang={lang} />
    </div>
  );
}
