"use client";

/**
 * The accounts as one full-line table (owner, 31 Dec 2026), used by Account Setup and by the Account Master Registry. Every row fits the
 * page; Settings chooses the columns, their width and the text size. The branch column follows the role: Super Admin sees branch and
 * country, Country Admin the branch, a branch the user who made the account. Buttons and menus belong to the page.
 */
import React, { useMemo, type ReactNode } from "react";
import { Landmark, Mail, MessageCircle, Phone, Warehouse, Building2 } from "lucide-react";
import { CheckTable, TableSettings, useCheckTable } from "@/components/bill-check/check-table";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { translateValue } from "@/lib/i18n/table-values";
import { localizeName } from "@/lib/i18n/transliteration";
import { dateText, DASH, mf, type Cell, type Column } from "@/lib/bill-check/sections";
import { CHECK_CSS, CHECK_PHONE_CSS } from "@/lib/bill-check/style";

export type AccountsTableRow = {
  accountId: string; accountCode: string; accountName: string; manualReferenceNumber?: string | null; accountCategory?: string | null; subType?: string | null; currency?: string | null; status?: string | null; createdAt?: string | null;
  branchName?: string | null; mainBranchName?: string | null; cityBranchName?: string | null; branchCode?: string | null; countryName?: string | null; creatorName?: string | null; creatorCode?: string | null;
  companyName?: string | null; bankName?: string | null; warehouseName?: string | null; mobile?: string | null; whatsapp?: string | null; email?: string | null; contacts?: Array<{ type: string; value: string }> | null;
  addressCity?: string | null; addressState?: string | null; addressCountry?: string | null; fullAddress?: string | null; currentBalance?: number | null; firstEntryDate?: string | null; lastEntryDate?: string | null;
};
const real = (v: string | null | undefined) => (v && !/^[-—]+$/.test(v.trim()) ? v.trim() : "");
export const contactOf = (r: AccountsTableRow, saved: string | null | undefined, types: string[]) => real(saved) || real(r.contacts?.find((c) => types.includes(String(c.type).toLowerCase()))?.value);
const names = (v: string | null | undefined) => real(v).split(/\s*[;|]\s*/).filter(Boolean);

/** Call, WhatsApp and e-mail; grey when it is not saved. */
function Contacts({ r }: { r: AccountsTableRow }) {
  const s = useErpScreen("act"), phone = contactOf(r, r.mobile, ["mobile", "phone", "landline"]), wa = contactOf(r, r.whatsapp, ["whatsapp"]), mail = contactOf(r, r.email, ["email"]);
  const one = (v: string, href: string, label: string, icon: ReactNode, ink: string) => {
    const cls = "grid h-[25px] w-[25px] shrink-0 place-items-center rounded-full border border-[#8fa0b8] bg-white";
    return v ? <a href={href} target={href.startsWith("https") ? "_blank" : undefined} rel="noreferrer" title={`${label}: ${v}`} aria-label={`${label} ${v}`} className={`${cls} hover:bg-indigo-50`} style={{ color: ink }} onClick={(e) => e.stopPropagation()}>{icon}</a>
      : <span title={`${label}: ${s.t("not_saved", "not saved")}`} className={`${cls} opacity-40`}>{icon}</span>;
  };
  return <span className="flex flex-wrap gap-1">{one(phone, `tel:${phone.replace(/[^\d+]/g, "")}`, s.t("mobile", "Mobile"), <Phone className="h-3.5 w-3.5" aria-hidden />, "#1d4ed8")}{one(wa, `https://wa.me/${wa.replace(/\D/g, "")}`, s.t("whatsapp", "WhatsApp"), <MessageCircle className="h-3.5 w-3.5" aria-hidden />, "#0b6b3a")}{one(mail, `mailto:${mail}`, s.t("email", "Email"), <Mail className="h-3.5 w-3.5" aria-hidden />, "#7a3b0a")}</span>;
}

