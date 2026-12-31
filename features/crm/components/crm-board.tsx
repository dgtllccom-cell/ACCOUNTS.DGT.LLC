"use client";

/**
 * First page of CRM Reports (owner, 31 Dec 2026): figures, the lead pipeline, the customers as one full table, what is due and what is to
 * collect, with every CRM page one press away at the side. The payments table follows a bill from Advance to Remaining to Credit for every
 * bill type. Reads the CRM's own services, so each role sees its own scope. The earlier CRM reports stay where they were.
 */
import Link from "next/link";
import React, { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BarChart3, Boxes, Building2, CalendarDays, ChevronDown, CircleDollarSign, Clock, FileBarChart, Filter, Home, Mail, MessageCircle, Phone, PhoneCall, Plus, RotateCcw, Sparkles, UserPlus, Users, type LucideIcon } from "lucide-react";
import { CheckTable, TableSettings, useCheckTable } from "@/components/bill-check/check-table";
import { DemoTopBar, demoNewBtn, demoWhiteBtn } from "@/components/design/demo-kit";
import { GmailPagination } from "@/components/ui/gmail-pagination";
import { useGmailPage } from "@/components/ui/use-gmail-page";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { translateValue } from "@/lib/i18n/table-values";
import { localizeName } from "@/lib/i18n/transliteration";
import { dateText, DASH, mf, type Cell, type Column, type Row, type Tone } from "@/lib/bill-check/sections";
import { CHECK_CSS, CHECK_PHONE_CSS } from "@/lib/bill-check/style";
import { duePart, routeOf, totalsByCurrency, type DueItem } from "@/lib/crm/crm-board-model";

