"use client";
import { DemoTopBar } from "@/components/design/demo-kit";
import { useEffect, useState } from "react";
import { translateHeader } from "@/lib/i18n/table-headers";
type Line = { id: string; debit: number|string|null; credit: number|string|null; currency: string|null; usd_rate?: number|string|null; usd_amount?: number|string|null; posting_rate?: number|null; posting_usd?: number|null; ledgers?: {name?:string;code?:string} };
type Entry = { id:string; entry_date:string; posted_at:string|null; voucher_no:string; source_module:string|null; source_reference_no:string|null; source_transaction_type:string|null; countries?:{name?:string}; city_branches?:{name?:string}; country_branches?:{name?:string}; roznamcha_lines:Line[] };
type Data = {entries:Entry[];canViewUsd:boolean;totalCount:number;pageSize:number};
const fmt=(v:unknown,d=2)=>v==null?"—":Number(v).toLocaleString("en-US",{minimumFractionDigits:d,maximumFractionDigits:d});
const csvCell=(v:unknown)=>{const s=v==null?"":String(v);return '"'+(typeof v==="string"&&/^[\s]*[=+\-@]/.test(s)?"'"+s:s).replace(/"/g,'""')+'"'};

export function PostedRoznamchaSpreadsheet({lang}:{lang:string}) {
  const t=(label:string)=>translateHeader(lang,label);
  const [from,setFrom]=useState(""),[to,setTo]=useState(""),[query,setQuery]=useState(""),[page,setPage]=useState(1),[refresh,setRefresh]=useState(0);
  const [state,setState]=useState<{data:Data|null;failed:boolean}>({data:null,failed:false});
  useEffect(()=>{
    const controller=new AbortController();setState({data:null,failed:false});
    const p=new URLSearchParams({postedSnapshot:"1",status:"posted",page:String(page),pageSize:"100",sortBy:"entry_date"});
    if(from)p.set("fromDate",from);if(to)p.set("toDate",to);if(query)p.set("q",query);
    void fetch("/api/erp/roznamcha/reports?"+p,{credentials:"include",cache:"no-store",signal:controller.signal}).then(async res=>{
      const js=await res.json();if(!res.ok||!js.ok||!Array.isArray(js.data?.entries))throw Error();
      if(!controller.signal.aborted)setState({data:js.data,failed:false});
    }).catch(()=>{if(!controller.signal.aborted)setState({data:null,failed:true})});
    return ()=>controller.abort();
  },[page,from,to,query,refresh]);
  const showUsd=state.data?.canViewUsd===true;
  const rows=(state.data?.entries||[]).flatMap(e=>e.roznamcha_lines.map(l=>({e,l})));
  const headers=["Posting Date","Posted At","Country","Branch","Voucher No.","Source","Bill No.","Account","Currency","Debit","Credit",
    ...(showUsd?["USD Rate","USD Equivalent","Saved USD","Status"]:[])];
  const values=({e,l}:{e:Entry;l:Line})=>[e.entry_date,e.posted_at,e.countries?.name,e.city_branches?.name||e.country_branches?.name,e.voucher_no,e.source_transaction_type||e.source_module,e.source_reference_no,l.ledgers?.code+" "+(l.ledgers?.name||""),l.currency,l.debit,l.credit,
    ...(showUsd?[l.posting_rate,l.posting_usd,l.usd_amount,l.posting_rate==null?t("Missing posting rate"):l.usd_amount==null||Math.abs(Number(l.usd_amount)-Number(l.posting_usd))>.005?t("Saved USD differs from posting rate"):t("Verified")]:[])];
  function download(){const text="\uFEFF"+[headers,...rows.map(values)].map(r=>r.map(csvCell).join(",")).join("\r\n");const url=URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download=`posted-roznamcha-page-${page}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
  const control="rounded-md border bg-background px-3 py-2 text-sm";
  return <section className="space-y-3 p-4 sm:p-6" dir={["ur","ar","fa","ps"].includes(lang)?"rtl":"ltr"}>
    <DemoTopBar title={t("All Posted Entries")} />
    <div className="flex flex-wrap items-end gap-3"><label className="flex flex-col gap-1 text-xs">{t("From Date")}<input className={control} type="date" value={from} onChange={e=>{setFrom(e.target.value);setPage(1)}}/></label><label className="flex flex-col gap-1 text-xs">{t("To Date")}<input className={control} type="date" value={to} onChange={e=>{setTo(e.target.value);setPage(1)}}/></label><label className="flex flex-col gap-1 text-xs">{t("Search")}<input className={control} value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}}/></label><button className={control} onClick={()=>setRefresh(x=>x+1)}>{t("Refresh")}</button><button className={control} disabled={!state.data} onClick={download}>{t("Export CSV (page)")}</button></div>
    {state.failed?<p role="alert">{t("Report unavailable")}</p>:!state.data?<p role="status">{t("Loading")}</p>:<>
      <div className="overflow-x-auto rounded border"><table className="w-full whitespace-nowrap text-sm"><thead className="bg-muted"><tr>{headers.map(h=><th key={h} className="border-b px-3 py-2 text-start">{t(h)}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.e.id+":"+r.l.id} className="border-b">{values(r).map((v,i)=><td className="px-3 py-2" key={i}>{i===9||i===10||showUsd&&(i===11||i===12||i===13)?fmt(v,i===11?6:2):v??"—"}</td>)}</tr>)}</tbody></table>{!rows.length&&<p className="p-3">{t("No records")}</p>}</div>
      <div className="flex justify-between"><span>{state.data.totalCount} {t("Records")}</span><div className="flex gap-2"><button className={control} disabled={page<=1} onClick={()=>setPage(x=>x-1)}>{t("Previous")}</button><span className="self-center">{page}/{Math.max(1,Math.ceil(state.data.totalCount/state.data.pageSize))}</span><button className={control} disabled={page*state.data.pageSize>=state.data.totalCount} onClick={()=>setPage(x=>x+1)}>{t("Next")}</button></div></div>
    </>}
  </section>
}
