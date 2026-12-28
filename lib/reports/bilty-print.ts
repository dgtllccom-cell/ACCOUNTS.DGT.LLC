/** The route bilty (landscape) and the freight bilty (portrait), in the order of the owner's printed books. */
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { escapeHtml as e } from "@/lib/reports/erp-report-template-builder";
import { documentQrSlot } from "@/lib/reports/document-link";
import { resolveDocumentBranding, type DocumentBranding } from "@/lib/reports/resolve-document-branding";
import { printStore } from "@/lib/store/print-store";
import type { BlGoodsItem } from "@/lib/shipping/entry-goods";
import type { EntryForm } from "@/lib/shipping/transport-entries";
import { biltyFacts, type Bilty, type BiltyFacts, type BiltyKind } from "@/lib/shipping/bilty";

const RTL = ["ur", "ar", "fa", "ps"], num = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 3 }), money = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
/** The company's logo as it may stand on a paper: a web address, a path of this site or a picture kept as data. */
const logo = (url: string) => (/^(https?:\/\/|\/(?!\/)|data:image\/(png|jpe?g|webp|gif);)/i.test(url) ? `<img class="logo" src="${e(url)}" alt="">` : "");

const CSS = `*{box-sizing:border-box}html,body{margin:0;background:#fff;color:#1f2937}body{font-family:Arial,"Noto Naskh Arabic",Tahoma,sans-serif;font-size:11pt;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact}
[dir=rtl]{font-family:"Noto Naskh Arabic",Tahoma,Arial,sans-serif}html[lang=ur] .nm,html[lang=ur] .ti{font-family:"Noto Nastaliq Urdu","Noto Naskh Arabic",serif;line-height:2}
.hd{display:flex;gap:10pt;align-items:center;justify-content:space-between;padding:7pt 10pt;border:1pt solid #d6a243;border-radius:5pt 5pt 0 0;background:linear-gradient(100deg,#fdf1d3,#f3c877)}
.hd .mid{flex:1;text-align:center;min-width:0}.en{font:700 13.5pt/1.3 Arial,sans-serif;color:#7f1d1d;direction:ltr}.nm{font-size:17pt;font-weight:700;color:#172554;line-height:1.9;font-family:"Noto Nastaliq Urdu","Noto Naskh Arabic",serif;direction:rtl}.ln{font-size:9.5pt;color:#9a3412;font-weight:700;direction:rtl}
.ph{font:700 9.5pt/1.45 Arial,sans-serif;color:#991b1b;white-space:pre-line}.qr{flex:none;min-width:80pt;display:grid;justify-items:center;gap:2pt;text-align:center;font-size:8.5pt;font-weight:700;color:#7f1d1d}.qr b{font:700 10.5pt/1.2 Arial,sans-serif;color:#111827;max-width:120pt;overflow-wrap:anywhere}
.of{display:flex;gap:6pt 18pt;flex-wrap:wrap;justify-content:space-around;background:#1e2a78;color:#fff;font-weight:700;font-size:9.5pt;padding:3pt 10pt;border-radius:0 0 5pt 5pt;direction:rtl}
.ti{text-align:center;margin:5pt 0 3pt;font-weight:700;font-size:18pt;color:#7f1d1d;border-bottom:1.2pt solid #7f1d1d;padding-bottom:2pt}
.f{display:grid;gap:5pt 14pt;margin:4pt 0}.f>div{display:flex;gap:5pt;align-items:baseline;min-width:0}.f b{flex:none;color:#7f1d1d;font-size:10pt}.f span{flex:1;border-bottom:.8pt solid #6b7280;min-height:15pt;font-weight:700;padding:0 3pt;overflow-wrap:anywhere}
table{width:100%;border-collapse:collapse;margin-top:6pt}th,td{border:.8pt solid #334155;padding:3.5pt 5pt;text-align:start;vertical-align:top}th{font-weight:700}.r th{background:#5b1240;color:#fff}.k th{background:#f7e36b;color:#172554}.r td{background:#fffdf3}.k td{background:#fff}
.e{text-align:end;white-space:nowrap}.c{text-align:center}tfoot td{font-weight:700;background:#f8fafc}
.big{height:138pt}.logo{display:block;max-width:190pt;max-height:88pt;object-fit:contain;margin:7pt auto 0}.must{text-align:center;color:#0f766e;font-weight:700;font-size:14pt}
.sum{display:grid;gap:5pt;margin-top:9pt}.sum>div{display:grid;grid-template-columns:1fr 150pt;align-items:center;gap:10pt}.sum b{color:#991b1b}.sum .bx{border:1.2pt solid #991b1b;padding:4pt 8pt;font:700 13pt Arial,sans-serif;text-align:center;background:#f8fafc;min-height:23pt}
.nt{margin-top:10pt;border:1.2pt solid #7f1d1d;border-radius:4pt;overflow:hidden;break-inside:avoid}.nt h3{margin:0;background:#7f1d1d;color:#fff;font-size:10.5pt;padding:3pt 9pt}.nt ol{margin:0;padding:5pt 24pt;color:#1f2937;font-size:10pt;font-weight:700}.nt li{padding:1.5pt 0}
.sg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:14pt;margin-top:10pt;break-inside:avoid}.sg div{border:1pt solid #374151;border-radius:4pt;height:54pt;display:flex;flex-direction:column;justify-content:flex-end;text-align:center;font-weight:700;font-size:10pt;padding:3pt}.sg div>span{border-top:1pt dotted #6b7280;padding-top:3pt}
.blank{min-height:20pt;border-bottom:.8pt dotted #9a3412}
.k tbody tr.sp td{height:25pt}.wm{position:relative}.wm::after{content:attr(data-mark);position:absolute;inset:auto 0 24pt;text-align:center;font-size:34pt;font-weight:700;color:#d97706;opacity:.13;pointer-events:none}`;

