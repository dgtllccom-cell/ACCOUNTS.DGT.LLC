/** The route bilty (landscape) and the freight bilty (portrait), drawn like the owner's printed books. */
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { escapeHtml as e } from "@/lib/reports/erp-report-template-builder";
import { documentQrSlot } from "@/lib/reports/document-link";
import { printStore } from "@/lib/store/print-store";
import type { BlGoodsItem } from "@/lib/shipping/entry-goods";
import type { EntryForm } from "@/lib/shipping/transport-entries";
import { biltyFacts, type Bilty, type BiltyFacts, type BiltyKind } from "@/lib/shipping/bilty";

const RTL = ["ur", "ar", "fa", "ps"], num = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 3 }), money = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const TRUCK = `<svg class="trk" viewBox="0 0 240 110" aria-hidden="true"><g fill="none" stroke="#b45309" stroke-width="3" stroke-linejoin="round"><path d="M8 82V30h142v52z" fill="#fde68a"/><path d="M8 30q71-22 142 0M30 82V32M54 82V32M78 82V32M102 82V32M126 82V32"/><path d="M150 82V26h34l26 28v28z" fill="#fed7aa"/><path d="M160 36h20l16 18h-36z" fill="#fff"/></g><g fill="#1f2937"><circle cx="46" cy="88" r="14"/><circle cx="82" cy="88" r="14"/><circle cx="184" cy="88" r="14"/></g><g fill="#fff"><circle cx="46" cy="88" r="5"/><circle cx="82" cy="88" r="5"/><circle cx="184" cy="88" r="5"/></g></svg>`;

const CSS = `*{box-sizing:border-box}html,body{margin:0;background:#fff;color:#1f2937}body{font-family:Arial,"Noto Naskh Arabic",Tahoma,sans-serif;font-size:11pt;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact}
[dir=rtl]{font-family:"Noto Naskh Arabic",Tahoma,Arial,sans-serif}html[lang=ur] .nm,html[lang=ur] .ti{font-family:"Noto Nastaliq Urdu","Noto Naskh Arabic",serif;line-height:2}
.hd{display:flex;gap:10pt;align-items:center;justify-content:space-between;padding:7pt 10pt;border:1pt solid #d6a243;border-radius:5pt 5pt 0 0;background:linear-gradient(100deg,#fdf1d3,#f3c877)}
.hd .mid{flex:1;text-align:center;min-width:0}.en{font:700 13.5pt/1.3 Arial,sans-serif;color:#7f1d1d;direction:ltr}.nm{font-size:17pt;font-weight:700;color:#172554;line-height:1.9;font-family:"Noto Nastaliq Urdu","Noto Naskh Arabic",serif;direction:rtl}.ln{font-size:9.5pt;color:#9a3412;font-weight:700;direction:rtl}
.ph{font:700 9.5pt/1.45 Arial,sans-serif;color:#991b1b;white-space:pre-line}.qr{flex:none}
.of{display:flex;gap:6pt 18pt;flex-wrap:wrap;justify-content:space-around;background:#1e2a78;color:#fff;font-weight:700;font-size:9.5pt;padding:3pt 10pt;border-radius:0 0 5pt 5pt;direction:rtl}
.ti{display:flex;justify-content:space-between;align-items:center;margin:7pt 0 3pt;font-weight:700;font-size:15pt;color:#7f1d1d}.ti .no{font:700 14pt Arial,sans-serif;color:#111827}
.f{display:grid;gap:5pt 14pt;margin:4pt 0}.f>div{display:flex;gap:5pt;align-items:baseline;min-width:0}.f b{flex:none;color:#7f1d1d;font-size:10pt}.f span{flex:1;border-bottom:.8pt solid #6b7280;min-height:15pt;font-weight:700;padding:0 3pt;overflow-wrap:anywhere}
table{width:100%;border-collapse:collapse;margin-top:6pt}th,td{border:.8pt solid #334155;padding:3.5pt 5pt;text-align:start;vertical-align:top}th{font-weight:700}.r th{background:#5b1240;color:#fff}.k th{background:#f7e36b;color:#172554}.r td{background:#fffdf3}.k td{background:#fff}
.e{text-align:end;white-space:nowrap}.c{text-align:center}tfoot td{font-weight:700;background:#f8fafc}
.big{height:128pt}.trk{display:block;width:150pt;margin:8pt auto 0;opacity:.55}.must{text-align:center;color:#0f766e;font-weight:700;font-size:13pt}
.sum{display:grid;gap:5pt;margin-top:9pt}.sum>div{display:grid;grid-template-columns:1fr 150pt;align-items:center;gap:10pt}.sum b{color:#991b1b}.sum .bx{border:1.2pt solid #991b1b;padding:4pt 8pt;font:700 13pt Arial,sans-serif;text-align:center;background:#f8fafc;min-height:23pt}
.nt{margin-top:9pt;border-top:1pt solid #d6a243;padding-top:5pt;color:#991b1b;font-size:9.5pt;font-weight:700}.sg{display:grid;grid-auto-flow:column;gap:20pt;margin-top:24pt}.sg div{border-top:1pt solid #374151;padding-top:3pt;text-align:center;font-weight:700;font-size:10pt}
.k tbody tr.sp td{height:25pt}.wm{position:relative}.wm::after{content:attr(data-mark);position:absolute;inset:auto 0 24pt;text-align:center;font-size:34pt;font-weight:700;color:#d97706;opacity:.13;pointer-events:none}`;

