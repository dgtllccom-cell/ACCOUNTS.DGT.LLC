"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Building2, Mail, Pencil, Phone, Plus, Save, UserPlus, Users, X } from "lucide-react";
import { demoNewBtn } from "@/components/design/demo-kit";
import { SearchSelect } from "@/components/ui/search-select";
import { ClearingBand } from "@/features/clearing-agent/components/clearing-band";
import { JournalTable, Legend, LevelTabs, Tip, mono, soft, useLevel, type Head } from "@/features/clearing-agent/components/journal-table";
import { OrderMenu } from "@/features/clearing-agent/components/order-menu";
import { useDialogFocus } from "@/features/clearing-agent/components/paper-view";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { useBranchUserContext } from "@/lib/hooks/use-branch-user-context";
import { apiGet, apiPatch, apiPost } from "@/lib/api/client";
import { t } from "@/lib/i18n/ui";
import { mayAddAgent, mayChangeAgent } from "@/lib/clearing/agent-rights";
import type { ClearingAgentRow } from "@/lib/repositories/clearing-agents-repository";

/** An agent with the names behind its ids. */
export type AgentLine = ClearingAgentRow & { country_name?: string | null; branch_name?: string | null; created_by_name?: string | null };
const day = (v: unknown) => { const d = new Date(String(v || "")); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); };

