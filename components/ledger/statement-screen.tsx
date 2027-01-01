"use client";

/**
 * Screen parts of the ledger statement (owner, 31 Dec 2026): the head (customer, our logo with the dates, company of the account's branch
 * with DR / CR / Balance under it), the print window with every column on a switch, and the first page: the accounts as a full table.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckTable, TableSettings, useCheckTable } from "@/components/bill-check/check-table";
import { Group, PaperWindow, SwitchRow, useKept } from "@/components/design/paper-window";
import { GmailPagination } from "@/components/ui/gmail-pagination";
import { useGmailPage } from "@/components/ui/use-gmail-page";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { usdOf } from "@/lib/reports/ledger-list";
import type { AccountLedger } from "@/lib/reports/ledger-list";
import { dateText, DASH, mf, type Cell, type Column } from "@/lib/bill-check/sections";
import { CHECK_CSS, CHECK_PHONE_CSS } from "@/lib/bill-check/style";
import { balanceText, renderStatement, sideOf, statementColumns, statementParts, type StatementData } from "@/lib/reports/ledger-paper";
import { printStore } from "@/lib/store/print-store";

const INK = { DR: "#b01e16", CR: "#0d6b37", "": "#0f1b33" } as const;

const HeadLine = ({ k, v, ink, end }: { k: string; v: string; ink?: string; end?: boolean }) => (
  <div className={`grid gap-2.5 py-[1.5px] ${end ? "grid-cols-[auto_minmax(0,1fr)] border-b border-slate-200 py-[3px]" : "grid-cols-[96px_minmax(0,1fr)]"}`}><span className="text-[#45536b] dark:text-slate-300">{k}</span><b className={`min-w-0 font-semibold text-[#0f1b33] [overflow-wrap:anywhere] dark:text-white ${end ? "text-end text-[13px]" : ""}`} style={ink ? { color: ink } : undefined}><bdi>{v || DASH}</bdi></b></div>
);

export function StatementHead({ data: d, count }: { data: StatementData; count: number }) {
  const s = useErpScreen("stm"), a = d.account;
  return (
    <section dir={s.dir} data-testid="statement-head" className="grid items-start gap-x-7 gap-y-4 rounded-[10px] border border-[#c3cedd] border-t-[3px] border-t-[#1d4ed8] bg-white px-[18px] py-3 text-[12.5px] leading-[18px] text-[#0f1b33] dark:bg-slate-900 dark:text-white lg:grid-cols-[minmax(0,1fr)_210px_minmax(0,1fr)]">
      <div><h2 className="m-0 mb-1 text-base font-bold leading-[21px]"><bdi>{a.name}</bdi></h2>
        <HeadLine k={s.t("account_no", "Account No.")} v={a.code} /><HeadLine k={s.t("manual_no", "Manual No.")} v={a.manualNo} /><HeadLine k={s.t("account_type", "Account Type")} v={a.type} /><HeadLine k={s.t("branch", "Branch")} v={[a.branch, a.country].filter(Boolean).join(", ")} /><HeadLine k={s.t("currency", "Currency")} v={a.currency} /><HeadLine k={s.t("mobile", "Mobile")} v={a.mobile} /><HeadLine k={s.t("whatsapp", "WhatsApp")} v={a.whatsapp} /><HeadLine k={s.t("email", "Email")} v={a.email} /></div>
      <div className="order-first text-center lg:order-none">
        {/* eslint-disable-next-line @next/next/no-img-element -- the company's own logo, any host */}
        {d.company.logo ? <img src={d.company.logo} alt={d.company.name} className="mx-auto mb-1 max-h-[112px] max-w-[190px]" /> : null}
        <strong className="mb-1 block text-[15px] leading-5 text-[#1b2660] dark:text-indigo-200">{s.t("title", "Ledger Statement")}</strong>
        <span className="text-[#45536b] dark:text-slate-300">{s.t("entries", "Total entries")}: <b className="font-semibold text-[#0f1b33] dark:text-white">{count}</b></span></div>
      <div className="w-full lg:max-w-[340px] lg:justify-self-end"><h2 className="m-0 mb-1 text-base font-bold leading-[21px]"><bdi>{d.company.name || d.branch || DASH}</bdi></h2>
        <p className="m-0 text-[#33425c] dark:text-slate-200">{[d.branch, d.company.address, [d.company.phone, d.company.email].filter(Boolean).join(" · ")].filter((v) => v && v !== d.company.name).map((v) => <bdi key={v} className="block">{v}</bdi>)}</p>
        <div className="mt-1.5 border-t-2 border-[#1b2660]"><HeadLine end k={s.t("opening", "Opening")} v={balanceText(d.opening, d.creditNormal)} /><HeadLine end k={s.t("dr", "DR")} v={mf(d.debit)} ink={INK.DR} /><HeadLine end k={s.t("cr", "CR")} v={mf(d.credit)} ink={INK.CR} />
          <div className="-mx-2 rounded-md bg-[#eaf0fe] px-2 dark:[&_*]:!text-[#0f1b33]"><HeadLine end k={`${s.t("balance", "Balance")} ${a.currency}`} v={balanceText(d.closing, d.creditNormal)} ink={INK[sideOf(d.closing, d.creditNormal)]} /></div></div>
        <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 border-t border-slate-300 pt-1 text-[#45536b] dark:text-slate-300" data-testid="statement-period">{[[s.t("from", "From"), d.from], [s.t("to", "To"), d.to]].map(([k, v]) => <span key={k}>{k} <b className="whitespace-nowrap font-semibold text-[#0f1b33] dark:text-white"><bdi>{dateText(v, s.lang)}</bdi></b></span>)}</div></div>
    </section>
  );
}

