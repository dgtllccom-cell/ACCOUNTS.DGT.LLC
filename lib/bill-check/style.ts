/** Look of the Journal Bill Checking tables and cards (owner-approved demo, 31 Dec 2026): full lines, full width, no sideways sliding. */
export const CHECK_CSS = `
.jbc{color:#17233a;font-size:12.5px;line-height:1.45;font-variant-numeric:tabular-nums}
.jbc *{box-sizing:border-box}
.jbc .jbc-box{container-type:inline-size;border:1px solid #8fa0b8;border-radius:5px;background:#fff;overflow:hidden}
.jbc table.jbc-t{width:100%;min-width:0;border-collapse:separate;border-spacing:0;table-layout:fixed;background:#fff;color:#17233a;font-size:clamp(calc(10.5px*var(--z,1)),calc(var(--k,1)*1.13cqw),calc(13px*var(--z,1)));line-height:1.4;overflow-wrap:break-word}
.jbc .jbc-t th{padding:.5em .45em;background:var(--h);color:#fff;font-size:1em;line-height:1.3;font-weight:700;text-align:start;text-transform:none;letter-spacing:0;white-space:normal;vertical-align:middle;border:0;border-inline-end:1px solid rgba(255,255,255,.4)}
/* the global heading rule (design-system.css: one line, centred) outranks the plain selector and made long headings run over
   the next column; this stronger selector keeps these headings wrapping inside their own column */
.jbc table.jbc-t>thead>tr>th{white-space:normal;font-size:1em;text-align:start;padding-inline:.45em;overflow-wrap:break-word}
.jbc table.jbc-t>thead>tr>th.num{text-align:end}.jbc table.jbc-t>thead>tr>th.act{text-align:center}
.jbc .jbc-t td{padding:.5em .45em;border:0;border-inline-end:1px solid #b4c0d0;vertical-align:top;text-align:start;white-space:normal;color:#17233a}
/* on phones/tablets components/layout/table-token-guard.tsx marks one-word cells (dates, amounts) nowrap so a scrolling table keeps
   them whole; these tables never scroll sideways (fixed layout), so such a value ran over the next column: here it wraps in its own */
.jbc table.jbc-t td[data-token],.jbc table.jbc-t td [data-token]{white-space:normal;overflow-wrap:anywhere;word-break:normal}
.jbc .jbc-t tbody tr+tr td{border-top:1px solid #b4c0d0}
.jbc .jbc-t th:last-child,.jbc .jbc-t td:last-child{border-inline-end:0}
.jbc .jbc-t .num{text-align:end}
.jbc .jbc-t .act{text-align:center;padding-inline:2px;vertical-align:middle}
.jbc .l{display:block}.jbc .l b{font-weight:600;color:#0f1b33}.jbc .mu{color:#45536b}
.jbc .kv{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 6px}.jbc .kv span{color:#55637a}.jbc .kv b{margin-inline-start:auto}
.jbc .nw{white-space:nowrap}
.jbc .tag{display:inline-block;min-width:2.1em;padding:0 4px;margin-inline-end:5px;border-radius:4px;color:#fff;font-weight:700;font-size:.92em;text-align:center}
.jbc .pill{display:inline-block;padding:1px 7px;border-radius:6px;font-weight:600}
.jbc .green{background:#dcf5e6;color:#0d5132}.jbc .yellow{background:#fdeeb0;color:#6b4300}.jbc .blue{background:#dfe8fd;color:#1e3a8a}.jbc .red{background:#fde2e0;color:#8f1d14}.jbc .violet{background:#ece4fd;color:#4c1d95}
.jbc .pb{height:5px;margin-top:4px;border-radius:3px;background:#f5c2c2;overflow:hidden}.jbc .pb i{display:block;height:100%;background:#15803d}
.jbc .none{padding:9px 12px;text-align:center;color:#55637a}
.jbc .big{font-size:17px;line-height:23px;font-weight:700}
.jbc .jbc-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr));gap:12px}
.jbc .cd{min-width:0;border:1px solid #c3cedd;border-radius:10px;background:#fff;overflow:hidden}
.jbc .cd h2{margin:0;padding:4px 11px;display:flex;gap:8px;align-items:center;font-size:13px;line-height:19px;font-weight:700;color:#fff}
.jbc .cd h2 i{font-style:normal;padding:0 6px;border-radius:4px;background:#fff;font-size:11px}
.jbc .cd .hd{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 10px;padding:3px 11px;font-size:13px}.jbc .cd .hd b{color:#0f1b33}
.jbc .cd .r{display:flex;justify-content:space-between;gap:8px;padding:2px 11px;border-top:1px solid #dfe6ef}.jbc .cd .r span{flex:none;max-width:48%;color:#55637a}.jbc .cd .r b{min-width:0;font-weight:600;text-align:end;color:#0f1b33;overflow-wrap:anywhere}
.jbc h3{margin:0;font-size:14px;line-height:20px;font-weight:700;color:#1b2660}.jbc h3 em{font-style:normal;margin-inline-start:6px;padding:0 8px;border-radius:999px;background:#e4e9fb;font-size:11.5px}
.jbc .band{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;margin-bottom:10px;padding:7px 12px;border-radius:8px;color:#fff;font-size:13px;line-height:19px;font-weight:700}.jbc .band span{font-size:12px;font-weight:500}
`;
/** Phones: each row becomes a card with the column name in front of every value. Screen only. */
export const CHECK_PHONE_CSS = `
@media(max-width:760px){
.jbc .jbc-t:not(.st) thead{display:none}
.jbc .jbc-t:not(.st),.jbc .jbc-t:not(.st) tbody,.jbc .jbc-t:not(.st) tr{display:block}
.jbc .jbc-t:not(.st){font-size:12px}
.jbc .jbc-t:not(.st) td{display:grid;grid-template-columns:42% 1fr;gap:12px;width:auto!important;border-inline-end:0;border-top:1px solid #dfe6ef;text-align:end}
.jbc .jbc-t:not(.st) td::before{content:attr(data-l);text-align:start;color:#55637a;font-weight:500}
.jbc .jbc-t:not(.st) tbody tr+tr{border-top:4px solid #1f2f7a}
.jbc .jbc-t.st{font-size:10px}.jbc .st .big{font-size:12px;line-height:16px}
}`;