export function biltyHtml(kind: BiltyKind, lang: SupportedLanguage, x: BiltyFacts): string {
  // one language: the one chosen in the ERP, or in the print window's language list
  const rtl = RTL.includes(lang), w = (k: string, en: string) => t(lang, `bilty.${k}` as never, en), word = (k: string, en: string) => e(w(k, en));
  const ltr = (v: string) => (v ? `<bdi dir="ltr">${e(v)}</bdi>` : ""), amount = (v: number) => (v ? `<bdi dir="ltr">${money(v)}</bdi>` : "");
  const f = (label: string, value: string) => `<div><b>${label}</b><span>${value}</span></div>`, h = x.head, offices = h.offices.split("\n").filter((o) => o.trim());
  // the code stands over the number of the entry; scanning it opens this paper
  const code = (label: string, no: string) => `<div class="qr">${documentQrSlot(76)}<span>${label}</span><b>${ltr(no)}</b></div>`;
  const head = `<div class="hd">${kind === "route" ? code(word("bilty_no", "Bilty No."), x.routeNo) : code(word("summary_no", "Summary No."), x.freightNo)}<div class="mid">${h.name ? `<div class="en">${e(h.name)}</div>` : ""}${h.nameLocal ? `<div class="nm">${e(h.nameLocal)}</div>` : ""}${h.name || h.nameLocal ? "" : '<div class="blank"></div>'}${h.line ? `<div class="ln">${e(h.line)}</div>` : ""}</div><div class="ph" dir="ltr">${e(h.phones)}</div></div><div class="of">${offices.map((o) => `<span>${e(o)}</span>`).join("") || "&nbsp;"}</div>`;
  const title = kind === "route" ? w("route", "Route Bilty") : w("freight", "Freight Bilty");
  const top = `<div class="ti">${kind === "route" ? word("route", "Route Bilty") : word("freight", "Freight Bilty")}</div>`;
  const notes = (list: Array<[string, string]>) => `<div class="nt"><h3>${word("terms", "Terms")}</h3><ol>${list.map(([k, en]) => `<li>${word(k, en)}</li>`).join("")}</ol></div>`;
  const signs = (list: Array<[string, string]>) => `<div class="sg">${list.map(([k, en]) => `<div><span>${word(k, en)}</span></div>`).join("")}</div>`;
  let body: string;
  if (kind === "route") {
    const goods = x.lines.map((l) => `${e(l.goods)}`).join("<br>"), qty = x.lines.map((l) => `<bdi>${num(l.quantity)} ${e(l.unit)}</bdi>`).join("<br>");
    const rows = [...x.expenses, ...Array.from({ length: Math.max(0, 6 - x.expenses.length) }, () => ({ name: "", amount: "" }))];
    body = `${top}
<div class="f" style="grid-template-columns:repeat(4,1fr)">${f(word("from", "From"), e(x.from))}${f(word("to", "To"), e(x.to))}${f(word("leave_date", "Departure date"), ltr(x.date))}${f(word("driver", "Driver"), e(x.driver))}</div>
<div class="f" style="grid-template-columns:1fr 1fr">${f(word("sender", "Sender of the goods"), e(x.sender))}${f(word("receiver", "Receiver of the goods"), e(x.receiver))}${f(word("rec_warehouse", "Receiver's warehouse"), e(x.warehouse))}${f(word("phones", "Phone numbers"), ltr([x.phone, x.driverPhone].filter(Boolean).join(" / ")))}</div>
<table class="r"><colgroup><col style="width:12%"><col style="width:35%"><col style="width:17%"><col style="width:14%"><col style="width:22%"></colgroup><thead><tr><th>${word("qty", "Quantity")}</th><th>${word("goods", "Details of the goods")}</th><th>${word("expense", "Expense")}</th><th class="e">${word("amount", "Amount")} (${e(x.currency)})</th><th>${word("remarks", "Remarks")}</th></tr></thead>
<tbody>${rows.map((r, i) => `<tr>${i ? "" : `<td rowspan="${rows.length}" class="big">${qty}</td><td rowspan="${rows.length}" class="big">${goods}${logo(x.head.logo)}<div class="must">${word("must_reach", "The goods must be delivered")}</div></td>`}<td>${e(r.name)}&nbsp;</td><td class="e">${amount(Number(String(r.amount).replace(/,/g, "")) || 0)}</td>${i ? "" : `<td rowspan="${rows.length}">${e(x.remarks)}</td>`}</tr>`).join("")}</tbody>
<tfoot><tr><td>${num(x.quantity)}</td><td>${word("total", "Total")}</td><td></td><td class="e">${amount(x.spent)}</td><td></td></tr></tfoot></table>
<div class="f" style="grid-template-columns:1fr 1fr;margin-top:8pt">${f(word("truck_name", "Company name written on the truck"), e(x.truckName))}${f(word("truck_no", "Truck No."), ltr(x.truckNo))}</div>
${notes([["route_note1", "If a truck unloads the goods at a wrong address, it must pay their full value. The goods of this bilty are never handed over without the bilty."], ["route_note2", "If goods other than those of this bilty are found, the truck driver is responsible, not the company."]])}
${signs([["sign_owner", "Signature of the owner or driver"], ["sign_receiver", "Signature of the receiver"], ["sign_clerk", "Signature of the booking clerk"]])}`;
  } else {
    const spare = Math.max(0, 7 - x.lines.length);
    body = `${top}
<div class="f" style="grid-template-columns:1fr 1fr">${f(word("date", "Date"), ltr(x.date))}${f(word("truck_no", "Truck No."), ltr(x.truckNo))}${f(word("trucker", "Truck owner / driver"), e(x.driver || x.truckName))}${f(word("trucker_phone", "Truck owner's mobile"), ltr(x.driverPhone))}${f(word("unload_warehouse", "Unloading warehouse"), e(x.warehouse))}${f(word("mobile", "Mobile No."), ltr(x.phone))}</div>
<div class="wm" data-mark="${e(h.mark)}"><table class="k"><colgroup><col style="width:7%"><col style="width:24%"><col style="width:11%"><col style="width:10%"><col style="width:22%"><col style="width:11%"><col style="width:15%"></colgroup><thead><tr><th class="c">${word("sr", "Serial")}</th><th>${word("kind", "Goods")}</th><th class="e">${word("qty", "Quantity")}</th><th>${word("unit", "Unit")}</th><th>${word("owner", "Owner of the goods")}</th><th class="e">${word("per_bag", "Freight per bag")}</th><th class="e">${word("load_total", "Total freight")} (${e(x.currency)})</th></tr></thead>
<tbody>${x.lines.map((l, i) => `<tr><td class="c">${i + 1}</td><td>${e(l.goods)}</td><td class="e">${num(l.quantity)}</td><td>${e(l.unit)}</td><td>${e(l.owner)}</td><td class="e">${amount(l.fare)}</td><td class="e">${amount(l.total)}</td></tr>`).join("")}${`<tr class="sp"><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`.repeat(spare)}</tbody></table></div>
<div class="sum">${[[`${word("total_qty", "Total quantity")}: ${num(x.quantity)}`, word("total_freight", "Total freight"), x.freight], ["", word("advance", "Advance freight"), x.paid], ["", word("left", "Freight left to pay"), x.left]].map(([a, b, v]) => `<div><span style="display:flex;justify-content:space-between"><b>${a}</b><b>${b}</b></span><span class="bx">${x.freight || Number(v) ? `<bdi dir="ltr">${money(Number(v))} ${e(x.currency)}</bdi>` : ""}</span></div>`).join("")}</div>
${notes([["freight_note1", "If unlawful goods are found, the truck owner is responsible, not the company."], ["freight_note2", "After unloading, the warehouse is responsible for missing or torn bags."]])}
${signs([["sign_trucker", "Signature of the truck owner"], ["sign_receiver", "Signature of the receiver"], ["sign_manager", "Signature of the manager"]])}`;
  }
  return `<!doctype html><html lang="${lang}" dir="${rtl ? "rtl" : "ltr"}" data-erp-paginate="true"><head><meta charset="utf-8"><title>${e(title)}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@400;700&family=Noto+Nastaliq+Urdu:wght@400;700&display=swap"><style>@page{size:A4 ${kind === "route" ? "landscape" : "portrait"};margin:8mm}${CSS}</style></head><body><div>${head}${body}</div></body></html>`;
}

