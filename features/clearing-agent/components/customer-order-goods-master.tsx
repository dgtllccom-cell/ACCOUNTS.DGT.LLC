"use client";

import { useMemo, useState, type FormEvent } from "react";
import { OptionMasterSelect } from "@/components/ui/option-master-select";
import { SearchSelect } from "@/components/ui/search-select";
import type { CustomerOrderGoodsItem } from "@/features/clearing-agent/components/customer-order-management-view";
import { apiPost } from "@/lib/api/client";
import { t } from "@/lib/i18n/ui";

type Row = Record<string, any>;
type Field = keyof CustomerOrderGoodsItem;
type Detail = "size" | "brand" | "variety";
const box = "h-10 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white";
/** The name as it is kept in the master; the list itself may show it in the user's language. */
const kept = (v: Row, key: Detail) => String(v[`${key}_original`] ?? v[key] ?? "").trim();

/**
 * The goods of a customer order from the ERP's own masters, as in Purchase Booking: goods, HS code and origin from Goods Management, size,
 * brand and variety from that goods' variations, quality and quantity name from Option Masters. "+ New" saves into the same master.
 */
export function CustomerOrderGoodsMaster({ lang, goods, countries, item, onField, onNewGoods, onNewVariation }: {
  lang: string; goods: Row[]; countries: Array<{ id: string; name: string }>; item: CustomerOrderGoodsItem;
  onField: (field: Field, value: string) => void; onNewGoods: (row: Row) => void; onNewVariation: (goodsId: string, row: Row) => void;
}) {
  const tt = (key: string, fallback: string) => t(lang as never, `com.${key}`, fallback);
  const [adding, setAdding] = useState<"" | "goods" | Detail>("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [origin, setOrigin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = goods.find((g) => g.id === item.goodsId);
  const variations: Row[] = useMemo(() => current?.variations ?? [], [current]);
  const list = (key: Detail) => { const out = new Map<string, string>(); for (const v of variations) if (kept(v, key)) out.set(kept(v, key), String(v[key] || kept(v, key)));
    // Goods Management also keeps sizes, brands and varieties that are not combined into a variation yet
    for (const x of (current?.[`master_${key === "variety" ? "varietie" : key}s`] ?? []) as unknown[]) { const s = String(x ?? "").trim(); if (s && !out.has(s)) out.set(s, s); }
    return out; };
  const open = (what: typeof adding, text = "") => { setAdding(what); setName(text); setCode(""); setOrigin(""); setError(""); };

  const pickGoods = (id: string, from: Row[] = goods) => {
    const g = from.find((x) => x.id === id);
    onField("goodsId", id); onField("goodsName", g?.goods_name_original || g?.goods_name || ""); onField("goodsChsCode", g?.chs_code || "");
    onField("originCountry", countries.find((c) => c.id === g?.origin_country_id)?.name || "");
    for (const f of ["size", "brandQuality", "goodsVariationLabel", "goodsVariationId"] as Field[]) onField(f, "");
  };
  /** The variation id goes with the size, brand and variety chosen together. */
  const pickDetail = (key: Detail, value: string) => {
    onField(({ size: "size", brand: "brandQuality", variety: "goodsVariationLabel" } as const)[key], value);
    const want = { size: item.size || "", brand: item.brandQuality || "", variety: item.goodsVariationLabel || "", [key]: value };
    onField("goodsVariationId", variations.find((v) => kept(v, "size") === want.size && kept(v, "brand") === want.brand && kept(v, "variety") === want.variety)?.id || "");
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const text = name.trim();
    if (!text) return;
    setBusy(true); setError("");
    try {
      if (adding === "goods") {
        const made = await apiPost<any>("/api/erp/goods", { goodsName: text, chsCode: code.trim() || null, originCountryId: origin || null });
        const row: Row = { id: made?.goodsId ?? made?.id ?? made?.goods?.id, goods_name: text, chs_code: code.trim(), origin_country_id: origin || null, variations: [] };
        if (!row.id) throw new Error(tt("err_new_goods", "The goods could not be saved."));
        onNewGoods(row); pickGoods(row.id, [...goods, row]);
      } else if (adding && current) {
        const v = { size: item.size || "STANDARD", brand: item.brandQuality || "STANDARD", variety: item.goodsVariationLabel || null, [adding]: text } as Row;
        const made = await apiPost<any>("/api/erp/goods/variations", { goodsId: current.id, ...v });
        onNewVariation(current.id, { id: made?.variationId, ...v });
        onField(({ size: "size", brand: "brandQuality", variety: "goodsVariationLabel" } as const)[adding], text);
        if (!item.size) onField("size", String(v.size)); if (!item.brandQuality) onField("brandQuality", String(v.brand));
        onField("goodsVariationId", made?.variationId || "");
      }
      open("");
    } catch (err: any) { setError(err?.message || tt("err_new_goods", "The goods could not be saved.")); } finally { setBusy(false); }
  };

  const detail = (key: Detail, label: string, value: string) => (
    <SearchSelect label={label} value={value} disabled={!current} placeholder={current ? tt("pick_from_master", "Select from the master...") : tt("goods_first", "Choose the goods first")}
      options={[...new Map([...list(key), ...(value ? [[value, list(key).get(value) ?? value] as [string, string]] : [])])].map(([v, l]) => ({ value: v, label: l }))}
      createButtonPlacement="inside" createLabel={tt("new_plain", "+ New")} onCreateNew={() => open(key)} onCreateWithSearch={async (q: string) => open(key, q)} onValueChange={(v) => pickDetail(key, v)} />
  );
  const what = { goods: tt("goods_name", "Goods Name"), size: tt("goods_size_dim", "Size / Dimension"), brand: tt("goods_brand_quality", "Brand / Quality"), variety: tt("goods_variety", "Variety") };
  return (
    <>
      <div className="sm:col-span-2" data-testid="goods-master">
        <SearchSelect label={`${tt("goods_name", "Goods Name")} *`} value={item.goodsId || ""} placeholder={item.goodsName || tt("select_search_goods_ph", "Select or search goods from master...")}
          options={goods.map((g) => ({ value: g.id, label: String(g.goods_name || g.name || ""), code: g.chs_code || undefined, keywords: [g.goods_name, g.goods_name_original, g.chs_code, g.category].filter(Boolean).join(" ") }))}
          createButtonPlacement="inside" createLabel={tt("new_plain", "+ New")} onCreateNew={() => open("goods")} onCreateWithSearch={async (q: string) => open("goods", q)}
          onValueChange={(id) => pickGoods(id)} searchPlaceholder={tt("search_goods_ph", "Search goods...")} emptyLabel={tt("no_goods_in_master", "No goods found in master")} />
      </div>
      {adding && (
        <form onSubmit={save} data-testid="goods-new" className="grid grid-cols-1 gap-2 rounded-xl border border-blue-300 bg-blue-50 p-3 sm:col-span-2 sm:grid-cols-2 dark:border-blue-800 dark:bg-blue-950/40">
          <label className="text-[11px] font-bold sm:col-span-2">{what[adding]} *<input autoFocus value={name} onChange={(e) => setName(e.target.value)} className={`${box} mt-1`} /></label>
          {adding === "goods" && <><label className="text-[11px] font-bold">{tt("chs_code", "CHS / HS Code")}<input dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} className={`${box} mt-1`} /></label>
            <label className="text-[11px] font-bold">{tt("origin_country", "Origin Country")}<select value={origin} onChange={(e) => setOrigin(e.target.value)} className={`${box} mt-1`}><option value="">{tt("select_origin_country", "Select Origin")}</option>{countries.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label></>}
          {error && <p role="alert" className="m-0 text-xs font-bold text-rose-700 sm:col-span-2 dark:text-rose-300">{error}</p>}
          <div className="flex gap-2 sm:col-span-2"><button type="submit" disabled={busy || !name.trim()} className="h-9 rounded-lg bg-blue-700 px-3 text-xs font-bold text-white disabled:opacity-50">{tt("save_in_master", "Save in master")}</button><button type="button" onClick={() => open("")} className="h-9 rounded-lg border border-slate-300 px-3 text-xs font-bold dark:border-slate-700">{tt("cancel", "Cancel")}</button></div>
        </form>
      )}
      <div><span className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">{tt("chs_code", "CHS / HS Code")}</span><output dir="ltr" className={`${box} flex items-center bg-slate-100 dark:bg-slate-900`}>{item.goodsChsCode || "—"}</output></div>
      <SearchSelect label={tt("origin_country", "Origin Country")} value={item.originCountry || ""} placeholder={tt("select_origin_country", "Select Origin")} options={countries.map((c) => ({ value: c.name, label: c.name }))} onValueChange={(v) => onField("originCountry", v)} />
      {detail("size", what.size, item.size || "")}
      {detail("brand", what.brand, item.brandQuality || "")}
      {detail("variety", what.variety, item.goodsVariationLabel || "")}
      <OptionMasterSelect kind="quality_detail" lang={lang} testId="goods-quality" label={tt("goods_quality_detail", "Quality / Extra Details")} value={item.qualityRef || ""} onChange={(v) => onField("qualityRef", v)} />
      <OptionMasterSelect kind="quantity_name" lang={lang} testId="goods-unit" label={`${tt("quantity_name", "Quantity Name")} *`} value={item.unit || ""} onChange={(v) => onField("unit", v)} />
    </>
  );
}