type Any = Record<string, any>;
const STAGES = ["new_lead", "contacted", "qualified", "quotation_sent", "negotiation", "won", "lost"] as const;
const json = (url: string): Promise<Any | null> => fetch(url, { credentials: "same-origin", cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => (j ? j.data ?? j : null)).catch(() => null);
const card = "rounded-[10px] border border-[#c3cedd] bg-white p-3 dark:border-slate-700 dark:bg-slate-900";

export function CrmBoard() {
  const s = useErpScreen("crb"), router = useRouter(), params = useSearchParams(), asked = params?.get("view") ?? "", view = asked === "customers" || asked === "payments" ? asked : "home";
  const [people, setPeople] = useState<Any | null | undefined>(undefined), [money, setMoney] = useState<Any | null | undefined>(undefined), [board, setBoard] = useState<Any | null>(null), [q, setQ] = useState(""), [menu, setMenu] = useState(false);
  useEffect(() => {
    let live = true;
    void json("/api/erp/crm/customer-360?pageSize=500").then((x) => { if (live) setPeople(x); });
    void json("/api/erp/crm/payables-receivables").then((x) => { if (live) setMoney(x); });
    void json("/api/erp/customer-inquiries/pipeline?includeClosed=1").then((x) => { if (live) setBoard(x?.board ?? null); });
    return () => { live = false; };
  }, []);
  const name = (v: string) => localizeName(v || "", s.lang), v = (x: string) => (x ? translateValue(s.lang, x) : ""), hit = (...t: unknown[]) => !q.trim() || t.some((x) => String(x ?? "").toLowerCase().includes(q.trim().toLowerCase()));
  const customers: Any[] = useMemo(() => (people?.customers ?? []) as Any[], [people]);
  const items = useMemo<DueItem[]>(() => [...((money?.salesItems ?? []) as Any[]).map((x) => ({ ...x, side: "sale" as const })), ...((money?.purchaseItems ?? []) as Any[]).map((x) => ({ ...x, side: "purchase" as const }))] as DueItem[], [money]);
  const collect = items.filter((x) => x.side === "sale" && x.outstandingBalance > 0.005), late = items.filter((x) => x.isOverdue && !x.isFullyPaid), today = items.filter((x) => x.isDueToday && !x.isFullyPaid), leads = STAGES.map((k) => ({ key: k, rows: (board?.[k] ?? []) as Any[] }));
  const openLeads = leads.filter((x) => x.key !== "won" && x.key !== "lost").reduce((a, x) => a + x.rows.length, 0), sums = (l: { currency: string; amount: number }[]) => (l.length ? l.map((x) => `${x.currency} ${mf(x.amount)}`) : [DASH]);
  const stage: Record<(typeof STAGES)[number], string> = { new_lead: s.t("new_lead", "New Lead"), contacted: s.t("contacted", "Contacted"), qualified: s.t("qualified", "Qualified"), quotation_sent: s.t("quotation_sent", "Quotation Sent"), negotiation: s.t("negotiation", "Negotiation"), won: s.t("won", "Won"), lost: s.t("lost", "Lost") };

  const words: Record<string, string> = { Excellent: s.t("excellent", "Excellent"), Good: s.t("good", "Good"), Medium: s.t("medium", "Medium"), Low: s.t("low", "Low"), Active: s.t("is_active", "Active"), "At Risk": s.t("at_risk", "At Risk"), Call: s.t("call", "Call"), Meeting: s.t("meeting", "Meeting"), Email: s.t("email", "Email"), "Due Now": s.t("due_now", "Due now"), "Due Today": s.t("due_today", "Due today"), Upcoming: s.t("upcoming", "Upcoming"), "Follow-up": s.t("follow_up", "Follow-up"), "Follow Up": s.t("follow_up", "Follow-up"), Payment: s.t("payment", "Payment"), WhatsApp: s.t("whatsapp", "WhatsApp") };
  const w = (x: string) => words[x] ?? v(x);

  /* ---------- customers ---------- */
  const cCols = useMemo<Column[]>(() => [
    { key: "name", label: s.t("customer", "Customer / Company"), w: 20 }, { key: "contact", label: s.t("contact", "Contact"), w: 9 }, { key: "country", label: s.t("country", "Country"), w: 10 }, { key: "branch", label: s.t("branch", "Branch"), w: 12 }, { key: "user", label: s.t("user", "User"), w: 11 }, { key: "health", label: s.t("health", "Health"), w: 8 },
    { key: "last", label: s.t("last_contact", "Last contact"), w: 10 }, { key: "next", label: s.t("next_action", "Next action"), w: 12 }, { key: "due", label: s.t("to_collect", "To collect"), w: 12, num: true }, { key: "status", label: s.t("status", "Status"), w: 8 }, { key: "code", label: s.t("code", "Code"), w: 9, off: true },
  ], [s]);
  const cPrefs = useCheckTable("crm:customers", cCols), cRows = customers.filter((c) => hit(c.companyName, c.customerName, c.customerCode, c.mobile, c.email, c.countryName, c.branchName)), cPage = useGmailPage(cRows);
  const reach = (phone: string, mail: string) => <span className="flex gap-1">{([[phone, `tel:${phone.replace(/[^\d+]/g, "")}`, Phone, "#1d4ed8", s.t("call", "Call")], [phone, `https://wa.me/${phone.replace(/\D/g, "")}`, MessageCircle, "#0b6b3a", s.t("whatsapp", "WhatsApp")], [mail, `mailto:${mail}`, Mail, "#7a3b0a", s.t("email", "Email")]] as [string, string, LucideIcon, string, string][]).map(([x, href, Icon, ink, label], i) => x
    ? <a key={i} href={href} target={href.startsWith("https") ? "_blank" : undefined} rel="noreferrer" aria-label={`${label} ${x}`} title={x} className="grid h-[25px] w-[25px] place-items-center rounded-full border border-[#8fa0b8] bg-white hover:bg-indigo-50" style={{ color: ink }}><Icon className="h-3.5 w-3.5" aria-hidden /></a>
    : <span key={i} title={`${label}: ${s.t("not_saved", "not saved")}`} className="grid h-[25px] w-[25px] place-items-center rounded-full border border-[#8fa0b8] opacity-40"><Icon className="h-3.5 w-3.5" aria-hidden /></span>)}</span>;
  const tone = (h: string): Tone => (h === "Excellent" || h === "Good" ? "green" : h === "Medium" ? "yellow" : "red");
  const cBody: Row[] = cPage.pageRows.map((c) => ({ id: c.id, href: `/dashboard/crm?report=customer-360&customerId=${encodeURIComponent(c.id)}`, cells: [
    [{ t: name(c.companyName || c.customerName), open: true }, ...(c.customerName && c.customerName !== c.companyName ? [{ t: name(c.customerName), muted: true }] : [])], [{ t: "", node: reach(c.mobile ?? "", c.email ?? "") }], [{ t: v(c.countryName) || DASH }], [{ t: name(c.branchName) || DASH, bold: true }], [{ t: name(c.assignedUserName) || DASH }], [{ t: w(c.health), tone: tone(c.health) }],
    [{ t: c.lastContact ? dateText(String(c.lastContact).slice(0, 10), s.lang) : DASH }], [{ t: w(c.nextActionType) || DASH }, ...(c.nextActionDate ? [{ t: dateText(String(c.nextActionDate).slice(0, 10), s.lang), muted: true }] : [])], [{ t: c.totalReceivable > 0.005 ? `${c.currency} ${mf(c.totalReceivable)}` : DASH, bold: true, color: c.totalReceivable > 0.005 ? "#b01e16" : undefined }], [{ t: w(c.status), tone: c.status === "Active" ? "green" : "yellow" }], [{ t: c.customerCode || DASH }],
  ] as Cell[] }));
  const customersTable = (
    <section className="jbc space-y-2" data-testid="crm-customers"><div className="flex items-center gap-2.5"><h3 className="flex-1">{s.t("report", "CRM Report")}<em>{cRows.length}</em></h3><TableSettings prefs={cPrefs} title={s.t("report", "CRM Report")} /></div>
      <CheckTable prefs={cPrefs} head="#1b2f7a" rows={cBody} empty={people === undefined ? s.t("loading", "Loading…") : people === null ? s.t("not_read", "This part could not be read.") : s.t("no_customer", "No customer found.")} />
      {cRows.length > 25 ? <div className="flex justify-end"><GmailPagination total={cRows.length} {...cPage.pager} /></div> : null}</section>
  );

  /* ---------- payments: advance, remaining, credit ---------- */
  const [kind, setKind] = useState<"all" | "sale" | "purchase" | "local">("all"), [part, setPart] = useState<"all" | "advance" | "remaining" | "credit" | "late">("all");
  const pCols = useMemo<Column[]>(() => [
    { key: "bill", label: s.t("bill_date", "Bill No. / Date"), w: 11 }, { key: "type", label: s.t("bill_type", "Bill Type"), w: 10 }, { key: "party", label: s.t("party", "Party"), w: 17 }, { key: "branch", label: s.t("branch", "Branch"), w: 11 }, { key: "total", label: s.t("bill_amount", "Bill amount"), w: 12, num: true }, { key: "paid", label: s.t("paid", "Paid"), w: 11, num: true }, { key: "left", label: s.t("balance", "Balance"), w: 12, num: true },
    { key: "route", label: s.t("route", "Payment route"), w: 17 }, { key: "due", label: s.t("due_date", "Due date"), w: 9 }, { key: "status", label: s.t("status", "Status"), w: 10 },
  ], [s]);
  const pPrefs = useCheckTable("crm:payments", pCols), typeName = (x: DueItem) => (x.side === "sale" ? s.t("sales", "Sales") : x.sourceType === "local_purchase" ? s.t("local_purchase", "Local Purchase") : s.t("purchase_booking", "Purchase Booking")), partName = { advance: s.t("advance", "Advance"), remaining: s.t("remaining", "Remaining"), credit: s.t("credit", "Credit") };
  const pRows = items.filter((x) => (kind === "all" || (kind === "sale" ? x.side === "sale" : kind === "local" ? x.sourceType === "local_purchase" : x.sourceType === "purchase_order")) && (part === "all" || (part === "late" ? x.isOverdue && !x.isFullyPaid : duePart(x) === part && !x.isFullyPaid)) && hit(x.billOrInvoiceNumber, x.supplierOrCustomerName, x.branchName, x.countryName)), pPage = useGmailPage(pRows);
  const cash = (x: DueItem, n: number, color?: string): Cell => [{ t: `${x.currency} ${mf(n)}`, bold: true, color }];
  const pBody: Row[] = pPage.pageRows.map((x) => ({ id: `${x.side}-${x.id}-${x.category}`, cells: [
    [{ t: x.billOrInvoiceNumber, bold: true }, ...(x.orderDate ? [{ t: dateText(String(x.orderDate).slice(0, 10), s.lang), muted: true }] : [])], [{ t: typeName(x) }], [{ t: name(x.supplierOrCustomerName), bold: true }], [{ t: name(x.branchName ?? "") || DASH }, ...(x.countryName ? [{ t: v(x.countryName), muted: true }] : [])], cash(x, x.totalPaymentAmount), cash(x, x.amountPaid, x.amountPaid > 0.005 ? "#0d6b37" : undefined), cash(x, x.outstandingBalance, x.outstandingBalance > 0.005 ? "#b01e16" : undefined),
    [{ t: "", node: <span className="flex flex-wrap items-center gap-1">{routeOf(x).map((r) => <span key={r.key} className={`rounded-md px-1.5 py-px text-[.95em] font-semibold ${r.state === "done" ? "bg-[#dcf5e6] text-[#0d5132]" : r.state === "now" ? "bg-[#fdeeb0] text-[#6b4300]" : "bg-slate-100 text-slate-600"}`}>{partName[r.key]}{r.state === "done" ? " ✓" : ""}</span>)}</span> }],
    [{ t: x.agreedDueDate ? dateText(x.agreedDueDate, s.lang) : DASH, nowrap: true }], [x.isFullyPaid ? { t: s.t("paid", "Paid"), tone: "green" } : x.isOverdue ? { t: `${s.t("overdue", "Overdue")} ${x.overdueDays ?? ""}`.trim(), tone: "red" } : x.isDueToday ? { t: s.t("today", "Today"), tone: "yellow" } : { t: s.t("open", "Open"), tone: "blue" }],
  ] as Cell[] }));
  const chip = (on: boolean) => `rounded-lg border px-3 py-1 text-xs font-semibold ${on ? "border-[#1b2660] bg-[#1b2660] text-white" : "border-[#c3cedd] bg-white text-[#0f1b33] hover:bg-indigo-50"}`;
  const paymentsTable = (
    <section className="jbc space-y-2" data-testid="crm-payments">
      <div className="flex flex-wrap items-center gap-1.5">{([["all", s.t("all_bills", "All bills")], ["sale", s.t("sales", "Sales")], ["purchase", s.t("purchase_booking", "Purchase Booking")], ["local", s.t("local_purchase", "Local Purchase")]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} className={chip(kind === k)} onClick={() => setKind(k)}>{l}</button>)}<span className="mx-1 h-5 border-s border-slate-300" />
        {([["all", s.t("all", "All")], ["advance", partName.advance], ["remaining", partName.remaining], ["credit", partName.credit], ["late", s.t("overdue", "Overdue")]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={part === k} className={chip(part === k)} onClick={() => setPart(k)}>{l}</button>)}</div>
      <div className="flex items-center gap-2.5"><h3 className="flex-1">{s.t("payments", "Payments & Recovery")}<em>{pRows.length}</em></h3><TableSettings prefs={pPrefs} title={s.t("payments", "Payments & Recovery")} /></div>
      <CheckTable prefs={pPrefs} head="#1b2f7a" rows={pBody} empty={money === undefined ? s.t("loading", "Loading…") : money === null ? s.t("not_read", "This part could not be read.") : s.t("no_bill", "No bill found.")} />
      {pRows.length > 25 ? <div className="flex justify-end"><GmailPagination total={pRows.length} {...pPage.pager} /></div> : null}</section>
  );

  /* ---------- side ---------- */
  type Nav = { label: string; href: string; icon: LucideIcon; n?: number; on?: boolean; red?: boolean };
  const nav: { title?: string; items: Nav[] }[] = [
    { items: [{ label: s.t("home", "Executive Dashboard"), href: "/dashboard/crm", icon: Home, on: view === "home" }] },
    { title: s.t("g_sales", "Sales"), items: [{ label: s.t("leads", "Leads & Inquiries"), href: "/dashboard/customer-inquiries", icon: UserPlus, n: board ? openLeads : undefined }, { label: s.t("pipeline", "Lead Pipeline"), href: "/dashboard/customer-inquiries/pipeline", icon: Filter }, { label: s.t("stock", "Stock to Offer"), href: "/dashboard/crm/stock-availability", icon: Boxes }] },
    { title: s.t("g_customers", "Customers"), items: [{ label: s.t("customers_table", "Customers table"), href: "/dashboard/crm?view=customers", icon: Users, n: people ? customers.length : undefined, on: view === "customers" }, { label: s.t("customer360", "Customer 360"), href: "/dashboard/crm?report=customer-360", icon: Users }, { label: s.t("old", "Old Customers"), href: "/dashboard/customer-inquiries/reactivation", icon: RotateCcw }] },
    { title: s.t("g_talk", "Conversations"), items: [{ label: s.t("conversations", "All Conversations"), href: "/dashboard/communication-center", icon: MessageCircle }, { label: s.t("calls", "Calls & AI Calls"), href: "/dashboard/customer-inquiries/calls", icon: PhoneCall }, { label: s.t("meetings", "Meetings"), href: "/dashboard/customer-inquiries/intelligence", icon: CalendarDays }] },
    { title: s.t("g_money", "Work and money"), items: [{ label: s.t("due", "Due & Follow-Up"), href: "/dashboard/crm?report=due-followup", icon: Clock, n: money ? late.length : undefined, red: true }, { label: s.t("payments", "Payments & Recovery"), href: "/dashboard/crm?view=payments", icon: CircleDollarSign, n: money ? items.filter((x) => !x.isFullyPaid).length : undefined, on: view === "payments" }, { label: s.t("forecast", "Payables and receivables"), href: "/dashboard/crm?report=payables-receivables", icon: BarChart3 }] },
    { title: s.t("g_reports", "Reports"), items: [{ label: s.t("city", "City & Branch Analysis"), href: "/dashboard/crm?report=city-branch", icon: Building2 }, { label: s.t("team", "Team Performance"), href: "/dashboard/crm?report=team-performance", icon: BarChart3 }, { label: s.t("insights", "AI insights"), href: "/dashboard/crm/insights", icon: Sparkles }, { label: s.t("hub", "All CRM reports"), href: "/dashboard/crm/reports", icon: FileBarChart }] },
  ];
  const tile = (label: string, lines: string[], sub: string, red = false) => <div className={card}><span className="block text-[12.5px] text-[#45536b] dark:text-slate-300">{label}</span>{lines.map((l) => <b key={l} className="block text-[17px] leading-6 text-[#0f1b33] [overflow-wrap:anywhere] dark:text-white"><bdi>{l}</bdi></b>)}<span className={`text-xs ${red ? "font-semibold text-[#b01e16]" : "text-[#45536b] dark:text-slate-300"}`}>{sub}</span></div>;
  const topDue = Object.values(collect.reduce<Record<string, { party: string; currency: string; amount: number }>>((a, x) => { const k = `${x.supplierOrCustomerName}|${x.currency}`; a[k] = { party: x.supplierOrCustomerName, currency: x.currency, amount: (a[k]?.amount ?? 0) + x.outstandingBalance }; return a; }, {})).sort((a, b) => b.amount - a.amount).slice(0, 6), top = (c: string) => Math.max(1, ...topDue.filter((x) => x.currency === c).map((x) => x.amount));
  const wait = (x: unknown) => (x === undefined ? "…" : x === null ? DASH : null);
  return (
    <div dir={s.dir} className="space-y-3" data-testid="crm-board">
      <style dangerouslySetInnerHTML={{ __html: CHECK_CSS + CHECK_PHONE_CSS }} />
      <DemoTopBar icon={<BarChart3 />} title={s.t("title", "CRM Reports")} onBack={() => (view === "home" ? router.back() : router.push("/dashboard/crm"))} backLabel={s.t("back", "Back")}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={s.t("search", "Search customer, bill, phone")} aria-label={s.t("search", "Search customer, bill, phone")} className="h-8 w-full rounded-lg border border-white/40 bg-white px-3 text-xs font-medium text-slate-900 sm:w-60" data-testid="crm-search" />
        <Link href="/dashboard/customer-inquiries" className={demoNewBtn}><Plus className="h-3.5 w-3.5" aria-hidden />{s.t("new_lead", "New Lead")}</Link>
        <Link href="/dashboard/crm/reports" className={demoWhiteBtn}>{s.t("print_reports", "Print reports")}</Link>
      </DemoTopBar>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[222px_minmax(0,1fr)]">
        <nav aria-label={s.t("title", "CRM Reports")} className={`${card} !p-1.5 lg:sticky lg:top-2`}><button type="button" aria-expanded={menu} onClick={() => setMenu(!menu)} className="flex min-h-9 w-full items-center justify-between rounded-[7px] bg-[#1b2660] px-3 text-[13px] font-semibold text-white lg:hidden" data-testid="crm-menu">{nav.flatMap((g) => g.items).find((x) => x.on)?.label}<ChevronDown className={`h-4 w-4 ${menu ? "rotate-180" : ""}`} aria-hidden /></button>{nav.map((g, i) => <div key={i} className={menu ? "" : "max-lg:hidden"}>{g.title ? <div className="px-2.5 pb-1 pt-2.5 text-xs text-[#45536b] dark:text-slate-300">{g.title}</div> : null}{g.items.map((x) => <Link key={x.href} href={x.href as any} aria-current={x.on ? "page" : undefined} className={`flex min-h-8 items-center gap-2.5 rounded-[7px] px-2.5 text-[13px] font-semibold ${x.on ? "bg-[#1b2660] text-white" : "text-[#0f1b33] hover:bg-indigo-50 dark:text-white dark:hover:bg-slate-800"}`}>
          <x.icon className={`h-4 w-4 shrink-0 ${x.on ? "" : "text-[#1d4ed8]"}`} aria-hidden /><span className="flex-1">{x.label}</span>{x.n ? <span className={`rounded-full px-2 text-xs ${x.red ? "bg-[#fde2e0] text-[#8f1d14]" : "bg-[#e4e9fb] text-[#1b2660]"}`}>{x.n}</span> : null}</Link>)}</div>)}</nav>
        <div className="min-w-0 space-y-3">
          {view === "customers" ? customersTable : view === "payments" ? paymentsTable : <>
            <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-5" data-testid="crm-tiles">
              {tile(s.t("customers", "Customers"), [wait(people) ?? String(people?.kpis?.totalCustomers ?? customers.length)], `${people?.kpis?.activeCustomers ?? 0} ${s.t("active", "active")}`)}{tile(s.t("open_leads", "Open leads"), [board ? String(openLeads) : DASH], `${leads.find((x) => x.key === "won")!.rows.length} ${s.t("won", "Won")}`)}
              {tile(s.t("follow_ups", "Follow-ups today"), [wait(people) ?? String(people?.kpis?.followUpsToday ?? 0)], s.t("calls_meetings", "calls and meetings"))}{tile(s.t("payments_due", "Payments due"), [wait(money) ?? String(late.length + today.length)], `${late.length} ${s.t("overdue", "Overdue")}, ${today.length} ${s.t("today", "Today")}`, late.length > 0)}
              {tile(s.t("to_collect", "To collect"), money ? sums(totalsByCurrency(collect)) : [wait(money) ?? DASH], `${collect.length} ${s.t("sale_bills", "sale bills")}`)}</div>
            {board ? <section className={card}><div className="mb-1.5 flex"><h3 className="m-0 flex-1 text-sm font-bold text-[#1b2660] dark:text-indigo-200">{s.t("pipeline", "Lead Pipeline")}</h3><Link href="/dashboard/customer-inquiries/pipeline" className="text-xs font-semibold text-[#1d4ed8] hover:underline">{s.t("open_board", "Open the board")}</Link></div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 xl:grid-cols-7">{leads.map((x) => <Link key={x.key} href="/dashboard/customer-inquiries/pipeline" className={`rounded-md px-3 py-2 text-[#0f1b33] ${x.key === "won" ? "bg-[#cdeedb]" : x.key === "lost" ? "bg-[#e4e8ef]" : "bg-[#dfe8fd] hover:bg-[#d0dcfb]"}`}><span className="block text-xs">{stage[x.key]}</span><b className="text-base">{x.rows.length}</b></Link>)}</div></section> : null}
            {customersTable}
            <div className="grid gap-3 lg:grid-cols-2">
              <section className={card}><div className="mb-1 flex"><h3 className="m-0 flex-1 text-sm font-bold text-[#1b2660] dark:text-indigo-200">{s.t("due", "Due & Follow-Up")}</h3><Link href="/dashboard/crm?report=due-followup" className="text-xs font-semibold text-[#1d4ed8] hover:underline">{s.t("see_all", "See all")}</Link></div>
                {(people?.upcomingFollowUps ?? []).slice(0, 6).map((f: Any) => <div key={f.id} className="flex items-center gap-3 border-t border-slate-200 py-1.5 text-[12.5px]"><div className="min-w-0 flex-1"><b className="block font-semibold"><bdi>{name(f.customerName)}</bdi></b><span className="text-[#45536b] dark:text-slate-300">{[w(f.type), f.dueDate ? dateText(String(f.dueDate).slice(0, 10), s.lang) : ""].filter(Boolean).join(", ")}</span></div><span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${f.status === "Upcoming" ? "bg-[#dfe8fd] text-[#1e3a8a]" : "bg-[#fdeeb0] text-[#6b4300]"}`}>{w(f.status)}</span></div>)}
                {(people?.upcomingFollowUps ?? []).length ? null : <p className="m-0 border-t border-slate-200 py-2 text-[12.5px] text-[#45536b] dark:text-slate-300">{s.t("no_follow", "No follow-up is waiting.")}</p>}</section>
              <section className={card}><div className="mb-1 flex"><h3 className="m-0 flex-1 text-sm font-bold text-[#1b2660] dark:text-indigo-200">{s.t("payments_collect", "Payments to collect")}</h3><Link href="/dashboard/crm?view=payments" className="text-xs font-semibold text-[#1d4ed8] hover:underline">{s.t("see_all", "See all")}</Link></div>
                {topDue.map((x) => <div key={`${x.party}${x.currency}`} className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_auto] items-center gap-3 py-1 text-[12.5px]"><bdi>{name(x.party)}</bdi><span className="h-3 rounded-sm bg-slate-100"><i className="block h-full rounded-sm bg-[#2563eb]" style={{ width: `${Math.max(2, (x.amount / top(x.currency)) * 100)}%` }} /></span><b className="whitespace-nowrap font-semibold"><bdi>{x.currency} {mf(x.amount)}</bdi></b></div>)}
                {topDue.length ? null : <p className="m-0 border-t border-slate-200 py-2 text-[12.5px] text-[#45536b] dark:text-slate-300">{money === undefined ? s.t("loading", "Loading…") : s.t("nothing_due", "Nothing is waiting to be collected.")}</p>}</section>
            </div></>}
        </div>
      </div>
    </div>
  );
}
