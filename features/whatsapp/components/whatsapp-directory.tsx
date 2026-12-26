"use client";

import { Fragment, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Download, Loader2, BookUser } from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { toCsv, type DirectoryRow } from "@/lib/whatsapp/directory";
import { accountRowText, roleRecipientRows, type AccountDirectoryRow, type RoleWhatsAppGroup, type WhatsAppRole } from "@/lib/whatsapp/account-directory";

import { BroadcastDialog } from "./broadcast-dialog";
import { DemoTopBar, demoWhiteBtn } from "@/components/design/demo-kit";
type LinkKind = "whatsapp" | "call" | "email" | "text";

/** The address a click opens: WhatsApp chat, phone call or a new e-mail to that address. */
export function contactHref(kind: LinkKind, value: string, name?: string): string | null {
  if (kind === "email") return /^[^\s@]+@[^\s@]+$/.test(value) ? `mailto:${value}` : null;
  const digits = value.replace(/\D/g, "");
  if (digits.length < 6) return null;
  if (kind === "whatsapp") {
    if (digits.length < 7 || digits.length > 15) return null;
    const params = new URLSearchParams({ phone: digits });
    if (name?.trim()) params.set("name", name.trim().slice(0, 200));
    return `/dashboard/messages/whatsapp?${params.toString()}`;
  }
  if (kind === "call") return `tel:+${digits}`;
  return null;
}

/** Numbers and e-mails, one per line, always left-to-right so a "+" stays in front in Urdu / Arabic / Persian / Pashto. Each one is a link. */
function Lines({ values, kind, chatName, role }: { values: string[]; kind: LinkKind; chatName?: string; role?: WhatsAppRole }) {
  if (!values.length) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="space-y-0.5">
      {values.map((v, index) => {
        const href = contactHref(kind, v, chatName);
        return href ? (
          <a
            key={v}
            href={href}
            dir="ltr"
            onClick={(e) => e.stopPropagation()}
            className="block whitespace-nowrap text-start text-primary hover:underline"
            title={v}
          >
            {role ? <span className="me-2 text-xs font-semibold text-muted-foreground">{role}{index + 1}</span> : null}{v}
          </a>
        ) : (
          <div key={v} dir="ltr" className="whitespace-nowrap text-start" title={v}>{v}</div>
        );
      })}
    </div>
  );
}

/** Keep the name and account number together when starting a chat, as in the inbox account picker. */
export function directoryChatName(row: Pick<AccountDirectoryRow, "accountName" | "accountNo" | "ownerName">): string {
  const name = row.accountName || row.ownerName;
  return row.accountNo && name ? `${name} (${row.accountNo})` : name;
}

/** A name opens a chat only when there is exactly one eligible number; otherwise the user chooses a number. */
export function singleContactHref(numbers: string[], name?: string): string | null {
  const links = [...new Set(numbers.map((number) => contactHref("whatsapp", number, name)).filter((href): href is string => !!href))];
  return links.length === 1 ? links[0] : null;
}

/** Link type of each column, in header order. */
const LINK_KINDS: LinkKind[] = ["text", "whatsapp", "call", "email", "text", "whatsapp", "email", "text", "whatsapp", "text", "text", "text", "text", "text"];
const ROLE_BY_COLUMN: Partial<Record<number, WhatsAppRole>> = { 1: "E", 5: "O", 8: "C" };
const groupsOf = (r: AccountDirectoryRow): RoleWhatsAppGroup[] => [ { role: "E", numbers: r.accountWhatsapp }, { role: "O", numbers: r.ownerWhatsapp }, { role: "C", numbers: r.companyWhatsapp ?? [] } ];

