"use client";

import { useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { toCsv, type DirectoryRow } from "@/lib/whatsapp/directory";

export function WhatsAppDirectory() {
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const [rows, setRows] = useState<DirectoryRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    let current = true;
    setFailed(false);
    fetch(`/api/erp/whatsapp/directory?lang=${lang}`)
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
    tt("wa.dir_number", "WhatsApp number"),
    tt("wa.dir_name", "Name"),
    tt("wa.dir_country", "Country"),
    tt("wa.dir_branch", "Branch"),
  ];
  const needle = search.trim().toLowerCase();
  const shown = (rows ?? []).filter((r) => !needle || [...r.numbers, ...r.names, ...r.countries, ...r.branches].join(" ").toLowerCase().includes(needle));
  const cells = (r: DirectoryRow) => [r.numbers.join(", "), r.names.join(", "), r.countries.join(", "), r.branches.join(", ")];

  function download() {
    const url = URL.createObjectURL(new Blob([toCsv(header, shown.map(cells))], { type: "text/csv;charset=utf-8" }));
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

      {failed && <p className="text-sm text-destructive">{tt("wa.dir_failed", "The list could not be loaded.")}</p>}
      {!rows && !failed && <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}

      {rows && (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>{header.map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 text-start font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.numbers[0]} className="border-t border-border align-top">
                  <td className="whitespace-nowrap px-3 py-2 font-medium">
                    <div>{r.numbers.map((n) => <div key={n} dir="ltr">{n}</div>)}</div>
                  </td>
                  <td className="px-3 py-2"><div>{r.names.map((n) => <div key={n}>{n}</div>)}</div></td>
                  <td className="px-3 py-2">{r.countries.join(", ")}</td>
                  <td className="px-3 py-2">{r.branches.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