export function AccountsTable({ kind, role, rows, total, title, loading, empty, tools, onOpen, actions, number, testId }: {
  kind: "setup" | "registry"; role: "super" | "country" | "branch"; /** the rows of this page */ rows: AccountsTableRow[]; total: number; title: string; loading: boolean; empty: string;
  /** buttons beside Settings */ tools?: ReactNode; onOpen: (r: AccountsTableRow) => void; actions: (r: AccountsTableRow) => ReactNode; /** the page's own account number with its serials */ number?: (r: AccountsTableRow) => ReactNode; testId?: string;
}) {
  const s = useErpScreen("act"), v = (x: string | null | undefined) => (real(x) ? translateValue(s.lang, real(x)) : ""), registry = kind === "registry";
  const place = role === "super" ? s.t("branch_country", "Branch / Country") : role === "country" ? s.t("branch", "Branch") : s.t("user", "User");
  const columns = useMemo<Column[]>(() => [
    { key: "code", label: registry ? s.t("no_manual", "Account No. / Manual No.") : s.t("account_no", "Account No."), w: registry ? 12 : 10 }, ...(registry ? [] : [{ key: "manual", label: s.t("manual_no", "Manual Account No."), w: 10.5 }]),
    { key: "name", label: s.t("name", "Account Name"), w: 21 }, { key: "type", label: registry ? s.t("category", "Category") : s.t("type", "Account Type"), w: 13 }, { key: "place", label: place, w: 14.5 },
    { key: "company", label: s.t("company", "Company"), w: 8, off: !registry }, { key: "bank", label: s.t("bank", "Bank"), w: 8, off: !registry }, { key: "warehouse", label: s.t("warehouse", "Warehouse"), w: 9.5, off: !registry },
    { key: "currency", label: s.t("currency", "Currency"), w: 7.5 }, { key: "created", label: s.t("created", "Created date"), w: 9.5, off: registry }, { key: "contacts", label: s.t("contacts", "Contacts"), w: 9.5 }, { key: "status", label: s.t("status", "Status"), w: 7.5 },
    { key: "balance", label: s.t("balance", "Balance"), w: 11, num: true, off: true }, { key: "first", label: s.t("first", "Start date"), w: 9, off: true }, { key: "last", label: s.t("last", "Last entry"), w: 9, off: true }, { key: "location", label: s.t("location", "Location"), w: 13, off: true },
  ], [s, registry, place]);
  const prefs = useCheckTable(`accounts:${kind}:${role}`, columns);
  const yes = (list: string[], icon: ReactNode): Cell => list.length ? [{ t: "", node: <span title={list.join(", ")} className="inline-flex items-center gap-1 rounded-md bg-[#dcf5e6] px-2 py-px font-semibold text-[#0d5132]">{icon}{s.t("yes", "Yes")} <b>{list.length}</b></span> }] : [{ t: "", node: <span className="rounded-md bg-slate-100 px-2 py-px font-semibold text-slate-600">{s.t("no", "No")}</span> }];
  const icon = "h-3 w-3";
  const body = rows.map((r) => {
    const active = (r.status || "active").toLowerCase() === "active", waiting = (r.status || "").toLowerCase() === "pending_approval", branch = real(r.branchName) || real(r.cityBranchName) || real(r.mainBranchName), bal = Number(r.currentBalance) || 0;
    const cells: Record<string, Cell> = {
      code: number ? [{ t: "", node: number(r) }, ...(registry && real(r.manualReferenceNumber) ? [{ t: real(r.manualReferenceNumber), muted: true }] : [])] : [{ t: r.accountCode, bold: true, open: true }, ...(registry && real(r.manualReferenceNumber) ? [{ t: real(r.manualReferenceNumber), muted: true }] : [])],
      manual: [{ t: real(r.manualReferenceNumber) || DASH }], name: [{ t: localizeName(r.accountName, s.lang), open: true }],
      type: registry ? [{ t: v(r.accountCategory) || DASH, tone: "blue" }, ...(real(r.subType) ? [{ t: v(r.subType), muted: true }] : [])] : [{ t: v(r.subType || r.accountCategory) || DASH, tone: "blue" }, ...(real(r.accountCategory) ? [{ t: v(r.accountCategory), muted: true }] : [])],
      place: role === "branch" ? [{ t: real(r.creatorName) || DASH, bold: true }, ...(real(r.creatorCode) ? [{ t: real(r.creatorCode), muted: true }] : [])] : [{ t: localizeName(branch, s.lang) || DASH, bold: true, title: [branch, real(r.mainBranchName), v(r.countryName)].filter(Boolean).join(" · ") }, ...(role === "super" ? (real(r.countryName) ? [{ t: v(r.countryName), muted: true }] : []) : real(r.branchCode) ? [{ t: real(r.branchCode), muted: true }] : [])],
      company: yes(names(r.companyName), <Building2 className={icon} aria-hidden />), bank: yes(names(r.bankName), <Landmark className={icon} aria-hidden />), warehouse: yes(names(r.warehouseName), <Warehouse className={icon} aria-hidden />),
      currency: [{ t: real(r.currency) || DASH, bold: true }], created: [{ t: r.createdAt ? dateText(r.createdAt.slice(0, 10), s.lang) : DASH, nowrap: true }], contacts: [{ t: "", node: <Contacts r={r} /> }], status: [{ t: active ? s.t("active", "Active") : waiting ? s.t("waiting", "To accept") : s.t("inactive", "Inactive"), tone: active ? "green" : "red" }],
      balance: [{ t: `${mf(Math.abs(bal))} ${bal > 0 ? "DR" : bal < 0 ? "CR" : ""}`.trim(), bold: true, color: bal > 0 ? "#b01e16" : bal < 0 ? "#0d6b37" : undefined }], first: [{ t: r.firstEntryDate || DASH, nowrap: true }], last: [{ t: r.lastEntryDate || DASH, nowrap: true }],
      location: [{ t: [r.addressCity, r.addressState, r.addressCountry].map((x) => real(x)).filter(Boolean).join(", ") || DASH, title: real(r.fullAddress) }],
    };
    return { id: r.accountId, bg: waiting ? "#fbd5d2" : undefined, cells: columns.map((c) => cells[c.key]) };
  });
  const byId = new Map(rows.map((r) => [r.accountId, r]));
  return (
    <section dir={s.dir} className="jbc space-y-2">
      <style dangerouslySetInnerHTML={{ __html: CHECK_CSS + CHECK_PHONE_CSS }} />
      <div className="flex flex-wrap items-center gap-2.5"><h3 className="flex-1">{title}<em>{total}</em></h3>{tools}<TableSettings prefs={prefs} title={title} testId="accounts-table-settings" /></div>
      <CheckTable prefs={prefs} head="#1b2f7a" rows={body} testId={testId} empty={loading ? s.t("loading", "Loading the accounts…") : empty} onOpen={(r) => { const x = byId.get(r.id!); if (x) onOpen(x); }} actions={(r) => { const x = byId.get(r.id!); return x ? actions(x) : null; }} />
    </section>
  );
}