export function biltyHtml(kind: BiltyKind, lang: SupportedLanguage, x: BiltyFacts): string {
  const w = (k: string, en: string) => t(lang, `bilty.${k}` as never, en), rtl = RTL.includes(lang), ltr = (v: string) => (v ? `<bdi dir="ltr">${e(v)}</bdi>` : ""), amount = (v: number) => (v ? `<bdi dir="ltr">${money(v)}</bdi>` : "");
  const f = (label: string, value: string) => `<div><b>${e(label)}</b><span>${value}</span></div>`, h = x.head;
  const head = `<div class="hd"><div class="ph" dir="ltr">${e(h.phones)}</div><div class="mid"><div class="en">${e(h.name)}</div><div class="nm">${e(h.nameLocal)}</div><div class="ln">${e(h.line)}</div></div><div class="qr">${documentQrSlot(76)}</div></div><div class="of">${h.offices.split("\n").filter(Boolean).map((o) => `<span>${e(o)}</span>`).join("")}</div>`;
  const title = kind === "route" ? w("route", "Route Bilty") : w("freight", "Freight Bilty");
  const top = (label: string, no: string) => `<div class="ti"><span>${e(title)}</span><span class="no">${e(label)} ${ltr(no)}</span></div>`;
  let body: string;
  if (kind === "route") {
    const goods = x.lines.map((l) => `${e(l.goods)}`).join("<br>"), qty = x.lines.map((l) => `<bdi>${num(l.quantity)} ${e(l.unit)}</bdi>`).join("<br>");
    const rows = [...x.expenses, ...Array.from({ length: Math.max(0, 6 - x.expenses.length) }, () => ({ name: "", amount: "" }))];
    body = `${top(w("bilty_no", "Bilty No."), x.routeNo)}
<div class="f" style="grid-template-columns:repeat(4,1fr)">${f(w("from", "From"), e(x.from))}${f(w("to", "To"), e(x.to))}${f(w("leave_date", "Departure date"), ltr(x.date))}${f(w("driver", "Driver"), e(x.driver))}</div>
<div class="f" style="grid-template-columns:1fr 1fr">${f(w("sender", "Sender of the goods"), e(x.sender))}${f(w("receiver", "Receiver of the goods"), e(x.receiver))}${f(w("rec_warehouse", "Receiver's warehouse"), e(x.warehouse))}${f(w("phones", "Phone numbers"), ltr([x.phone, x.driverPhone].filter(Boolean).join(" / ")))}</div>
<table class="r"><colgroup><col style="width:12%"><col style="width:35%"><col style="width:17%"><col style="width:14%"><col style="width:22%"></colgroup><thead><tr><th>${e(w("qty", "Quantity"))}</th><th>${e(w("goods", "Details of the goods"))}</th><th>${e(w("expense", "Expense"))}</th><th class="e">${e(w("amount", "Amount"))} (${e(x.currency)})</th><th>${e(w("remarks", "Remarks"))}</th></tr></thead>
<tbody>${rows.map((r, i) => `<tr>${i ? "" : `<td rowspan="${rows.length}" class="big">${qty}</td><td rowspan="${rows.length}" class="big">${goods}${TRUCK}<div class="must">${e(w("must_reach", "The goods must be delivered"))}</div></td>`}<td>${e(r.name)}&nbsp;</td><td class="e">${amount(Number(String(r.amount).replace(/,/g, "")) || 0)}</td>${i ? "" : `<td rowspan="${rows.length}">${e(x.remarks)}</td>`}</tr>`).join("")}</tbody>
<tfoot><tr><td>${num(x.quantity)}</td><td>${e(w("total", "Total"))}</td><td></td><td class="e">${amount(x.spent)}</td><td></td></tr></tfoot></table>
<div class="f" style="grid-template-columns:1fr 1fr;margin-top:8pt">${f(w("truck_name", "Company name written on the truck"), e(x.truckName))}${f(w("truck_no", "Truck No."), ltr(x.truckNo))}</div>
<div class="nt">${e(w("route_note1", "If a truck unloads the goods at a wrong address, it must pay their full value. The goods of this bilty are never handed over without the bilty."))}<br>${e(w("route_note2", "If goods other than those of this bilty are found, the truck driver is responsible, not the company."))}</div>
<div class="sg"><div>${e(w("sign_owner", "Signature of the owner or driver"))}</div><div>${e(w("sign_clerk", "Signature of the booking clerk"))}</div></div>`;
  } else {
    const spare = Math.max(0, 10 - x.lines.length);
    body = `${top(w("summary_no", "Summary No."), x.freightNo)}
<div class="f" style="grid-template-columns:1fr 1fr">${f(w("date", "Date"), ltr(x.date))}${f(w("truck_no", "Truck No."), ltr(x.truckNo))}${f(w("trucker", "Truck owner / driver"), e(x.driver || x.truckName))}${f(w("trucker_phone", "Truck owner's mobile"), ltr(x.driverPhone))}${f(w("unload_warehouse", "Unloading warehouse"), e(x.warehouse))}${f(w("mobile", "Mobile No."), ltr(x.phone))}</div>
<div class="wm" data-mark="${e(w("mark", "Trade 666 Mark"))}"><table class="k"><colgroup><col style="width:7%"><col style="width:24%"><col style="width:11%"><col style="width:10%"><col style="width:22%"><col style="width:11%"><col style="width:15%"></colgroup><thead><tr><th class="c">${e(w("sr", "Serial"))}</th><th>${e(w("kind", "Goods"))}</th><th class="e">${e(w("qty", "Quantity"))}</th><th>${e(w("unit", "Unit"))}</th><th>${e(w("owner", "Owner of the goods"))}</th><th class="e">${e(w("per_bag", "Freight per bag"))}</th><th class="e">${e(w("load_total", "Total freight"))} (${e(x.currency)})</th></tr></thead>
<tbody>${x.lines.map((l, i) => `<tr><td class="c">${i + 1}</td><td>${e(l.goods)}</td><td class="e">${num(l.quantity)}</td><td>${e(l.unit)}</td><td>${e(l.owner)}</td><td class="e">${amount(l.fare)}</td><td class="e">${amount(l.total)}</td></tr>`).join("")}${`<tr class="sp"><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`.repeat(spare)}</tbody></table></div>
<div class="sum">${[[`${w("total_qty", "Total quantity")}: ${num(x.quantity)}`, w("total_freight", "Total freight"), x.freight], ["", w("advance", "Advance freight"), x.paid], ["", w("left", "Freight left to pay"), x.left]].map(([a, b, v]) => `<div><span style="display:flex;justify-content:space-between"><b>${e(String(a))}</b><b>${e(String(b))}</b></span><span class="bx">${x.freight || Number(v) ? `<bdi dir="ltr">${money(Number(v))} ${e(x.currency)}</bdi>` : ""}</span></div>`).join("")}</div>
<div class="nt">${e(w("freight_note1", "If unlawful goods are found, the truck owner is responsible, not the company."))}<br>${e(w("freight_note2", "After unloading, the warehouse is responsible for missing or torn bags."))}</div>
<div class="sg"><div>${e(w("sign_trucker", "Signature of the truck owner"))}</div><div>${e(w("sign_manager", "Signature of the manager"))}</div></div>`;
  }
  return `<!doctype html><html lang="${lang}" dir="${rtl ? "rtl" : "ltr"}" data-erp-paginate="true"><head><meta charset="utf-8"><title>${e(title)}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@400;700&family=Noto+Nastaliq+Urdu:wght@400;700&display=swap"><style>@page{size:A4 ${kind === "route" ? "landscape" : "portrait"};margin:8mm}${CSS}</style></head><body><div>${head}${body}</div></body></html>`;
}

export function openBiltyPrint(kind: BiltyKind, screen: SupportedLanguage, bilty: Bilty, form: EntryForm, goods: readonly BlGoodsItem[]) {
  // the truck drivers and warehouses of Pakistan read these papers in Urdu; the window can turn them into any other language
  const lang: SupportedLanguage = screen === "en" ? "ur" : screen;
  const facts = biltyFacts(bilty, form, goods), title = `${t(lang, `bilty.${kind}` as never, kind === "route" ? "Route Bilty" : "Freight Bilty")} ${kind === "route" ? facts.routeNo : facts.freightNo}`.trim();
  printStore.openPrint(biltyHtml(kind, lang, facts), title, { lang, templateKey: `bilty-${kind}`, formKey: `shipping|bilty-${kind}`, rebuild: (o) => biltyHtml(kind, o.lang as SupportedLanguage, facts) });
}