type Kept = { off: Record<string, boolean>; z: number; landscape: boolean };
const FRESH: Kept = { off: {}, z: 1, landscape: true };

export function StatementPaper({ data, onClose }: { data: StatementData; onClose: () => void }) {
  const s = useErpScreen("stm"), [lang, setLang] = useState<string>(s.lang), [cfg, setCfg] = useKept<Kept>("erp_statement_paper", FRESH);
  const draw = useCallback((l: string, landscape: boolean) => renderStatement(data, l, { landscape, z: cfg.z, shows: (k) => !cfg.off[k] }), [data, cfg]);
  const html = useMemo(() => draw(lang, cfg.landscape), [draw, lang, cfg.landscape]), title = s.t("title", "Ledger Statement");
  const row = (key: string, label: string) => <SwitchRow key={key} label={label} on={!cfg.off[key]} onChange={() => setCfg({ ...cfg, off: { ...cfg.off, [key]: !cfg.off[key] } })} testId={`stm-sw-${key}`} />;
  const send = (start?: "pdf" | "whatsapp") => printStore.openPrint(html, `ledger-statement-${(data.account.code || data.account.name).replace(/[^\w.-]+/g, "_")}-${data.from}_${data.to}`, { lang, start, formKey: "ledger|statement", rebuild: ({ lang: l, orientation }) => draw(l, orientation === "landscape") });
  return (
    <PaperWindow title={title} sub={data.account.code} html={html} landscape={cfg.landscape} onLandscape={(v) => setCfg({ ...cfg, landscape: v })} zoom={cfg.z} onZoom={(z) => setCfg({ ...cfg, z })} lang={lang} onLang={setLang} onReset={() => setCfg(FRESH)} onSend={send} onClose={onClose} testId="stm">
      <Group title={s.t("on_paper", "What to print")}>{statementParts(s.lang).map((x) => row(x.key, x.label))}</Group>
      <Group title={s.t("columns", "Table columns")}>{statementColumns(s.lang, data.usd !== null).map((x) => row(`c_${x.key}`, x.label))}</Group>
      <p className="m-0 border-t border-[#d5ddec] px-3.5 py-2 text-xs text-slate-700">{s.t("sign_note", "The company signature and stamp are on every statement.")}</p>
    </PaperWindow>
  );
}