/** What the user wrote on the paper's top, else the branch's own company, address and phone. */
function withLetterhead(b: Bilty, br: DocumentBranding | null): Bilty {
  const h = b.head;
  return { ...b, head: { ...h, name: h.name || (h.nameLocal ? "" : br?.legalName || br?.entityName || ""), offices: h.offices || br?.address || "", phones: h.phones || br?.phone || "", logo: br?.logoUrl || "" } };
}
export async function openBiltyPrint(kind: BiltyKind, lang: SupportedLanguage, bilty: Bilty, form: EntryForm, goods: readonly BlGoodsItem[]) {
  const branding = form.countryId ? await resolveDocumentBranding({ countryId: form.countryId, countryBranchId: form.countryBranchId || null, cityBranchId: form.cityBranchId || null }, lang).catch(() => null) : null;
  const facts = biltyFacts(withLetterhead(bilty, branding), form, goods), title = `${t(lang, `bilty.${kind}` as never, kind === "route" ? "Route Bilty" : "Freight Bilty")} ${kind === "route" ? facts.routeNo : facts.freightNo}`.trim();
  printStore.openPrint(biltyHtml(kind, lang, facts), title, { lang, templateKey: `bilty-${kind}`, formKey: `shipping|bilty-${kind}`, rebuild: (o) => biltyHtml(kind, o.lang as SupportedLanguage, facts) });
}
