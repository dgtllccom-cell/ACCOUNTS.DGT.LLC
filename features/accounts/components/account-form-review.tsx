"use client";

/**
 * The last step of the account form (owner, 2 Jan 2027): everything filled so far as one report, before it is saved.
 * It only shows the form; "Edit" on a part goes back to the step where that part is filled.
 */
import type { CSSProperties, ReactNode } from "react";
import { Building2, GitBranch, Landmark, MapPin, Phone, ReceiptText, User, Warehouse, type LucideIcon } from "lucide-react";
import { getLabel } from "./translations";
import { ACCOUNT_SHEET_CSS, SheetPart, SheetRows, SheetStrip, sheetInitials, type SheetRow } from "./account-sheet";
import { LinkTable, type LinkCol } from "@/features/customers/components/customer-view";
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
  const edit = (to: AccountFormScreen) => ({ editLabel: s.t("edit", "Edit"), onEdit: () => onEdit(to) });
  const table = (color: string, Icon: LucideIcon, title: string, to: AccountFormScreen, cols: LinkCol[], rows: ReactNode[][], empty: string) => (
    <SheetPart color={color} icon={Icon} title={`${title} (${rows.length})`} {...edit(to)}>{rows.length ? <LinkTable cols={cols} rows={rows} /> : <p className="nl">{empty}</p>}</SheetPart>);
  const name = (x: Linked) => <><b><bdi>{x.name}</bdi></b>{x.isPrimary ? <small>{s.t("main", "Main")}</small> : null}</>;
  const filled = contacts.filter((c) => c.value.trim());
  const n = (k: number) => ({ "--n": k }) as CSSProperties;
  return (
    <div className="acs big" dir={s.dir} data-testid="account-form-review">
      <style dangerouslySetInnerHTML={{ __html: ACCOUNT_SHEET_CSS }} />
      <div className="top">
        <span className="av" aria-hidden>{account.name.trim() ? sheetInitials(account.name) : <ReceiptText />}</span>
        <div className="nm"><h2><bdi>{account.name || "—"}</bdi></h2><p>{[w(account.title), w(account.type)].filter(Boolean).join(" · ")}</p></div>
        <div className="end"><b><bdi>{branch.name || "—"}</bdi></b><span className="pill"><i />{statusText}</span></div>
      </div>
      <SheetStrip items={[[P("account_no", "Account No."), account.code], [P("global_no", "Global No."), account.globalNo], [P("manual_no", "Manual Account No."), account.manualNo], [P("currency", "Currency"), account.currency]]} />
      <div className="row" style={n(show.customer ? 3 : 2)}>
        <SheetPart color="#173a86" icon={ReceiptText} title={P("account", "Account details")} {...edit("account")}>
          <SheetRows list rows={[[P("type", "Account Type"), w(account.title)], [P("kind", "Kind"), w(account.type)], [P("category", "Category"), w(account.category)], [s.tGlobal("ds.account_class", "Class"), account.className]]} />
        </SheetPart>
        <SheetPart color="#0e6b62" icon={GitBranch} title={P("branch", "Branch")} {...edit("account")}>
          <SheetRows list rows={[[P("country", "Country"), w(branch.country)], [getLabel("branchType", lang), branch.kind], [P("branch", "Branch"), branch.name], [P("branch_code", "Branch Code"), branch.code, false, true], [P("company_name", "Company Name"), branch.company],
            ...(shippingLine ? [[P("shipping_line", "Shipping line"), shippingLine] as SheetRow] : []), ...(countries.length ? [[P("linked_countries", "Linked countries"), countries.map(w).join(", ")] as SheetRow] : [])]} />
        </SheetPart>
      {show.customer ? <SheetPart color="#8a4208" icon={User} title={P("customer", "Customer / party information")} {...edit("customer")}>
          <SheetRows list rows={[[P("full_name", "Full Name"), customer?.customer_name], [P("father", "Father's Name"), customer?.father_name], [P("customer_id", "Customer ID"), customer?.person_code, false, true],
            [P("mobile", "Mobile"), customer?.mobile, false, true], [P("whatsapp", "WhatsApp"), customer?.whatsapp, false, true], [P("email", "Email"), customer?.email, false, true], [P("address", "Address"), customer?.address]]} />
        </SheetPart> : null}
      </div>
      <div className="row" style={n(2)}>
        <SheetPart color="#3d4f9e" icon={MapPin} title={P("address", "Address")} {...edit("contact")}>
          <SheetRows list rows={[[P("country", "Country"), w(address.country)], [s.t("state", "State / Province"), address.state], [s.t("city", "City"), address.city], [s.t("postal", "Postal code"), address.postal, false, true], [s.t("full_address", "Full address"), address.full]]} />
        </SheetPart>
        {table("#1f5f9c", Phone, s.t("contacts", "Contacts"), "contact", ["#", s.t("contact_type", "Type"), P("number", "Number")], filled.map((c, i) => [String(i + 1), w(c.type), ltr(c.value)]), s.t("no_contacts", "No contact is saved."))}
      </div>
      {show.companies ? table("#1f5f9c", Building2, P("companies", "Company information"), "linked", ["#", P("company_name", "Company Name"), P("code", "Code"), P("country", "Country")], companies.map((c, i) => [String(i + 1), name(c), ltr(c.code), w(c.country) || "—"]), s.t("no_companies", "No company is linked.")) : null}
      {show.banks ? table("#12703c", Landmark, P("banks", "Bank accounts"), "linked", ["#", P("bank_name", "Bank Name"), P("bank_account", "Account No."), P("branch", "Branch"), P("currency", "Currency")], banks.map((b, i) => [String(i + 1), name(b), ltr(b.accountNumber), b.branchName || "—", ltr(b.currency)]), s.t("no_banks", "No bank account is linked.")) : null}
      {show.warehouses ? table("#6b3fa0", Warehouse, P("warehouses", "Warehouses"), "linked", ["#", P("warehouse_name", "Warehouse Name"), P("code", "Code"), P("address", "Address")], warehouses.map((x, i) => [String(i + 1), name(x), ltr(x.code), x.address || "—"]), s.t("no_warehouses", "No warehouse is linked.")) : null}
    </div>
  );
}