/** The list of the clearing agents in the register design: the Super Admin sees them by country and branch, a country by its branches, a branch as one list. */
/** A login bound to its own agent changes that agent only: the server refuses it a new one. */
export function ClearingAgentListView({ initialAgents: agents }: { initialAgents: AgentLine[] }) {
  const lang = useActiveLanguage(), tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f), router = useRouter(), me = useBranchUserContext().context, { levels, level, setLevel } = useLevel(me), mayAdd = mayAddAgent(me), /* a login bound to its own agents is sent only those */ who = me && { ...me, clearingAgentIds: agents.map((a) => a.id) }, [find, setFind] = useState("");
  const words = find.trim().toLowerCase(), code = (a: AgentLine) => a.clearing_agent_code || a.code || "—", active = (a: AgentLine) => (a.status || "active") === "active", whole = (a: AgentLine) => Boolean(a.phone && a.contact_person && a.head_office_country_id);
  const rows = agents.filter((a) => !words || [a.name, code(a), a.contact_person, a.phone, a.email, a.country_name, a.branch_name, a.created_by_name].join(" ").toLowerCase().includes(words));
  const gA = tt("ag_agent", "Agent"), gC = tt("ag_contact", "Contact"), gS = tt("band_status", "Status");
  const heads: Head[] = [{ group: gA, label: tt("ag_code", "Agent Code") }, { group: gA, label: tt("ag_name", "Agent Name"), width: 170 }, { group: gA, label: tt("ag_kind", "Kind") }, { group: gA, label: tt("country", "Country"), width: 110 }, { group: gC, label: tt("ag_person", "Contact Person"), width: 130 }, { group: gC, label: tt("phone", "Phone") }, { group: gC, label: tt("email", "Email") }, { group: gS, label: tt("made_in_branch", "Made in Branch"), sub: tt("made_by", "Entered By"), width: 130 }, { group: gS, label: tt("common_status", "Status") }];
  const words3 = { red: tt("ag_inactive", "Not active"), yellow: tt("ag_missing", "Details missing"), done: tt("ag_active", "Active") };
  const [form, setForm] = useState<AgentLine | "new" | null>(null), missing = <span className="font-semibold text-rose-700 dark:text-rose-300">{tt("not_written", "Not written")}</span>;
  return (
    <div data-no-hover-title className="space-y-3 text-slate-900 dark:text-white" data-testid="agent-list">
      <ClearingBand lang={lang} title={tt("ag_list", "Clearing Agent List")} icon={<Users />} search={find} onSearch={setFind} searchPlaceholder={tt("ag_find", "Search name, code, phone, country or branch")} onRefresh={() => router.refresh()} printId="agent-list-table" below={<><span className="text-xs font-bold text-white">{rows.length} {tt("ag_agents", "agents")}</span><span className="ms-auto flex flex-wrap items-center gap-2 text-white"><LevelTabs lang={lang} levels={levels} level={level} onLevel={setLevel} /><Legend words={words3} /></span></>}
        menu={!mayAdd ? [] : [{ key: "agent-account", label: tt("cf_new_account", "New agent account"), icon: <UserPlus className="h-4 w-4" />, onSelect: () => router.push("/dashboard/accounts/setup" as never) }]}>
        {mayAdd && <button type="button" data-testid="new-agent" onClick={() => setForm("new")} className={demoNewBtn}><Plus className="h-4 w-4" />{tt("new_word", "New")}</button>}
      </ClearingBand>
      {!rows.length ? <p className="m-0 rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">{agents.length ? tt("ag_no_match", "No agent matches.") : tt("ag_empty", "No agent yet. Press New to enter one.")}</p>
        : <JournalTable lang={lang} id="agent-list-table" testId="agent-row" title={tt("ag_list", "Clearing Agent List")} heads={heads} rows={rows} keyOf={(a) => a.id} level={level} noBar onOpen={(a) => { if (mayChangeAgent(who, a.id)) setForm(a); }}
          words={words3} tone={(a) => (!active(a) ? "red" : whole(a) ? "done" : "yellow")}
          place={(a) => ({ country: a.country_name || tt("no_country_yet", "No country yet"), branch: a.branch_name || a.created_by_name || tt("no_branch_yet", "No branch yet") })}
          menu={(a) => mayChangeAgent(who, a.id) && <OrderMenu lang={lang} items={[{ label: tt("edit", "Edit"), icon: <Pencil />, onSelect: () => setForm(a) }]} />}
          cells={(a) => [<b key="c" dir="ltr" className={`${mono} text-blue-800 dark:text-blue-300`}>{code(a)}</b>, <Tip key="n" className="font-bold" title={a.name} rows={[[tt("ag_code", "Agent Code"), code(a)], [tt("ag_person", "Contact Person"), a.contact_person], [tt("phone", "Phone"), a.phone], [tt("email", "Email"), a.email], [tt("country", "Country"), a.country_name], [tt("made_by", "Entered By"), a.created_by_name], [tt("date", "Date"), day(a.created_at)], [tt("remarks", "Remarks"), a.notes]]}>{a.name}</Tip>,
            <span key="k" className="flex items-center gap-1.5">{a.company_id ? <Building2 className="h-4 w-4 text-slate-500" /> : <Users className="h-4 w-4 text-slate-500" />}{a.company_id ? tt("company", "Company") : tt("ag_person_kind", "Person")}</span>, a.country_name || missing, a.contact_person || missing,
            a.phone ? <a key="p" href={`tel:${a.phone}`} dir="ltr" onClick={(e) => e.stopPropagation()} className="flex w-fit items-center gap-1 whitespace-nowrap hover:text-blue-700"><Phone className="h-3 w-3" />{a.phone}</a> : missing, a.email ? <span key="e" dir="ltr" className="flex items-center gap-1"><Mail className="h-3 w-3 shrink-0" />{a.email}</span> : "—",
            <span key="b"><b>{a.branch_name || "—"}</b><span className={soft}>{[a.created_by_name, day(a.created_at)].filter(Boolean).join(", ")}</span></span>, <b key="s" className={active(a) ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}>{active(a) ? tt("ag_active", "Active") : tt("ag_inactive", "Not active")}</b>]} />}
      {form && <AgentForm lang={lang} agent={form === "new" ? null : form} onClose={() => setForm(null)} onSaved={() => { setForm(null); router.refresh(); }} />}
    </div>
  );
}

