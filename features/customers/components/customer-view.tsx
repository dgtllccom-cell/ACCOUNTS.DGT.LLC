"use client";

/**
 * Customer View and ERP Links in the owner's design (1 Jan 2027): one page with the person's details, contacts, documents and every record
 * of the ERP that is linked to this person. The fields and words are those of the earlier page and popup; nothing is written here.
 *  - PartyLinksNav: the eight link tiles as a list at the side; a click shows that group only.
 *  - PartyLinks: the linked records as tables. Used by the customer page and by the ERP Links window of every other screen.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, BookOpen, Briefcase, Building2, FileText, Landmark, MapPin, MessageSquare, MoreVertical, PencilLine, Phone, Plus, Printer, ShieldCheck, Truck, User, Warehouse, X, type LucideIcon } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { localizeName } from "@/lib/i18n/transliteration";
import { customerWord } from "@/lib/customers/customer-words";
import { translateValue } from "@/lib/i18n/table-values";
import type { PartyAffiliationSummary } from "@/lib/services/party-360-service";
import { getLabel } from "./translations";

export type LinkTab = "all" | "accounts" | "companies" | "employees" | "banks" | "warehouses" | "trucks" | "clearingAgents";
/** Headings of the earlier popup carry an emoji; the page has its own icons. */
const plain = (x: string) => x.replace(/^[^\p{L}({]+/u, "");

export const CUSTOMER_VIEW_CSS = `
.cvw{--h:#0f5a5c;--l:#e3f1f0;color:#0f1b33;font-size:13px;line-height:20px}.cvw :is(h1,h2,h3,p,dl,dd){margin:0}
.cvw .bar{position:sticky;top:0;z-index:20;display:flex;flex-wrap:wrap;align-items:center;gap:7px;min-height:46px;padding:6px 8px;border-radius:10px;background:var(--h);color:#fff}.cvw .bar h1{font-size:15px;line-height:22px;font-weight:700}.cvw .bar .st{margin-inline-end:auto}
.cvw .bar .b{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;min-height:34px!important;padding:0 12px;border:1px solid rgba(255,255,255,.38);border-radius:8px;background:rgba(255,255,255,.13);color:#fff;font-size:13px;font-weight:600;white-space:nowrap}.cvw .bar .b.wh{background:#fff;color:#0f1b33;border-color:#fff}.cvw .bar .b.sq{width:36px;padding:0}
.cvw .st{display:inline-block;padding:1px 9px;border-radius:6px;background:#dcf5e6;color:#0d5132;font-weight:600;font-size:12.5px;white-space:nowrap}.cvw .st::first-letter{text-transform:uppercase}.cvw .st.off{background:#e8ecf2;color:#3a4860}
.cvw .g{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:14px;margin-top:12px;align-items:start}.cvw .sh,.cvw .pn{background:#fff;border:1px solid #c9d2e0;border-radius:14px;box-shadow:0 14px 34px -22px rgba(20,35,80,.4)}.cvw .sh{min-width:0;padding:18px 22px}
.cvw .hd{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 16px;padding-bottom:12px;border-bottom:2px solid var(--h)}.cvw .hd h2{font-size:22px;line-height:30px;color:var(--h);font-weight:700;overflow-wrap:anywhere}.cvw .hd small{display:block;color:#45536b;font-size:12.5px}.cvw .hd .e{text-align:end}.cvw .hd .e b{font-size:15.5px}
.cvw .k3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:14px 0 18px}.cvw .k{border:1px solid color-mix(in srgb,var(--c),#fff 55%);border-radius:10px;overflow:hidden}.cvw .k h3{display:flex;align-items:center;gap:8px;min-height:36px;padding:5px 12px;background:color-mix(in srgb,var(--c),#fff 89%);color:var(--c);font-size:13.5px;font-weight:700}.cvw .k dl{padding:7px 12px 9px}
.cvw .kv{display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-bottom:1px solid #e9eef5}.cvw .kv:last-child{border:0}.cvw .kv dt{flex:none;max-width:50%;color:#45536b}.cvw .kv dd{min-width:0;font-weight:600;text-align:end;overflow-wrap:anywhere}
.cvw .t2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 22px}.cvw .sec{min-width:0;margin-bottom:18px}.cvw .sec>h3{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:7px;font-size:14.5px;line-height:22px;font-weight:700}.cvw .sec>h3 svg{color:var(--h)}.cvw .sec>h3 button{margin-inline-start:auto}
.cvw .tw{overflow-x:auto;border:1px solid #9fb0c6;border-radius:8px}.cvw .tw table{width:100%;border-collapse:collapse}.cvw .tw th{padding:7px 9px;background:var(--h)!important;color:#fff!important;font-size:12.5px;line-height:17px;font-weight:600;text-align:start!important;text-transform:none;letter-spacing:0;white-space:normal!important;border-inline-start:1px solid rgba(255,255,255,.3)}.cvw .tw td{padding:8px 9px;border-top:1px solid #c9d3e1;border-inline-start:1px solid #c9d3e1;vertical-align:top;overflow-wrap:anywhere;font-size:13px}.cvw .tw :is(th,td):first-child{border-inline-start:0;width:1%}.cvw .tw td b{font-weight:600}.cvw .tw td small{display:block;color:#45536b;font-size:12.5px}.cvw .tw .r{text-align:end!important;white-space:nowrap}
.cvw .nl{padding:8px 12px;border-radius:8px;background:#f1f5fa;color:#45536b}.cvw .rem{padding:9px 13px;border-inline-start:3px solid var(--h);background:#f4f8f9;white-space:pre-line}.cvw .lk{border-top:2px solid var(--h);padding-top:13px;scroll-margin-top:60px}.cvw .lk>h2{font-size:16px;line-height:24px;font-weight:700;color:var(--h);margin-bottom:11px}
.cvw .ft{display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;padding-top:12px;border-top:1px solid #c9d3e1}.cvw .ft small{display:block;color:#45536b;font-size:12.5px}.cvw .ft .sg{min-width:210px;text-align:center}.cvw .ft .sg i{display:block;height:28px;border-bottom:1px solid #0f1b33;margin-bottom:3px}
.cvw .lb{display:inline-flex;align-items:center;gap:5px;min-height:30px!important;padding:2px 10px;border:1px solid #9aa8bc;border-radius:8px;background:#fff;color:#1b3f8f;font-size:12.5px;font-weight:600;white-space:nowrap}.cvw .lb:hover{background:#eef2f9}
.cvw .pn{overflow:hidden}.cvw .pt{display:flex;align-items:center;gap:12px;padding:14px 16px;background:var(--h);color:#fff}.cvw .pt i{flex:none;display:grid;place-items:center;width:50px;height:50px;border-radius:13px;background:#fff;color:var(--h);font-style:normal;font-size:18px;font-weight:700;overflow:hidden}.cvw .pt b{display:block;font-size:15.5px;line-height:21px;overflow-wrap:anywhere}.cvw .pt span{display:block;font-size:12.5px;overflow-wrap:anywhere}
.cvw .nv{padding:6px 8px;border-bottom:1px solid #dbe2ec}.cvw .nv button{display:flex;align-items:center;gap:10px;width:100%;min-height:42px;padding:4px 9px;border-radius:8px;text-align:start}.cvw .nv button:hover{background:#f1f5fa}.cvw .nv button[aria-pressed=true]{background:var(--l);border-inline-start:3px solid var(--h)}.cvw .nv svg{flex:none;color:var(--c)}.cvw .nv span{flex:1;min-width:0;font-weight:600;line-height:17px;overflow-wrap:anywhere}.cvw .nv small{display:block;color:#45536b;font-size:12px;font-weight:400}.cvw .nv b{font-size:16px}.cvw .nv b.s{font-size:13px}
.cvw .ac{display:grid;gap:8px;padding:13px 16px 15px}.cvw .ac button{display:flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:4px 10px;border:1px solid #9aa8bc;border-radius:10px;background:#fff;font-size:13.5px;font-weight:600}.cvw .ac button:hover{background:#eef2f9}.cvw .ac .go{background:#12803f;border-color:#12803f;color:#fff}.cvw .ac .go:hover{background:#0d6a33}.cvw .ac .pr{background:#1b2f7a;border-color:#1b2f7a;color:#fff}.cvw .ac .pr:hover{background:#2a43a5}.cvw .ac p{color:#45536b;font-size:12.5px;line-height:18px}
.cvw .mu{position:absolute;inset-inline-end:0;top:40px;z-index:30;width:290px;max-width:calc(100vw - 24px);border:1px solid #94a3b8;border-radius:10px;background:#fff;color:#0f1b33;box-shadow:0 18px 40px -16px rgba(15,27,51,.5);overflow:hidden}.cvw .mu button{display:block;width:100%;min-height:38px;padding:6px 14px;border-bottom:1px solid #e4eaf2;text-align:start;font-weight:600}.cvw .mu button:hover{background:#eef2f9}.cvw .mu button:last-child{border:0}
@media(max-width:1180px){.cvw .g{grid-template-columns:minmax(0,1fr)}.cvw .pn{order:-1}.cvw .nv{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}.cvw .ac{grid-template-columns:repeat(3,minmax(0,1fr))}.cvw .ac p{grid-column:1/-1}}
@media(max-width:820px){.cvw .k3,.cvw .t2{grid-template-columns:minmax(0,1fr)}.cvw .nv{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:560px){.cvw .sh{padding:13px 12px}.cvw .ac{grid-template-columns:repeat(2,minmax(0,1fr))}.cvw .ac .go{grid-column:1/-1}.cvw .nv button{padding:4px 6px;gap:7px}.cvw .hd .e{text-align:start}.cvw .tw thead{display:none}.cvw .tw :is(table,tbody,tr,td){display:block;width:auto!important}.cvw .tw tr{padding:6px 10px;border-top:1px solid #9fb0c6}.cvw .tw tr:first-child{border:0}.cvw .tw td{display:flex;justify-content:space-between;gap:12px;padding:3px 0;border:0;text-align:end!important;white-space:normal!important}.cvw .tw td::before{content:attr(data-l);flex:none;color:#45536b;text-align:start}.cvw .tw td>span{min-width:0}}
`;

export type LinkCol = string | [string, "r"];
type Col = LinkCol;
export function LinkTable({ cols, rows }: { cols: Col[]; rows: ReactNode[][] }) {
  const name = (c: Col) => (typeof c === "string" ? c : c[0]), cls = (c: Col) => (typeof c === "string" ? undefined : "r");
  return <div className="tw"><table><thead><tr>{cols.map((c, i) => <th key={i} className={cls(c)}>{name(c)}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{r.map((x, j) => <td key={j} data-l={name(cols[j])} className={cls(cols[j])}><span>{x}</span></td>)}</tr>)}</tbody></table></div>;
}
const Status = ({ lang, value }: { lang: SupportedLanguage; value?: string | null }) => { const on = /^(active|approved|open|)$/i.test(value ?? ""); return <span className={`st${on ? "" : " off"}`}>{value ? translateValue(lang, value) : t(lang, "p360.status_active", "Active")}</span>; };

type Group = { key: Exclude<LinkTab, "all">; icon: LucideIcon; color: string; title: string; sub: string; heading: string; empty: string; cols: Col[]; rows: ReactNode[][] };
/** The linked records of a person, group by group, with the words of the earlier popup. */
export function usePartyGroups(lang: SupportedLanguage, x: PartyAffiliationSummary | null, go: (href: string) => void): Group[] {
  const s = useErpScreen("cview", lang);
  if (!x) return [];
  const L = (k: string, e: string) => plain(t(lang, k as Parameters<typeof t>[1], e)), N = (k: string, e: string, n: number) => L(k, e).replace("{n}", String(n)), join = (...v: (string | null | undefined)[]) => <bdi>{v.filter(Boolean).join(" • ") || "—"}</bdi>;
  const two = (a: string, b?: string | null) => <><b><bdi>{a}</bdi></b>{b ? <small><bdi>{b}</bdi></small> : null}</>, open = (href: string) => <button type="button" className="lb" onClick={() => go(href)}>{s.t("open", "Open")}</button>;
  const name = s.t("name", "Name"), details = s.t("details", "Details"), status = s.t("status", "Status"), role = s.t("role", "Role"), num = s.t("number", "Number"), op = s.t("open", "Open"), code = s.t("code", "Code"), accounts = x.accounts ?? [];
  const row = <T,>(list: T[], f: (v: T) => ReactNode[]) => list.map((v, i) => [String(i + 1), ...f(v)]);
  return [
    { key: "accounts", icon: BookOpen, color: "#0b6aa8", title: L("p360.accounts_title", "Accounts"), sub: L("p360.chart_of_accounts", "Chart of Accounts"), heading: N("p360.linked_accounts_heading", "Linked Chart of Accounts ({n})", accounts.length), empty: L("p360.no_linked_accounts", "No linked accounts found in chart of accounts."),
      cols: ["#", name, details, [s.t("balance", "Balance"), "r"], status], rows: row(accounts, (a) => [two(a.name, a.code), join(customerWord(lang, a.domain), a.currency, a.branchName || a.countryName), <b key="b"><bdi dir="ltr">{Number(a.currentBalance || 0).toLocaleString("en-US")} {a.currency}</bdi></b>, <Status key="s" lang={lang} value={a.status} />]) },
    { key: "companies", icon: Building2, color: "#4338ca", title: L("p360.companies_label", "Companies"), sub: L("p360.companies_kpi_sub", "As Owner / Director"), heading: N("party360.registered_companies", "Registered Sister & Owned Companies ({n})", x.companies.length), empty: L("party360.no_registered_companies", "No registered companies linked to this entity."),
      cols: ["#", name, details, op], rows: row(x.companies, (c) => [two(localizeName(c.name, lang)), join(c.businessType, c.cityName, c.countryName), open(`/dashboard/settings/company-setup?companyId=${c.id}`)]) },
    { key: "employees", icon: Briefcase, color: "#0d7a3f", title: L("p360.employment_kpi_title", "Employment"), sub: x.employees[0]?.employeeCode || L("p360.employment_not_staff", "Not Staff"), heading: N("party360.employee_staff_records", "Employee & Staff Records ({n})", x.employees.length), empty: L("party360.no_employee_profile", "No employee profile registered for this entity."),
      cols: ["#", name, details, status, op], rows: row(x.employees, (e) => [two(e.fullName, e.employeeCode), join(e.jobTitle, e.department, e.branchName), <Status key="s" lang={lang} value={e.status} />, open(`/dashboard/general-office/employees?employeeId=${e.id}`)]) },
    { key: "banks", icon: Landmark, color: "#a35a06", title: L("p360.banks_label", "Banks"), sub: L("p360.banks_kpi_sub", "Active Master Banks"), heading: N("party360.linked_bank_accounts", "Linked Bank Accounts ({n})", x.banks.length), empty: L("party360.no_linked_banks", "No linked bank accounts found."),
      cols: ["#", s.t("bank", "Bank Name"), s.t("currency", "Currency"), num, status], rows: row(x.banks, (b) => [two(localizeName(b.bankName, lang)), b.currency || "—", <bdi key="n" dir="ltr">{b.accountNumber || "—"}</bdi>, <Status key="s" lang={lang} value={b.accountStatus} />]) },
    { key: "warehouses", icon: Warehouse, color: "#0e6f7f", title: L("p360.warehouses_title", "Warehouses"), sub: L("p360.warehouses_kpi_sub", "Owner / Responsible"), heading: `${L("p360.warehouses_section_title", "Warehouses")} (${x.warehouses.length})`, empty: L("p360.no_warehouses", "No linked warehouses found."),
      cols: ["#", name, details, role], rows: row(x.warehouses, (w) => [two(localizeName(w.warehouseName, lang)), join(w.warehouseCode, w.warehouseType), customerWord(lang, w.role)]) },
    { key: "trucks", icon: Truck, color: "#b4430a", title: L("p360.trucks_title", "Trucks"), sub: L("p360.trucks_kpi_sub", "Owner / Driver"), heading: `${L("p360.trucks_section_title", "Trucks (Owner / Driver)")} (${x.trucks.length})`, empty: L("p360.no_trucks", "No linked trucks found."),
      cols: ["#", num, code, role], rows: row(x.trucks, (k) => [two(k.truckNumber), <bdi key="c">{k.truckSerial || "—"}</bdi>, customerWord(lang, k.role)]) },
    { key: "clearingAgents", icon: ShieldCheck, color: "#9b1fa8", title: L("p360.clearing_agents_title", "Clearing Agent"), sub: L("p360.clearing_agents_kpi_sub", "Linked Agent Records"), heading: `${L("p360.clearing_agents_section_title", "Clearing Agent Records")} (${x.clearingAgents.length})`, empty: L("p360.no_clearing_agents", "No linked clearing agent records found."),
      cols: ["#", name, code], rows: row(x.clearingAgents, (c) => [two(localizeName(c.name, lang)), <bdi key="c">{c.clearingAgentCode || "—"}</bdi>]) },
  ];
}

export function PartyLinksNav({ lang, groups, tab, onTab, x }: { lang: SupportedLanguage; groups: Group[]; tab: LinkTab; onTab: (k: LinkTab) => void; x: PartyAffiliationSummary | null }) {
  return <div className="nv">
    <button type="button" aria-pressed={tab === "all"} onClick={() => onTab("all")} style={{ "--c": "#1b2f7a" } as React.CSSProperties} data-testid="party-tab-all"><User className="h-4 w-4" aria-hidden /><span>{t(lang, "p360.party_type_label", "Party Type")}<small><bdi>{x?.cityName || x?.countryName || "—"}</bdi></small></span><b className="s">{x?.partyType ? customerWord(lang, x.partyType) : "—"}</b></button>
    {groups.map((g) => <button key={g.key} type="button" aria-pressed={tab === g.key} onClick={() => onTab(g.key)} style={{ "--c": g.color } as React.CSSProperties} data-testid={`party-tab-${g.key}`}><g.icon className="h-4 w-4" aria-hidden /><span>{g.title}<small><bdi>{g.sub}</bdi></small></span><b>{g.rows.length}</b></button>)}
  </div>;
}

export function PartyLinks({ lang, groups, tab, go }: { lang: SupportedLanguage; groups: Group[]; tab: LinkTab; go: (href: string) => void }) {
  return <>{groups.filter((g) => tab === "all" || tab === g.key).map((g) => <section key={g.key} className="sec" data-testid={`party-links-${g.key}`}>
    <h3><g.icon className="h-4 w-4" aria-hidden />{g.heading}{g.key === "companies" ? <button type="button" className="lb" onClick={() => go("/dashboard/settings/company-setup")}><Plus className="h-3.5 w-3.5" aria-hidden />{t(lang, "party360.new_sister_company", "New Sister Company")}</button> : null}</h3>
    {g.rows.length ? <LinkTable cols={g.cols} rows={g.rows} /> : <p className="nl">{g.empty}</p>}
  </section>)}</>;
}

export type CustomerViewData = {
  name: string; father?: string | null; type?: string | null; number: string; status: string; photoUrl?: string | null;
  country?: string | null; state?: string | null; city?: string | null; address?: string | null; phone?: string | null; email?: string | null;
  contacts: { type: string; value: string }[]; documents: { type: string; number: string; upload: string }[]; remarks?: string | null;
};

const Card = ({ color, icon: Icon, title, rows }: { color: string; icon: LucideIcon; title: string; rows: [string, ReactNode][] }) => <section className="k" style={{ "--c": color } as React.CSSProperties}><h3><Icon className="h-4 w-4" aria-hidden />{title}</h3><dl>{rows.map(([k, v]) => <div key={k} className="kv"><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>;

export function CustomerView({ lang, c, summary, summaryFailed, go, onBack, onPrint, onDossier, menu }: {
  lang: SupportedLanguage; c: CustomerViewData; /** undefined = being read */ summary: PartyAffiliationSummary | null | undefined; summaryFailed: boolean; go: (href: string) => void;
  onBack: () => void; onPrint: () => void; onDossier: () => void; menu: { key: string; label: string; run: () => void; main?: boolean }[];
}) {
  const s = useErpScreen("cview", lang), [tab, setTab] = useState<LinkTab>("all"), [open, setOpen] = useState(false), links = useRef<HTMLDivElement>(null);
  const groups = usePartyGroups(lang, summary ?? null, go), G = (k: string) => getLabel(k, lang), v = (x?: string | null) => <bdi>{x?.trim() || "—"}</bdi>;
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [open]);
  const show = (k: LinkTab) => { setTab(k); links.current?.scrollIntoView({ block: "nearest" }); };
  const initials = c.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => Array.from(w)[0]).join("").toUpperCase(), edit = menu.find((m) => m.key === "edit"), form = menu.find((m) => m.key === "form");
  const full = [c.address, c.city, c.state, c.country].filter((x) => x?.trim()).join(", "), status = <Status lang={lang} value={c.status} />;
  return <div className="cvw min-h-screen bg-[#eef2f8] p-2 sm:p-3" dir={s.dir} data-testid="customer-view">
    <style dangerouslySetInnerHTML={{ __html: CUSTOMER_VIEW_CSS }} />
    <header className="bar">
      <button type="button" className="b wh" onClick={onBack}><ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />{G("backButton")}</button>
      <h1>{G("documentPreview")}</h1>{status}
      <button type="button" className="b wh" onClick={onPrint} data-testid="customer-print"><Printer className="h-3.5 w-3.5" aria-hidden />{s.t("print", "Print")}</button>
      <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}><button type="button" className="b sq" aria-haspopup="menu" aria-expanded={open} aria-label={t(lang, "jbc.actions", "Actions")} onClick={() => setOpen((x) => !x)} data-testid="customer-menu"><MoreVertical className="h-4 w-4" aria-hidden /></button>
        {open ? <div role="menu" className="mu">{menu.map((m) => <button key={m.key} type="button" role="menuitem" data-testid={`customer-menu-${m.key}`} onClick={() => { setOpen(false); if (m.key === "links") show("all"); else m.run(); }}>{m.label}</button>)}</div> : null}</div>
      <button type="button" className="b sq" aria-label={t(lang, "party360.close", "Close")} onClick={onBack}><X className="h-4 w-4" aria-hidden /></button>
    </header>
    <div className="g">
      <main className="sh">
        <div className="hd"><div><h2><bdi>{c.name}</bdi></h2><small>{s.t("registry", "Customer Master Registry")}</small></div><div className="e"><b>{G("officialCustomerProfileRegistry")}</b><small>{G("databaseAuditRecordCertificateMsg")}</small></div></div>
        <div className="k3">
          <Card color="#0f5a5c" icon={User} title={G("personalInfo")} rows={[[G("customerName"), v(c.name)], ...(c.father ? [[t(lang, "customer_form.father_name_label", "Father's / Guardian's Name"), v(c.father)] as [string, ReactNode]] : []), [G("customerType"), v(customerWord(lang, c.type))], [t(lang, "roz.cef_customer_number", "Customer Code"), v(c.number)], [G("status"), status]]} />
          <Card color="#1d4ed8" icon={MapPin} title={G("locationInfo")} rows={[[G("country"), v(c.country)], [t(lang, "branch.state_label", "State / Province"), v(c.state)], [G("city"), v(c.city)], [t(lang, "purchase.f_address", "Address"), v(c.address)]]} />
          <Card color="#7a3b08" icon={Phone} title={plain(t(lang, "party360.master_identity_contact", "Master Identity & Contact Details"))} rows={[[s.t("phone", "Phone"), <bdi key="p" dir="ltr">{c.phone || "—"}</bdi>], [s.t("email", "Email"), v(c.email)], [t(lang, "purchase.f_address", "Address"), v(full)]]} />
        </div>
        <div className="t2">
          <section className="sec"><h3><MessageSquare className="h-4 w-4" aria-hidden />{G("communicationChannels")}</h3>{c.contacts.length ? <LinkTable cols={["#", G("contactType"), G("contactDetailsValue")]} rows={c.contacts.map((x, i) => [String(i + 1), <b key="t">{customerWord(lang, x.type)}</b>, <bdi key="v" dir="ltr">{x.value || "—"}</bdi>])} /> : <p className="nl">{G("noContactDetailsRegistered")}</p>}</section>
          <section className="sec"><h3><FileText className="h-4 w-4" aria-hidden />{G("registeredVerificationDocuments")}</h3>{c.documents.length ? <LinkTable cols={["#", G("documentType"), G("numberLabel"), G("scanAttachmentReference")]} rows={c.documents.map((x, i) => [String(i + 1), <b key="t">{customerWord(lang, x.type)}</b>, v(x.number === "-" ? "" : x.number), !x.upload ? G("noScanUpload") : isFile(x.upload) ? <a key="u" className="lb" href={x.upload} target="_blank" rel="noreferrer">{G("downloadScan")}</a> : v(x.upload)])} /> : <p className="nl">{G("noDocumentsRegistered")}</p>}</section>
        </div>
        {c.remarks ? <section className="sec"><h3><PencilLine className="h-4 w-4" aria-hidden />{G("remarksRegistryAuditorNotes")}</h3><p className="rem"><bdi>{c.remarks}</bdi></p></section> : null}
        <div className="lk" ref={links}><h2>{t(lang, "p360.erp_links_title", "Person Master — ERP Links & Registration Details")}</h2>
          {summary ? <PartyLinks lang={lang} groups={groups} tab={tab} go={go} /> : <p role="status" className="nl mb-4">{summary === undefined ? t(lang, "p360.aggregating_records", "Aggregating 360° cross-system records...") : summaryFailed ? s.t("no_access", "The linked records could not be read.") : t(lang, "p360.no_linkages_found", "No cross-module linkages found.")}</p>}</div>
        <footer className="ft"><div><small>{G("dateOfIssuance")}</small><b><bdi dir="ltr">{new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</bdi></b></div><div className="sg"><i /><b>{t(lang, "acct.authorized_signature", "Authorized Signature")}</b><small>{G("erpRegistrarOfficeStamp")}</small></div></footer>
      </main>
      <aside className="pn">
        <div className="pt"><i>{c.photoUrl ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={c.photoUrl} alt="" className="h-full w-full object-cover" /> : initials || "—"}</i><div><b><bdi>{c.name}</bdi></b>{c.father ? <span>{t(lang, "p360.father_prefix", "S/o")}: <bdi>{c.father}</bdi></span> : null}<span><bdi>{c.number}</bdi></span></div></div>
        {summary ? <PartyLinksNav lang={lang} groups={groups} tab={tab} onTab={show} x={summary} /> : null}
        <div className="ac">{edit ? <button type="button" className="go" onClick={edit.run} data-testid="customer-edit"><PencilLine className="h-4 w-4" aria-hidden />{edit.label}</button> : null}
          <button type="button" className="pr" disabled={!summary} onClick={onDossier}><Printer className="h-4 w-4" aria-hidden />{t(lang, "creg.print_dossier", "Print Dossier")}</button>
          {form ? <button type="button" onClick={form.run}>{form.label}</button> : null}<p>{plain(t(lang, "party360.auto_unified_note", "All linkages automatically unified from Master Database."))}</p></div>
      </aside>
    </div>
  </div>;
}
/** A saved scan that can be opened: a link or a stored path, not just the name of a file. */
export const isFile = (x: string) => /^(https?:\/\/|\/|data:)/i.test(x);
