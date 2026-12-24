"use client";
import { useMemo, useState } from "react";
import { translateHeader } from "@/lib/i18n/table-headers";
import { usePostedPaymentRegister } from "@/lib/journal/use-posted-payment-register";
import { postedSummary, type PaymentArea, type PaymentSource } from "@/lib/journal/posted-payment-summary";

const fmt = (n: number | null | undefined, decimals = 2) => n == null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
const money = (n: number | null | undefined, c: string) => n == null ? "—" : `${fmt(n)} ${c}`;
// Spreadsheet-safe: do not execute user-supplied references/account labels as formulas.
const cell = (v: unknown) => {
  const raw = v == null ? "" : String(v);
  const safe = typeof v === "string" && /^[\s]*[=+\-@]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replace(/"/g, '""') + '"';
};

export function PostedPaymentSpreadsheet({ lang, initialArea, initialSource }: { lang: string; initialArea: PaymentArea; initialSource: PaymentSource }) {
  const t = (label: string) => translateHeader(lang, label);
  const options = [
    { value: "purchase:booking", label: t("Purchase Booking") }, { value: "sales:booking", label: t("Sales Booking") },
    { value: "purchase:local", label: t("Local Purchase") }, { value: "sales:local", label: t("Local Sales") },
  ] as const;
  const [option, setOption] = useState<`${PaymentArea}:${PaymentSource}`>(`${initialArea}:${initialSource}`);
  const [area, source] = option.split(":") as [PaymentArea, PaymentSource];
  const [refresh, setRefresh] = useState(0);
  const register = usePostedPaymentRegister(area, source, refresh, lang);
  const [country, setCountry] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [reviewOnly, setReviewOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);
  const showUsd = register.data?.showUsd === true;
  const all = register.data?.rows ?? [];
  const countries = [...new Set(all.map(r => r.country))].sort();
  const rows = useMemo(() => all.filter(r => (!country || r.country === country) &&
    (!from || !r.postingDate || r.postingDate >= from) && (!to || !r.postingDate || r.postingDate <= to) &&
    (!reviewOnly || r.issues.length > 0) && (!search || [r.billNo,r.country,r.branch,r.countryDisplay,r.branchDisplay,r.voucherNo].join(" ").toLowerCase().includes(search.toLowerCase()))), [all,country,from,to,reviewOnly,search]);
  const summary = postedSummary(rows, showUsd);
  const pageSize=50, pageCount = Math.max(1,Math.ceil(rows.length/pageSize)), index=Math.min(page,pageCount-1);
  const paidLabel = area === "purchase" ? "Paid Amount" : "Received Amount";
  const heads = ["Bill No.","Country","Branch","Posting Date","Voucher No.","Original Amount","Final Amount",
    ...(showUsd ? ["DR Rate","CR Rate","USD Equivalent"] : []),paidLabel,"Remaining Balance","Status"];
  function download() {
    if (!register.data) return;
    const header = ["Bill No.","Country","Branch","Posting Date","Voucher No.","Original Currency","Original Amount","Final Currency","Final Amount",
      ...(showUsd ? ["DR Rate","CR Rate","Rate ID","Rate Effective From","Saved USD","USD Equivalent","Paid (bill-date USD)","Remaining (bill-date USD)"] : []), paidLabel,"Remaining Balance","Status"];
    const data = rows.map(r => {
      const b = r.vouchers.find(v=>v.role==="bill");
      return [r.billNo,r.countryDisplay??r.country,r.branchDisplay??r.branch,r.postingDate,r.voucherNo,r.originalCurrency,r.originalTotal,r.currency,r.total,
        ...(showUsd ? [b?.debitRate,b?.creditRate,b?.rateId,b?.rateEffectiveFrom,b?.savedUsd,r.totalUsd,r.paidUsd,r.dueUsd] : []),
        r.paid,r.due,r.issues.join("; ") || "Verified"];
    });
    const paymentHeader = ["Bill No.","Payment Type","Voucher No.","Posting Date","Final Currency","Payment Amount","Applied Amount",
      ...(showUsd ? ["DR Rate","CR Rate","Payment-date USD","Rate ID","Rate Effective From","Saved USD"] : [])];
    const paymentData = rows.flatMap(r => r.payments.map(p => [r.billNo,p.kind,p.voucherNo,p.date,r.currency,p.local,p.appliedLocal,
      ...(showUsd ? [p.debitRate,p.creditRate,p.usd,p.rateId,p.rateEffectiveFrom,p.savedUsd] : [])]));
    const csv = "\uFEFF" + [header,...data,[],paymentHeader,...paymentData].map(r=>r.map(cell).join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a"); a.href=url; a.download=`posted-payment-${area}-${source}.csv`; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const direction = ["ur","ar","fa","ps"].includes(lang) ? "rtl":"ltr";
  const control = "rounded-md border bg-background px-3 py-2 text-sm";
  return <main dir={direction} className="space-y-4 p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-semibold">{t("Posting Spreadsheet")}</h1>
      <div className="flex gap-2">
        <button className={control} onClick={()=>setRefresh(v=>v+1)}>{t("Refresh")}</button>
        <button className={control} disabled={!register.data} onClick={download}>{t("Export CSV")}</button>
      </div>
    </div>
    <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-3">
      <label className="flex flex-col gap-1 text-xs">{t("Payment Option")}<select className={control} value={option} onChange={e=>{setOption(e.target.value as typeof option);setCountry("");setPage(0);setExpanded(null)}}>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
      <label className="flex flex-col gap-1 text-xs">{t("Country")}<select className={control} value={country} onChange={e=>{setCountry(e.target.value);setPage(0)}}><option value="">{t("All Countries")}</option>{countries.map(c=><option key={c} value={c}>{all.find(row=>row.country===c)?.countryDisplay ?? c}</option>)}</select></label>
      <label className="flex flex-col gap-1 text-xs">{t("From Date")}<input type="date" className={control} value={from} onChange={e=>{setFrom(e.target.value);setPage(0)}}/></label>
      <label className="flex flex-col gap-1 text-xs">{t("To Date")}<input type="date" className={control} value={to} onChange={e=>{setTo(e.target.value);setPage(0)}}/></label>
      <label className="flex flex-col gap-1 text-xs">{t("Search")}<input className={control} value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}} placeholder={t("Bill No.")}/></label>
      <label className="flex items-center gap-2 py-2 text-sm"><input type="checkbox" checked={reviewOnly} onChange={e=>{setReviewOnly(e.target.checked);setPage(0)}}/>{t("Requires review")}</label>
    </div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {[[area==="purchase"?"Total Purchase":"Total Sales",summary.total],[paidLabel,summary.paid],["Remaining Balance",summary.due]].map(([label,value],i)=><section key={i} className="rounded-lg border bg-card p-4"><p className="text-xs text-muted-foreground">{t(String(label))}</p><strong dir="ltr" className="mt-2 block text-xl tabular-nums">{register.data&&summary.currency?money(value as number|null,summary.currency):"—"}</strong></section>)}
    </div>
    {register.failed ? <p role="alert" className="rounded border border-red-300 p-3 text-red-700">{t("Report unavailable")}</p> : !register.data ? <p role="status">{t("Loading")}</p> : <>
      {summary.issues>0 && <p role="status" className="text-amber-700 dark:text-amber-300">{summary.issues} {t("Requires review")} — {t("Unknown amounts are not included as zero")}</p>}
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full whitespace-nowrap text-sm">
          <thead className="bg-muted"><tr>{heads.map(h=><th className="border-b px-3 py-2 text-start" key={h}>{t(h)}</th>)}</tr></thead>
          <tbody>{rows.slice(index*pageSize,(index+1)*pageSize).map(r=>{
            const b=r.vouchers.find(v=>v.role==="bill");
            return <Row key={r.id} expanded={expanded===r.id} toggle={()=>setExpanded(expanded===r.id?null:r.id)} values={[
              r.billNo,r.countryDisplay??r.country,r.branchDisplay??r.branch,r.postingDate??"—",r.voucherNo??"—",money(r.originalTotal,r.originalCurrency),money(r.total,r.currency),
              ...(showUsd?[fmt(r.currency==="USD"?1:b?.debitRate,6),fmt(r.currency==="USD"?1:b?.creditRate,6),(money(r.totalUsd,"USD") + (b?.rateSource === "saved" ? " · " + t("Saved USD") : ""))]:[]),
              showUsd?money(r.paidUsd,"USD"):money(r.paid,r.currency),showUsd?money(r.dueUsd,"USD"):money(r.due,r.currency),
              r.issues.length?r.issues.map(t).join("; "):t("Verified")
            ]}>
              <div className="space-y-1 p-3">
                <div className="font-medium">{t("Payment History")}</div>
                {r.payments.length ? r.payments.map(p=><div key={p.id} className="flex flex-wrap gap-x-4 gap-y-1 border-t py-2">
                  <span>{t("Voucher No.")}: {p.voucherNo??"—"}</span><span>{t("Posting Date")}: {p.date??"—"}</span>
                  <span>{t(p.kind)}: {money(p.local,r.currency)}</span><span>{t("Applied Amount")}: {money(p.appliedLocal,r.currency)}</span>
                  {showUsd&&<><span>{t("DR Rate")}: {fmt(r.currency==="USD"?1:p.debitRate,6)}</span><span>{t("CR Rate")}: {fmt(r.currency==="USD"?1:p.creditRate,6)}</span><span>{t("Payment-date USD")}: {money(p.usd,"USD")}{p.rateSource === "saved" ? " · " + t("Saved USD") : ""}</span></>}
                </div>):<p>{r.paid===0?t("No posted payments"):t("Requires review")}</p>}
                {showUsd&&b&&<div className="text-xs text-muted-foreground">{t("Rate Effective From")}: {b.rateEffectiveFrom??"—"} · {t("Posted At")}: {b.postedAt??"—"} · {t("Saved USD")}: {money(b.savedUsd,"USD")}</div>}
              </div>
            </Row>;
          })}</tbody>
        </table>
        {!rows.length&&<p className="p-4 text-sm">{t("No records")}</p>}
      </div>
      <div className="flex items-center justify-between"><span>{rows.length} {t("Records")}</span><div className="flex gap-2"><button className={control} disabled={index===0} onClick={()=>setPage(index-1)}>{t("Previous")}</button><span className="self-center">{index+1}/{pageCount}</span><button className={control} disabled={index>=pageCount-1} onClick={()=>setPage(index+1)}>{t("Next")}</button></div></div>
    </>}
  </main>;
}
function Row({ values, expanded, toggle, children }: { values: string[]; expanded: boolean; toggle: () => void; children: React.ReactNode }) {
  return <><tr className="border-b">{values.map((v,i)=><td key={i} className="px-3 py-2">{i===0?<button aria-expanded={expanded} className="font-semibold text-primary underline" onClick={toggle}>{v}</button>:v}</td>)}</tr>{expanded&&<tr className="bg-muted/30"><td colSpan={values.length}>{children}</td></tr>}</>;
}