/** One agent: name, country and contact. His ledger account is made in New Account, like every account of the ERP. */
function AgentForm({ lang, agent, onClose, onSaved }: { lang: string; agent: AgentLine | null; onClose: () => void; onSaved: () => void }) {
  const tt = (k: string, f: string) => t(lang as never, `com.${k}` as never, f);
  const dialog = useDialogFocus<HTMLDivElement>();
  const [v, setV] = useState({ name: agent?.name ?? "", headOfficeCountryId: agent?.head_office_country_id ?? "", contactPerson: agent?.contact_person ?? "", phone: agent?.phone ?? "", email: agent?.email ?? "", status: agent?.status ?? "active", notes: agent?.notes ?? "" });
  const [countries, setCountries] = useState<Array<{ id: string; name: string }>>([]), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => { let live = true; apiGet<{ countries?: Array<{ id: string; name: string }> }>("/api/erp/locations/countries?all=true").then((d) => { if (live) setCountries(d.countries ?? []); }).catch(() => null); return () => { live = false; }; }, []);
  const save = async () => {
    if (!v.name.trim()) { setError(tt("ag_need_name", "Write the name of the agent.")); return; }
    setBusy(true); setError("");
    try { const body = { ...v, headOfficeCountryId: v.headOfficeCountryId || null }; if (agent) await apiPatch(`/api/erp/clearing-agents/${agent.id}`, body); else await apiPost("/api/erp/clearing-agents", { ...body, originalLanguage: lang }); onSaved(); } catch (e) { setError((e as Error)?.message || tt("jr_not_saved", "This was not saved. Try again.")); setBusy(false); }
  };
  const cap = "mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-300", box = "h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800";
  const field = (k: "name" | "contactPerson" | "phone" | "email", label: string, type = "text") => <label><span className={cap}>{label}</span><input data-testid={`agent-${k}`} type={type} dir={k === "phone" || k === "email" ? "ltr" : "auto"} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={box} /></label>;
  return createPortal(
    <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={tt("ag_agent", "Agent")} data-testid="agent-form" className="outline-none fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-slate-900/50 p-3" dir={["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr"} onKeyDown={(e) => e.key === "Escape" && !e.defaultPrevented && onClose()}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="w-full max-w-2xl rounded-2xl bg-white text-xs text-slate-900 dark:bg-slate-900 dark:text-white">
        <header className="flex items-center gap-2 rounded-t-2xl bg-blue-900 px-4 py-3 text-white"><Users className="h-5 w-5" /><h2 className="m-0 me-auto text-sm font-bold">{agent ? agent.name : tt("ag_new", "New Agent")}{agent && <span className="ms-2 font-mono text-xs font-normal text-blue-200" dir="ltr">{agent.clearing_agent_code || agent.code}</span>}</h2><button type="button" aria-label={tt("close", "Close")} onClick={onClose} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-blue-800"><X className="h-4 w-4" /></button></header>
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          {field("name", `${tt("ag_name", "Agent Name")} *`)}
          <SearchSelect label={tt("country", "Country")} value={v.headOfficeCountryId} placeholder={tt("ag_pick_country", "Select country...")} options={countries.map((c) => ({ value: c.id, label: c.name }))} onValueChange={(id) => setV({ ...v, headOfficeCountryId: id })} />
          {field("contactPerson", tt("ag_person", "Contact Person"))}{field("phone", tt("phone", "Phone"), "tel")}{field("email", tt("email", "Email"), "email")}
          <label><span className={cap}>{tt("common_status", "Status")}</span><select value={v.status} onChange={(e) => setV({ ...v, status: e.target.value })} className={box}><option value="active">{tt("ag_active", "Active")}</option><option value="inactive">{tt("ag_inactive", "Not active")}</option></select></label>
          <label className="sm:col-span-2"><span className={cap}>{tt("remarks", "Remarks")}</span><textarea rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800" /></label>
          <p className="m-0 text-slate-600 sm:col-span-2 dark:text-slate-300">{tt("ag_account_note", "The agent's ledger account is made in New Entry, New Account.")}</p>
        </div>
        {error && <p role="alert" className="m-0 px-4 pb-3 font-bold text-rose-700 dark:text-rose-300">{error}</p>}
        <footer className="flex justify-end gap-2 border-t border-slate-200 p-4 dark:border-slate-800"><button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-300 px-4 font-bold dark:border-slate-700">{tt("cancel", "Cancel")}</button><button type="submit" data-testid="agent-save" disabled={busy} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-4 font-bold text-white hover:bg-blue-800 disabled:opacity-60"><Save className="h-4 w-4" />{tt("save", "Save")}</button></footer>
      </form>
    </div>, document.body);
}
