"use client";

import { useEffect, useState } from "react";
import { Loader2, MessageSquare, Plus, Trash2, X } from "lucide-react";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { t } from "@/lib/i18n/ui";
import { roleRecipientRows, type RoleWhatsAppGroup } from "@/lib/whatsapp/account-directory";
import type { DirectoryRow } from "@/lib/whatsapp/directory";
import { CONTACT_TYPES, type AccountContact } from "@/lib/whatsapp/account-contacts";

type Owner = { name: string; person: string; company: string; whatsapp: string; mobile: string; email: string; companyContacts: { type: string; value: string }[] };
type Contract = { no: string; type: string; role: string; date: string | null; expiry: string | null; status: string; goods: string };
type AccountCard = { id: string; name: string; accountNumber: string; contacts: AccountContact[]; whatsappGroups: RoleWhatsAppGroup[]; owner: Owner | null; contracts: Contract[] };


/** Accounts with their numbers, owner and contracts. Pick a number to message it; admins can add or change numbers. */
export function AccountCardsDialog({ open, onClose, onChat, onBulk }: { open: boolean; onClose: () => void; onChat: (phone: string, name?: string) => void; onBulk: (recipients: DirectoryRow[]) => void }) {
  const lang = useActiveLanguage();
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const [q, setQ] = useState("");
  const [accounts, setAccounts] = useState<AccountCard[] | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<AccountContact[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      setFailed(false);
      fetch(`/api/erp/whatsapp/erp-accounts?q=${encodeURIComponent(q)}&lang=${lang}`)
        .then((r) => r.json())
        .then((res) => {
          if (!res?.ok) return setFailed(true);
          setAccounts(res.data.accounts);
          setCanEdit(Boolean(res.data.canEdit));
        })
        .catch(() => setFailed(true));
    }, 250);
    return () => clearTimeout(timer);
  }, [open, q, lang]);

  if (!open) return null;
  const selected = accounts?.find((a) => a.id === selectedId) ?? null;
  const label = (type: string) => (/^custom:/i.test(type) ? type.replace(/^custom:\s*/i, "") : tt(`wa.ct_${type.toLowerCase()}`, type));
  const dirty = selected ? JSON.stringify(draft) !== JSON.stringify(selected.contacts) : false;

  function pick(a: AccountCard) {
    setSelectedId(a.id);
    setDraft(a.contacts.map((c) => ({ type: c.type, value: c.value })));
    setMessage(null);
  }

  async function save() {
    if (!selected) return;
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/erp/whatsapp/erp-accounts/${selected.id}/contacts`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contacts: draft }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error?.message ?? String(res.status));
      const saved: AccountContact[] = json.data.contacts;
      setAccounts((prev) => prev?.map((a) => (a.id === selected.id ? { ...a, contacts: saved } : a)) ?? prev);
      setDraft(saved);
      const refreshed = await fetch(`/api/erp/whatsapp/erp-accounts?q=${encodeURIComponent(q)}&lang=${lang}`).then(r => r.json());
      if (refreshed?.ok) setAccounts(refreshed.data.accounts);
      setMessage(tt("wa.acc_saved", "Saved"));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  const chatButton = (phone: string) => (
    <button type="button" onClick={() => { onChat(phone, selected ? (selected.accountNumber ? `${selected.name} (${selected.accountNumber})` : selected.name) : undefined); onClose(); }} title={tt("wa.acc_chat", "Message")} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#25D366]/10 text-[#25D366]">
      <MessageSquare className="h-4 w-4" />
    </button>
  );

  const selectedName = selected ? (selected.accountNumber ? `${selected.name} (${selected.accountNumber})` : selected.name) : "";
  const recipientRows = selected ? roleRecipientRows(selected.whatsappGroups ?? [], selectedName) : [];
  const groupTitle = (role: string) => role === "E" ? tt("wa.dir_account", "Account") : role === "O" ? tt("wa.acc_owner", "Owner") : tt("c360.pr_sec_company", "Company");
  const renderRecipients = () => (
    <div className="space-y-2">
      {(selected?.whatsappGroups ?? []).filter(g => g.numbers.length).map(g => (
        <div key={g.role} className="rounded-lg border border-border p-2">
          <p className="mb-1 text-xs font-semibold">{g.role} · {groupTitle(g.role)} · {tt("wa.ct_whatsapp", "WhatsApp")} ({g.numbers.length})</p>
          {g.numbers.map((phone, i) => <div key={phone} className="flex items-center gap-2 py-1 text-sm"><span className="w-8 text-xs font-semibold text-muted-foreground" dir="ltr">{g.role}{i + 1}</span><span dir="ltr" className="min-w-0 flex-1">{phone}</span>{chatButton(phone)}</div>)}
        </div>
      ))}
      {recipientRows.length ? <button type="button" onClick={() => { onBulk(recipientRows); onClose(); }} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white">{tt("wa.bc_title", "Send to many")} ({recipientRows.length})</button> : <p className="text-xs text-muted-foreground">{tt("wa.acc_none", "Nothing saved yet")}</p>}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" role="dialog" aria-modal="true">
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl bg-card sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-border/50 px-4 py-3">
          <h2 className="text-sm font-semibold">{selected ? selected.name : tt("wa.acc_title", "Accounts")}</h2>
          <div className="flex items-center gap-2">
            {selected ? <button type="button" onClick={() => setSelectedId(null)} className="rounded-md border px-2 py-1 text-xs">{tt("wa.acc_title", "Accounts")}</button> : null}
            <button type="button" onClick={onClose} aria-label={tt("common.close", "Close")}><X className="h-4 w-4" /></button>
          </div>
        </div>

        {!selected ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="p-3">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tt("wa.acc_search2", "Search by name, account number or phone")} className="h-10 w-full rounded-lg border border-border bg-transparent px-3 text-sm" />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {/^\+?[\d\s-]{7,}$/.test(q.trim()) ? (
                <button type="button" onClick={() => { onChat(q.replace(/[\s-]/g, "")); onClose(); }} className="flex w-full items-center gap-2 px-4 py-2 text-start text-sm text-[#128C7E] hover:bg-muted/50" dir="auto">
                  <MessageSquare className="h-4 w-4" /> {tt("wa.acc_msg_number", "Message this number")} <span dir="ltr" className="font-semibold">{q.trim()}</span>
                </button>
              ) : null}
              {failed ? <p className="p-4 text-sm text-red-600">{tt("wa.bc_failed", "Failed")}</p> : null}
              {!accounts && !failed ? <Loader2 className="m-6 h-5 w-5 animate-spin" /> : null}
              {accounts?.length === 0 ? <p className="p-4 text-sm text-muted-foreground">{tt("wa.acc_no_results", "No accounts found")}</p> : null}
              {accounts?.map((a) => (
                <button key={a.id} type="button" onClick={() => pick(a)} className="flex w-full items-center justify-between gap-3 border-t border-border/40 px-4 py-3 text-start hover:bg-muted/50">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{a.name}</span>
                    <span className="block truncate text-xs text-muted-foreground" dir="ltr">{a.accountNumber}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{(a.whatsappGroups ?? []).filter(g => g.numbers.length).map(g => `${g.role}${g.numbers.length}`).join(" · ") || "—"}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
            <p className="text-xs text-muted-foreground">{tt("wa.acc_number", "Account number")}: <span dir="ltr" className="font-medium text-foreground">{selected.accountNumber || "—"}</span></p>

            {renderRecipients()}
            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tt("wa.acc_numbers", "Numbers and emails")}</h3>
              {draft.length === 0 ? <p className="text-sm text-muted-foreground">{tt("wa.acc_none", "Nothing saved yet")}</p> : null}
              {draft.map((c, i) => (
                <div key={i} className="flex items-center gap-2">
                  {canEdit ? (
                    <select value={c.type} onChange={(e) => setDraft(draft.map((d, j) => (j === i ? { ...d, type: e.target.value } : d)))} className="h-9 w-28 shrink-0 rounded-md border border-border bg-transparent px-1 text-sm">
                      {[...CONTACT_TYPES, ...(CONTACT_TYPES.includes(c.type as never) ? [] : [c.type])].map((ty) => <option key={ty} value={ty}>{label(ty)}</option>)}
                    </select>
                  ) : <span className="w-24 shrink-0 text-xs text-muted-foreground">{label(c.type)}</span>}
                  <input value={c.value} readOnly={!canEdit} dir="ltr" onChange={(e) => setDraft(draft.map((d, j) => (j === i ? { ...d, value: e.target.value } : d)))} className="h-9 min-w-0 flex-1 rounded-md border border-border bg-transparent px-2 text-sm" />
                  {canEdit ? <button type="button" onClick={() => setDraft(draft.filter((_, j) => j !== i))} title={tt("wa.acc_remove", "Remove")} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-red-600"><Trash2 className="h-4 w-4" /></button> : null}
                </div>
              ))}
              {canEdit ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button type="button" onClick={() => setDraft([...draft, { type: "WhatsApp", value: "" }])} className="inline-flex h-9 items-center gap-1 rounded-md border px-3 text-sm"><Plus className="h-4 w-4" />{tt("wa.acc_add", "Add number or email")}</button>
                  <button type="button" disabled={!dirty || saving} onClick={save} className="inline-flex h-9 items-center rounded-md bg-slate-900 px-4 text-sm text-white disabled:opacity-50 dark:bg-white dark:text-slate-900">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : tt("wa.acc_save", "Save")}</button>
                  {message ? <span className="text-xs text-muted-foreground">{message}</span> : null}
                </div>
              ) : <p className="text-xs text-muted-foreground">{tt("wa.acc_view_only", "Only an admin can change numbers.")}</p>}
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tt("wa.acc_owner", "Owner")}</h3>
              {selected.owner ? (
                <div className="space-y-1.5 text-sm">
                  <p className="font-medium">{selected.owner.name || selected.owner.person}</p>
                  {[["WhatsApp", selected.owner.whatsapp], ["Mobile", selected.owner.mobile], ["Email", selected.owner.email]]
                    .filter(([, v]) => v)
                    .map(([ty, v], i) => (
                      <div key={i} className="flex items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground">{label(ty)}</span>
                        <span dir="ltr" className="min-w-0 flex-1 truncate text-end">{v}</span>
                      </div>
                    ))}
                </div>
              ) : <p className="text-sm text-muted-foreground">{tt("wa.acc_none", "Nothing saved yet")}</p>}
            </section>

            {selected.owner?.company && <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">C · {tt("c360.pr_sec_company", "Company")}</h3>
              <p className="font-medium">{selected.owner.company}</p>
              {selected.owner.companyContacts.map((c, i) => <div key={i} className="flex items-center justify-between gap-2"><span className="text-xs text-muted-foreground">{label(c.type)}</span><span dir="ltr" className="text-sm">{c.value}</span></div>)}
            </section>}
            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tt("wa.acc_contracts", "Contracts")}</h3>
              {selected.contracts.length === 0 ? <p className="text-sm text-muted-foreground">{tt("wa.acc_none", "Nothing saved yet")}</p> : null}
              {selected.contracts.map((c, i) => (
                <details key={i} className="rounded-lg border border-border/60 p-2 text-sm">
                  <summary className="cursor-pointer font-medium" dir="ltr">{c.no} <span className="text-xs font-normal text-muted-foreground">{c.type} {c.role}</span></summary>
                  <p className="text-xs text-muted-foreground">
                    {[c.status, c.date ? c.date.slice(0, 10) : "", c.expiry ? `${tt("wa.acc_expiry", "Expires")} ${c.expiry.slice(0, 10)}` : "", c.goods].filter(Boolean).join(" · ")}
                  </p>
                  <div className="mt-2">{renderRecipients()}</div>
                </details>
              ))}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