/** The accounts of the chosen country / branch, before one is opened. */
export function LedgerList({ rows, usd, rates, loading, onOpen, hidden = 0 }: { rows: AccountLedger[]; usd: boolean; rates: Record<string, number>; loading: boolean; onOpen: (value: string) => void; hidden?: number }) {
  const s = useErpScreen("stm");
  const columns = useMemo<Column[]>(() => [
    { key: "code", label: s.t("account_manual", "Account No. / Manual No."), w: 11 }, { key: "name", label: s.t("account_name", "Account Name"), w: 19 }, { key: "type", label: s.t("account_type", "Account Type"), w: 10 }, { key: "branch", label: s.t("branch_country", "Branch / Country"), w: 13 }, { key: "currency", label: s.t("currency", "Currency"), w: 7.5 },
    { key: "first", label: s.t("first_date", "Start date"), w: 9 }, { key: "last", label: s.t("last_date", "Last date"), w: 9 }, { key: "dr", label: s.t("dr", "DR"), w: 10, num: true }, { key: "cr", label: s.t("cr", "CR"), w: 10, num: true }, { key: "balance", label: s.t("balance", "Balance"), w: 11, num: true },
    ...(usd ? [{ key: "drUsd", label: s.t("dr_usd", "DR USD"), w: 9, num: true }, { key: "crUsd", label: s.t("cr_usd", "CR USD"), w: 9, num: true }, { key: "balanceUsd", label: s.t("balance_usd", "Balance USD"), w: 10, num: true }] : []),
  ], [s, usd]);
  const prefs = useCheckTable(`ledger-list:${usd ? "super" : "own"}`, columns), gp = useGmailPage(rows);
  const money = (v: number | null, ink?: string): Cell => [{ t: v === null ? DASH : mf(v), bold: true, color: ink }], bal = (v: number | null, creditNormal: boolean): Cell => { if (v === null) return [{ t: DASH }]; return [{ t: "", node: <b className="whitespace-nowrap" style={{ color: INK[sideOf(v, creditNormal)] }}>{balanceText(v, creditNormal)}</b> }]; };
  const body = gp.pageRows.map((r) => ({ id: r.value, cells: [
    [{ t: r.code || DASH, bold: true, open: true }, ...(r.manualNo ? [{ t: r.manualNo, muted: true }] : [])], [{ t: r.name, bold: true, open: true }], [{ t: r.type || DASH }], [{ t: r.branch || r.country || DASH, bold: true }, ...(r.branch && r.country ? [{ t: r.country, muted: true }] : [])], [{ t: r.currency }],
    [{ t: r.first || DASH, nowrap: true }], [{ t: r.last || DASH, nowrap: true }], money(r.debit), money(r.credit), bal(r.balance, r.creditNormal), ...(usd ? [money(usdOf(r.debit, r.currency, rates)), money(usdOf(r.credit, r.currency, rates)), bal(usdOf(r.balance, r.currency, rates), r.creditNormal)] : []),
  ] as Cell[] }));
  return (
    <section dir={s.dir} className="jbc space-y-2" data-testid="ledger-list">
      <style dangerouslySetInnerHTML={{ __html: CHECK_CSS + CHECK_PHONE_CSS }} />
      <div className="flex items-center gap-2.5"><h3 className="flex-1">{s.t("list_title", "Accounts")}<em>{rows.length}</em></h3>{hidden > 0 ? <span data-testid="ledger-list-hidden" className="text-xs font-semibold text-slate-500">{s.t("hidden_no_entries", "{n} accounts without entries are not listed — search the account to open it.").replace("{n}", String(hidden))}</span> : null}<TableSettings prefs={prefs} title={s.t("list_title", "Accounts")} /></div>
      <CheckTable prefs={prefs} head="#1b2f7a" rows={body} onOpen={(r) => onOpen(r.id!)} empty={loading ? s.t("loading", "Loading the accounts…") : s.t("list_none", "No account found.")} rowTestId="ledger-list-row" />
      {usd ? <p className="m-0 text-xs text-slate-700 dark:text-slate-200">{s.t("usd_note", "Dollar columns use the latest daily rate.")}</p> : null}
      {rows.length ? <div className="flex justify-end px-1"><GmailPagination total={rows.length} {...gp.pager} /></div> : null}
    </section>
  );
}

/** First and last entry, totals and manual number of each account, from the accounts report. */
export function useAccountFacts(enabled: boolean, lang: string) {
  const [facts, setFacts] = useState<Record<string, any> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetch(`/api/erp/accounting/reports/accounts/general?limit=2000&language=${lang}`, { credentials: "same-origin", cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (!live) return; const out: Record<string, any> = {}; for (const r of j?.data?.accounts ?? j?.data?.rows ?? []) { for (const k of [r.id, r.accountId, r.accountCode, r.rawAccountCode, r.journalCode, r.ledgerId]) if (k) out[String(k)] = r; } setFacts(out); })
      .catch(() => { if (live) setFacts({}); });
    return () => { live = false; };
  }, [enabled, lang]);
  return facts;
}