export function WhatsAppDirectory() {
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const [rows, setRows] = useState<AccountDirectoryRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [bulkRows, setBulkRows] = useState<DirectoryRow[] | null>(null);

  useEffect(() => {
    let current = true;
    setFailed(false);
    fetch(`/api/erp/whatsapp/directory/accounts?lang=${lang}`)
      .then((r) => r.json())
      .then((res) => {
        if (!current) return;
        if (res?.ok) setRows(res.data.rows);
        else setFailed(true);
      })
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [lang]);

  const header = [
    tt("wa.dir_account", "Account"),
    `E · ${tt("wa.dir_account_whatsapp", "Account WhatsApp")}`,
    tt("wa.dir_phone", "Phone"),
    tt("wa.dir_email", "Account email"),
    tt("wa.dir_owner", "Owner"),
    `O · ${tt("wa.dir_owner_whatsapp", "Owner WhatsApp")}`,
    tt("wa.dir_owner_email", "Owner email"),
    tt("c360.pr_sec_company", "Company"),
    `C · ${tt("wa.ct_whatsapp", "WhatsApp")}`,
    tt("wa.dir_country", "Country"),
    tt("wa.dir_main_branch", "Main branch"),
    tt("wa.dir_city_branch", "City branch"),
    tt("wa.dir_location", "Location"),
    tt("wa.dir_category", "Category"),
  ];
  const needle = search.trim().toLowerCase();
  const shown = (rows ?? []).filter((r) => !needle || accountRowText(r).includes(needle));
  // One list per column; the detail panel and the Excel file show each value on its own line.
  const cells = (r: AccountDirectoryRow): string[][] => [
    [[r.accountName, r.accountNo].filter(Boolean).join(" · ")], r.accountWhatsapp, r.accountPhones, r.accountEmails,
    [r.ownerName], r.ownerWhatsapp, r.ownerEmails, [r.companyName], r.companyWhatsapp ?? [], [r.country], [r.mainBranch], [r.cityBranch], [r.locationFull], [r.category],
  ].map((values) => values.filter(Boolean));

  function download() {
    const url = URL.createObjectURL(new Blob([toCsv(header, shown.map((r) => cells(r).map((v) => v.join(", "))))], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "whatsapp-contacts.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-3 p-2">
      <DemoTopBar
        icon={<BookUser />}
        title={tt("nav.whatsapp_contacts", "WhatsApp Contacts")}
        chips={rows ? [<span key="n" dir="ltr">{shown.length}</span>] : undefined}
        search={search}
        onSearch={setSearch}
        searchPlaceholder={tt("wa.dir_search", "Search name or number")}
        below={<p className="m-0 text-xs font-medium text-indigo-100">{tt("wa.dir_hint", "Move the mouse over a cell, or click a row, to see everything about it.")}</p>}
      >
        <button type="button" onClick={download} disabled={!shown.length} className={demoWhiteBtn}>
          <Download className="h-3.5 w-3.5" />
          {tt("wa.dir_download", "Download Excel")}
        </button>
      </DemoTopBar>

      {failed && <p className="text-sm text-destructive">{tt("wa.dir_failed", "The list could not be loaded.")}</p>}
      {!rows && !failed && <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}

      {rows && (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm" data-testid="wa-directory-table">
            <thead className="bg-muted/50">
              <tr>
                <th className="w-6 px-1" />
                {header.map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 text-start font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const isOpen = open === r.id;
                const chatName = directoryChatName(r);
                const recipients = roleRecipientRows(groupsOf(r), chatName);
                const toggleRow = () => setOpen(isOpen ? null : r.id);
                const roleGroups = groupsOf(r).filter((g) => g.numbers.length);
                const roleTitle = (role: WhatsAppRole) => role === "E" ? tt("wa.dir_account", "Account") : role === "O" ? tt("wa.dir_owner", "Owner") : tt("c360.pr_sec_company", "Company");
                return (
                  <Fragment key={r.id}>
                    <tr data-testid="wa-directory-row" onClick={toggleRow} className="cursor-pointer border-t border-border align-top hover:bg-muted/30">
                      <td className="px-1 py-2 text-muted-foreground">{isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}</td>
                      <td className="max-w-[220px] px-3 py-2 font-medium" title={cells(r)[0].join("")}>
                        {r.accountName ? <>
                          <button type="button" data-testid="wa-directory-account-toggle" aria-expanded={isOpen} onClick={(e) => { e.stopPropagation(); toggleRow(); }} className="block break-words text-start text-primary hover:underline">{r.accountName}</button>
                          <div className="text-[11px] font-normal text-muted-foreground" dir="ltr">{r.accountNo}</div>
                          {recipients.length > 0 && <button type="button" aria-expanded={isOpen} onClick={(e) => { e.stopPropagation(); toggleRow(); }} className="mt-1 text-xs text-emerald-600 hover:underline">{tt("wa.ct_whatsapp", "WhatsApp")} ({recipients.length})</button>}
                        </> : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-3 py-2"><Lines kind="whatsapp" values={r.accountWhatsapp} chatName={chatName} role="E" /></td>
                      <td className="px-3 py-2"><Lines kind="call" values={r.accountPhones} /></td>
                      <td className="max-w-[200px] px-3 py-2"><Lines kind="email" values={r.accountEmails} /></td>
                      <td className="max-w-[180px] break-words px-3 py-2" title={r.ownerName}>{r.ownerName ? <button type="button" aria-expanded={isOpen} onClick={(e) => { e.stopPropagation(); toggleRow(); }} className="text-start text-primary hover:underline">{r.ownerName}</button> : <span className="text-muted-foreground">—</span>}{!r.accountName && recipients.length > 0 && <button type="button" onClick={(e) => { e.stopPropagation(); setBulkRows(recipients); }} className="block mt-1 text-xs text-emerald-600 hover:underline">{tt("wa.bc_title", "Send to many")} ({recipients.length})</button>}</td>
                      <td className="px-3 py-2"><Lines kind="whatsapp" values={r.ownerWhatsapp} chatName={chatName} role="O" /></td>
                      <td className="max-w-[200px] px-3 py-2"><Lines kind="email" values={r.ownerEmails} /></td>
                      <td className="max-w-[180px] break-words px-3 py-2">{r.companyName ? <button type="button" aria-expanded={isOpen} onClick={(e) => { e.stopPropagation(); toggleRow(); }} className="text-start text-primary hover:underline">{r.companyName}</button> : "—"}</td>
                      <td className="px-3 py-2"><Lines kind="whatsapp" values={r.companyWhatsapp ?? []} chatName={chatName} role="C" /></td>
                      <td className="whitespace-nowrap px-3 py-2">{r.country || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2">{r.mainBranch || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2">{r.cityBranch || "—"}</td>
                      <td className="max-w-[240px] px-3 py-2" title={r.locationFull}>
                        <div className="break-words">{r.locationShort || "—"}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">{r.category || "—"}</td>
                    </tr>
                    {isOpen && (
                      <tr data-testid="wa-directory-detail" className="bg-muted/20">
                        <td />
                        <td colSpan={header.length} className="px-3 py-3">
                          <div data-testid="wa-directory-role-choices" className="mb-4 max-w-4xl space-y-3 rounded-xl border border-border bg-card p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="font-semibold">{r.accountName || r.ownerName || r.companyName}</div>
                                {r.accountNo && <div className="text-[11px] font-normal text-muted-foreground" dir="ltr">{r.accountNo}</div>}
                              </div>
                              {recipients.length > 0 && <button type="button" onClick={() => setBulkRows(recipients)} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white">{tt("wa.bc_title", "Send to many")} ({recipients.length})</button>}
                            </div>
                            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                              {roleGroups.map((g) => (
                                <section key={g.role} className="rounded-lg border border-border p-3">
                                  <div className="mb-2 flex items-center justify-between gap-2">
                                    <h3 className="text-sm font-semibold">{g.role} · {roleTitle(g.role)}</h3>
                                    <span className="text-xs text-muted-foreground" dir="ltr">{g.numbers.length}</span>
                                  </div>
                                  <Lines kind="whatsapp" values={g.numbers} chatName={chatName} role={g.role} />
                                </section>
                              ))}
                            </div>
                            {!recipients.length && <p className="text-xs text-muted-foreground">{tt("wa.acc_none", "Nothing saved yet")}</p>}
                          </div>
                          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                            {header.map((h, i) => ROLE_BY_COLUMN[i] ? null : (
                              <div key={h}>
                                <dt className="text-xs font-semibold text-muted-foreground">{h}</dt>
                                <dd className="break-words" dir="auto">{cells(r)[i].length ? (LINK_KINDS[i] === "text" ? cells(r)[i].map((v) => <div key={v}>{v}</div>) : <Lines kind={LINK_KINDS[i]} values={cells(r)[i]} chatName={chatName} role={ROLE_BY_COLUMN[i]} />) : "—"}</dd>
                              </div>
                            ))}
                          </dl>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {bulkRows && <BroadcastDialog open recipientRows={bulkRows} onClose={() => setBulkRows(null)} onSent={() => {}} />}
    </div>
  );
}
