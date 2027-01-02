"use client";

/**
 * The last step of the account form (owner, 2 Jan 2027): everything filled so far in the design of the Account View, before it is saved.
 * It only shows the form; "Edit" on a part goes back to the step where that part is filled.
 */
import type { CSSProperties, ReactNode } from "react";
import { BookOpen, Building2, Landmark, MapPin, PencilLine, Phone, User, Warehouse, type LucideIcon } from "lucide-react";
import { getLabel } from "./translations";
import { CUSTOMER_VIEW_CSS, LinkTable, type LinkCol } from "@/features/customers/components/customer-view";
import { customerWord } from "@/lib/customers/customer-words";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";

type Linked = { id: string; name: string; code?: string; country?: string; branchName?: string; accountNumber?: string; currency?: string; address?: string; isPrimary?: boolean };
export type AccountFormScreen = "account" | "contact" | "customer" | "linked" | "view";

export function AccountFormReview({ lang: langProp, account, branch, address, contacts, customer, companies, banks, warehouses, countries, shippingLine, show, statusText, onEdit }: {
  lang: SupportedLanguage;
  account: { name: string; code: string; globalNo: string; manualNo: string; title: string; type: string; category: string; currency: string; className: string };
  branch: { country: string; kind: string; name: string; code: string; company: string };
  address: { country: string; state: string; city: string; postal: string; full: string };
  contacts: { type: string; value: string }[];
  /** the linked customer's own record, null while nobody is linked */
  customer: Record<string, any> | null;
  companies: Linked[]; banks: Linked[]; warehouses: Linked[]; countries: string[]; shippingLine: string;
  show: { customer: boolean; companies: boolean; banks: boolean; warehouses: boolean };
  statusText: string;
  onEdit: (screen: AccountFormScreen) => void;
}) {
  const s = useErpScreen("aview", langProp), lang = s.lang as SupportedLanguage;
  const P = (k: string, en: string) => s.tGlobal(`apr.${k}`, en), w = (x?: string) => customerWord(lang, x ?? ""), ltr = (x?: string) => <bdi dir="ltr">{x || "—"}</bdi>;
  const edit = (to: AccountFormScreen) => <button type="button" className="lb" onClick={() => onEdit(to)}><PencilLine className="h-3.5 w-3.5" aria-hidden />{s.t("edit", "Edit")}</button>;
  const card = (color: string, Icon: LucideIcon, title: string, to: AccountFormScreen, rows: [string, ReactNode][]) => (
    <section className="k" style={{ "--c": color } as CSSProperties}><h3><Icon className="h-4 w-4" aria-hidden />{title}<span className="ms-auto">{edit(to)}</span></h3>
      <dl>{rows.map(([k, v]) => <div key={k} className="kv"><dt>{k}</dt><dd>{typeof v === "string" ? <bdi>{v || "—"}</bdi> : v}</dd></div>)}</dl></section>);
  const table = (Icon: LucideIcon, title: string, to: AccountFormScreen, cols: LinkCol[], rows: ReactNode[][], empty: string) => (
    <section className="sec"><h3><Icon className="h-4 w-4" aria-hidden />{title} ({rows.length}){edit(to)}</h3>{rows.length ? <LinkTable cols={cols} rows={rows} /> : <p className="nl">{empty}</p>}</section>);
  const name = (x: Linked) => <><b><bdi>{x.name}</bdi></b>{x.isPrimary ? <small>{s.t("main", "Main")}</small> : null}</>;
  const filled = contacts.filter((c) => c.value.trim());
  return (
    <div className="cvw" style={{ "--h": "#1b2f7a", "--l": "#e6ebfb" } as CSSProperties} dir={s.dir} data-testid="account-form-review">
      <style dangerouslySetInnerHTML={{ __html: CUSTOMER_VIEW_CSS }} />
      <div className="sh">
        <div className="hd"><div><h2><bdi>{account.name || "—"}</bdi></h2><small>{[account.manualNo, w(account.type), account.currency].filter(Boolean).map((x, i) => <span key={i}>{i ? " · " : ""}<bdi>{x}</bdi></span>)}</small></div>
          <div className="e"><b><bdi>{branch.name || "—"}</bdi></b><small><span className="st off">{statusText}</span></small></div></div>
        <div className="k3">
          {card("#1b2f7a", BookOpen, P("account", "Account details"), "account", [[P("account_no", "Account No."), ltr(account.code)], [P("global_no", "Global No."), ltr(account.globalNo)], [P("manual_no", "Manual Account No."), ltr(account.manualNo)],
            [P("type", "Account Type"), w(account.title)], [P("kind", "Kind"), w(account.type)], [P("category", "Category"), w(account.category)], [s.tGlobal("ds.account_class", "Class"), account.className], [P("currency", "Currency"), ltr(account.currency)]])}
          {card("#0f5a5c", MapPin, P("branch", "Branch"), "account", [[P("country", "Country"), w(branch.country)], [getLabel("branchType", lang), branch.kind], [P("branch", "Branch"), branch.name], [P("branch_code", "Branch Code"), ltr(branch.code)], [P("company_name", "Company Name"), branch.company],
            ...(shippingLine ? [[P("shipping_line", "Shipping line"), shippingLine] as [string, ReactNode]] : []), ...(countries.length ? [[P("linked_countries", "Linked countries"), countries.map(w).join(", ")] as [string, ReactNode]] : [])])}
          {show.customer ? card("#7a3b08", User, P("customer", "Customer / party information"), "customer", [[P("full_name", "Full Name"), customer?.customer_name ?? ""], [P("father", "Father's Name"), customer?.father_name ?? ""], [P("customer_id", "Customer ID"), ltr(customer?.person_code)],
            [P("mobile", "Mobile"), ltr(customer?.mobile)], [P("whatsapp", "WhatsApp"), ltr(customer?.whatsapp)], [P("email", "Email"), ltr(customer?.email)], [P("address", "Address"), customer?.address ?? ""]]) : null}
        </div>
        <div className="t2">
          <section className="sec"><h3><MapPin className="h-4 w-4" aria-hidden />{P("address", "Address")}{edit("contact")}</h3>
            <LinkTable cols={[s.t("field", "Field"), s.t("value", "Saved")]} rows={([[P("country", "Country"), w(address.country)], [s.t("state", "State / Province"), address.state], [s.t("city", "City"), address.city], [s.t("postal", "Postal code"), address.postal], [s.t("full_address", "Full address"), address.full]]).map(([k, v]) => [<span key="k" className="whitespace-nowrap">{k}</span>, <b key="v"><bdi>{v || "—"}</bdi></b>])} /></section>
          {table(Phone, s.t("contacts", "Contacts"), "contact", ["#", s.t("contact_type", "Type"), P("number", "Number")], filled.map((c, i) => [String(i + 1), w(c.type), ltr(c.value)]), s.t("no_contacts", "No contact is saved."))}
        </div>
        {show.companies ? table(Building2, P("companies", "Company information"), "linked", ["#", P("company_name", "Company Name"), P("code", "Code"), P("country", "Country")], companies.map((c, i) => [String(i + 1), name(c), ltr(c.code), w(c.country) || "—"]), s.t("no_companies", "No company is linked.")) : null}
        {show.banks ? table(Landmark, P("banks", "Bank accounts"), "linked", ["#", P("bank_name", "Bank Name"), P("bank_account", "Account No."), P("branch", "Branch"), P("currency", "Currency")], banks.map((b, i) => [String(i + 1), name(b), ltr(b.accountNumber), b.branchName || "—", ltr(b.currency)]), s.t("no_banks", "No bank account is linked.")) : null}
        {show.warehouses ? table(Warehouse, P("warehouses", "Warehouses"), "linked", ["#", P("warehouse_name", "Warehouse Name"), P("code", "Code"), P("address", "Address")], warehouses.map((x, i) => [String(i + 1), name(x), ltr(x.code), x.address || "—"]), s.t("no_warehouses", "No warehouse is linked.")) : null}
      </div>
    </div>
  );
}
