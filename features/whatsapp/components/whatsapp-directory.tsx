"use client";

import { Fragment, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Download, Loader2 } from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { toCsv } from "@/lib/whatsapp/directory";
import { accountRowText, type AccountDirectoryRow } from "@/lib/whatsapp/account-directory";

type LinkKind = "whatsapp" | "call" | "email" | "text";

/** What a click opens: the ERP own WhatsApp inbox (chat with the number), a phone call, or the ERP own e-mail compose to that address. Sent from the signed-in user scoped account. */
export function contactHref(kind: LinkKind, value: string): string | null {
  if (kind === "email") return /^[^\s@]+@[^\s@]+$/.test(value) ? `/dashboard/messages/email?to=${encodeURIComponent(value)}` : null;
  const digits = value.replace(/\D/g, "");
  if (digits.length < 6) return null;
  if (kind === "whatsapp") return `/dashboard/messages/whatsapp?phone=${digits}`;
  if (kind === "call") return `tel:+${digits}`;
  return null;
}

/** Numbers and e-mails, one per line, always left-to-right so a "+" stays in front in Urdu / Arabic / Persian / Pashto. Each one is a link. */
function Lines({ values, kind }: { values: string[]; kind: LinkKind }) {
  if (!values.length) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="space-y-0.5">
      {values.map((v) => {
        const href = contactHref(kind, v);
        return href ? (
          <a
            key={v}
            href={href}
            dir="ltr"
            onClick={(e) => e.stopPropagation()}
            className="block whitespace-nowrap text-start text-primary hover:underline"
            title={v}
          >
            {v}
          </a>
        ) : (
          <div key={v} dir="ltr" className="whitespace-nowrap text-start" title={v}>{v}</div>
        );
      })}
    </div>
  );
}

/** Link type of each column, in header order. */
const LINK_KINDS: LinkKind[] = ["text", "whatsapp", "call", "email", "text", "whatsapp", "email", "text", "text", "text", "text", "text"];

export function WhatsAppDirectory() {
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const [rows, setRows] = useState<AccountDirectoryRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);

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
    tt("wa.dir_account_whatsapp", "Account WhatsApp"),
    tt("wa.dir_phone", "Phone"),
    tt("wa.dir_email", "Account email"),
    tt("wa.dir_owner", "Owner"),
    tt("wa.dir_owner_whatsapp", "Owner WhatsApp"),
    tt("wa.dir_owner_email", "Owner email"),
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
    [[r.accountNo, r.accountName].filter(Boolean).join(" · ")], r.accountWhatsapp, r.accountPhones, r.accountEmails,
    [r.ownerName], r.ownerWhatsapp, r.ownerEmails, [r.country], [r.mainBranch], [r.cityBranch], [r.locationFull], [r.category],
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
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="me-auto text-lg font-bold">
          {tt("nav.whatsapp_contacts", "WhatsApp Contacts")}
          {rows && <span className="ms-2 text-sm font-normal text-muted-foreground" dir="ltr">{shown.length}</span>}
        </h1>
        <input
          className="rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={tt("wa.dir_search", "Search name or number")}
        />
        <button type="button" onClick={download} disabled={!shown.length} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
          <Download className="h-4 w-4" />
          {tt("wa.dir_download", "Download Excel")}
        </button>
      </div>
      <p className="text-xs text-muted-foreground">{tt("wa.dir_hint", "Move the mouse over a cell, or click a row, to see everything about it.")}</p>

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
                return (
                  <Fragment key={r.id}>
                    <tr data-testid="wa-directory-row" onClick={() => setOpen(isOpen ? null : r.id)} className="cursor-pointer border-t border-border align-top hover:bg-muted/30">
                      <td className="px-1 py-2 text-muted-foreground">{isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}</td>
                      <td className="max-w-[220px] px-3 py-2 font-medium" title={cells(r)[0].join("")}>
                        {r.accountName ? <><div className="truncate">{r.accountName}</div><div className="text-[11px] text-muted-foreground" dir="ltr">{r.accountNo}</div></> : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-3 py-2"><Lines kind="whatsapp" values={r.accountWhatsapp} /></td>
                      <td className="px-3 py-2"><Lines kind="call" values={r.accountPhones} /></td>
                      <td className="max-w-[200px] px-3 py-2"><Lines kind="email" values={r.accountEmails} /></td>
                      <td className="max-w-[180px] truncate px-3 py-2" title={r.ownerName}>{r.ownerName || <span className="text-muted-foreground">—</span>}</td>
                      <td className="px-3 py-2"><Lines kind="whatsapp" values={r.ownerWhatsapp} /></td>
                      <td className="max-w-[200px] px-3 py-2"><Lines kind="email" values={r.ownerEmails} /></td>
                      <td className="whitespace-nowrap px-3 py-2">{r.country || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2">{r.mainBranch || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2">{r.cityBranch || "—"}</td>
                      <td className="max-w-[240px] px-3 py-2" title={r.locationFull}>
                        <div className="truncate">{r.locationShort || "—"}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">{r.category || "—"}</td>
                    </tr>
                    {isOpen && (
                      <tr data-testid="wa-directory-detail" className="bg-muted/20">
                        <td />
                        <td colSpan={header.length} className="px-3 py-3">
                          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                            {header.map((h, i) => (
                              <div key={h}>
                                <dt className="text-xs font-semibold text-muted-foreground">{h}</dt>
                                <dd className="break-words" dir="auto">{cells(r)[i].length ? (LINK_KINDS[i] === "text" ? cells(r)[i].map((v) => <div key={v}>{v}</div>) : <Lines kind={LINK_KINDS[i]} values={cells(r)[i]} />) : "—"}</dd>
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
    </div>
  );
}
