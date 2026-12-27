"use client";

import { useMemo, useState } from "react";
import { ArrowRightLeft, Check, FileDown, FileText, Landmark, Pencil, Printer } from "lucide-react";
import { billMoney } from "@/features/clearing-agent/components/customer-order-expense-bills";
import { billKindName, when } from "@/features/clearing-agent/components/order-bill-form";
import { clock, holderFacts, orderRow, placeOfOrder, statusCell, type Order } from "@/features/clearing-agent/components/order-cells";
import { EventText, stageWords } from "@/features/clearing-agent/components/order-stage-words";
import { Facts, PaperView, SideCard, StepList, type PaperAction, type PaperStep } from "@/features/clearing-agent/components/paper-view";
import { apiPost } from "@/lib/api/client";
import { useBranchUserContext } from "@/lib/hooks/use-branch-user-context";
import { orderBills } from "@/lib/clearing/order-expense-bills";
import { orderEvents } from "@/lib/clearing/order-stages";
import { t } from "@/lib/i18n/ui";
import { customerOrderHtml, openCustomerOrderPrint } from "@/lib/reports/customer-order-print";

/** The customer order in the middle as it prints; at the side who entered it, every step with its person and time, and every bill it made. */
export function OrderPaper({ lang, order: o, customer, account, onClose, onSaved, onEdit, onCustoms, onTransfer }: { lang: string; order: Order; customer?: Record<string, any> | null; account?: Record<string, any> | null; onClose: () => void; onSaved?: () => Promise<void> | void; onEdit?: () => void; onCustoms?: () => void; onTransfer?: () => void }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f), r = useMemo(() => orderRow(o), [o]), place = placeOfOrder(lang, o);
  const me = useBranchUserContext().context, [note, setNote] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const who = customer ?? { customer_name: o.customer_name, mobile: o.customer_phone, email: o.customer_email, address: o.customer_address, company_name: o.customer_company }, print = { lang: lang as never, order: o, customer: who, account: account ?? (o.customer_account_no ? { code: o.customer_account_no } : null) };
  const steps: PaperStep[] = r.stages.map((s) => { const w = stageWords(lang, s), h = s.kind === "customs" ? holderFacts(lang, o, s.key.slice(8)) : null; return { key: s.key, title: s.done ? w.done : w.title, state: s.done ? "done" : s === r.now ? "now" : "later", at: s.done ? clock(s.at) : undefined, who: h ? [h.name, h.under, h.code].filter(Boolean).join(", ") : [s.done && s.by ? s.by : s.who, s.where].filter(Boolean).join(", "), note: s.note }; });
  const events = useMemo(() => orderEvents(o).sort((a, b) => b.at.localeCompare(a.at)), [o]), bills = orderBills(o).filter((b) => b.serials);
  const mark = async (key: string, done: boolean) => { setBusy(true); setError(""); try { await apiPost(`/api/erp/clearing-agent/customer-order/${o.id}/office-work`, { action: "progress", key, done, note: note.trim() || undefined }); setNote(""); await onSaved?.(); } catch (e: any) { setError(e?.message || tt("jr_not_saved", "This was not saved. Try again.")); } finally { setBusy(false); } };
  // customs work sent to a user is closed by that user or the Super Admin; the server refuses everyone else
  // a step can be taken back until its own office closed the work
  const last = r.stages.filter((s) => s.done && (s.kind === "move" || s.kind === "customs") && o.progress?.[s.key] && !(s.key.startsWith("customs-") && o.office_tasks?.[s.key.slice(8)])).at(-1), task = r.now?.kind === "customs" ? o.office_tasks?.[r.now.key.slice(8)] : null, mine = !task || task.status === "completed" || Boolean(me && (me.isSuperAdmin || me.userId === task.userId)), can = onSaved && mine && r.now && (r.now.kind === "move" || r.now.kind === "customs") ? r.now : null;
  const actions: PaperAction[] = [
    ...(onEdit ? [{ key: "edit", label: tt("edit_order", "Edit order"), icon: <Pencil />, onSelect: onEdit }] : []),
    { key: "print", label: tt("print_word", "Print"), icon: <Printer />, onSelect: () => void openCustomerOrderPrint(print) }, { key: "pdf", label: tt("pdf_word", "PDF"), icon: <FileDown />, onSelect: () => void openCustomerOrderPrint(print) },
    ...(onCustoms ? [{ key: "customs", label: tt("cf_send_menu", "Transfer to customs form"), icon: <Landmark />, onSelect: onCustoms }] : []), ...(onTransfer ? [{ key: "transfer", label: tt("jr_transfer", "Transfer"), icon: <ArrowRightLeft />, onSelect: onTransfer }] : [])
  ];
  return (
    <PaperView lang={lang} testId="order-paper" title={tt("co_print_title", "Customer Order")} sub={<><span dir="ltr">{o.order_no}</span>{o.customer_name ? `, ${o.customer_name}` : ""}</>} actions={actions} onClose={onClose} mark={`${o.id}${o.updated_at ?? ""}`} html={() => customerOrderHtml(print)}
      side={<>
        <SideCard title={tt("made_by", "Entered By")}><Facts rows={[[tt("user", "User"), o.created_by_name || "—"], [tt("branch", "Branch"), place.branch], [tt("country", "Country"), place.country], [tt("date", "Date"), when(o.created_at)]]} /></SideCard>
        <SideCard title={tt("where_now", "Where It Is Now")}><div className="mb-4 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">{statusCell(lang, r)}</div><StepList steps={steps} />
          {can && <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800"><b className="block">{stageWords(lang, can).title}</b><input aria-label={tt("jr_note", "Note")} placeholder={can.kind === "customs" ? tt("jr_note_customs", "Declaration or gate pass no. (optional)") : tt("jr_note", "Note")} value={note} onChange={(e) => setNote(e.target.value)} className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-900" /><button type="button" data-testid="mark-step" disabled={busy} onClick={() => void mark(can.key, true)} className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3 font-bold text-white hover:bg-blue-800 disabled:opacity-60"><Check className="h-4 w-4" />{stageWords(lang, can).act}</button></div>}
          {last && onSaved && <button type="button" disabled={busy} onClick={() => void mark(last.key, false)} className="mt-3 font-bold text-slate-600 underline hover:text-slate-900 dark:text-slate-300">{tt("undo_step", "Undo")}: {stageWords(lang, last).done}</button>}
          {error && <p role="alert" className="m-0 mt-2 font-bold text-rose-700 dark:text-rose-300">{error}</p>}</SideCard>
        <SideCard title={tt("bills_of_order", "Bills of This Order")} right={<span className="font-semibold text-slate-600 dark:text-slate-400">{tt("n_of_m", "{n} of {m}").replace("{n}", String(bills.filter((b) => b.status === "posted").length)).replace("{m}", String(bills.length))}</span>}>
          {bills.length ? <ul className="m-0 list-none space-y-3 p-0">{bills.map((b) => { const posted = b.status === "posted", begun = Number(b.amount) > 0; return <li key={b.key} className="flex gap-2.5"><i className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${posted ? "bg-emerald-600" : begun ? "bg-amber-400" : "bg-rose-500"}`} /><span className="min-w-0 flex-1"><b className="block">{billKindName(lang, b.type, b.hired)}</b><span className="mt-0.5 block text-slate-600 dark:text-slate-400">{b.partyName}</span><span className="mt-0.5 flex justify-between gap-2"><span className={posted ? "font-semibold text-emerald-700 dark:text-emerald-300" : begun ? "font-semibold text-amber-800 dark:text-amber-300" : "font-semibold text-rose-700 dark:text-rose-300"}>{posted ? tt("st_posted", "Posted") : b.status === "with_admin" ? tt("tab_admin", "In Roznamcha, not posted") : begun ? tt("not_sent", "Not transferred") : tt("amount_not_written", "Amount not written")}</span>{begun && <b className="whitespace-nowrap">{billMoney(b)}</b>}</span></span></li>; })}</ul> : <p className="m-0 text-slate-600 dark:text-slate-400"><FileText className="me-1 inline h-4 w-4" />{tt("no_bills_yet", "No bill yet.")}</p>}</SideCard>
        <SideCard title={tt("jr_messages", "Messages")}><ol className="m-0 max-h-80 list-none space-y-3 overflow-y-auto p-0">{events.map((e) => <li key={e.id}><EventText lang={lang} e={e} /><span className="mt-0.5 block text-slate-600 dark:text-slate-400">{[clock(e.at), e.by].filter(Boolean).join(", ")}</span></li>)}</ol></SideCard>
      </>} />
  );
}
