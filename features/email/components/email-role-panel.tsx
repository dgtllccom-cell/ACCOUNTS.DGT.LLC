'use client';

import { useEffect, useMemo, useState } from 'react';
import { Building2, Check, Globe2, Plus, Search, Shield, User, Users } from 'lucide-react';
import type { MailRole } from '@/lib/email/recipient-scope';
import type { ErpScreen } from '@/lib/i18n/use-erp-screen';

type Recipient = { id: string; name: string; email: string; role: string | null };

const THEMES = {
  super_admin: { gradient: 'from-rose-600 via-red-600 to-orange-500', Icon: Shield, title: ['role_super_title', 'Super Admin Mail Centre'], note: ['role_super_note', 'Every country and branch mailbox in one place.'] },
  country_admin: { gradient: 'from-blue-700 via-indigo-600 to-sky-500', Icon: Globe2, title: ['role_country_title', 'Country Admin Mail'], note: ['role_country_note', 'Mailboxes and users of your country.'] },
  branch_admin: { gradient: 'from-emerald-700 via-teal-600 to-cyan-500', Icon: Building2, title: ['role_branch_title', 'Branch Admin Mail'], note: ['role_branch_note', 'Your branch mailbox and branch team.'] },
  user: { gradient: 'from-violet-700 via-purple-600 to-fuchsia-500', Icon: User, title: ['role_user_title', 'My Mail'], note: ['role_user_note', 'Send and receive mail for your branch.'] },
} as const;

/** Role-themed banner with the directory of system users this login may email. */
export function EmailRolePanel({ role, screen: s, mailboxCount, onWrite }: {
  role: MailRole;
  screen: ErpScreen;
  mailboxCount: number;
  onWrite: (emails: string[]) => void;
}) {
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const theme = THEMES[role];

  useEffect(() => {
    let alive = true;
    fetch('/api/erp/email/recipients', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => { if (alive) setRecipients(json?.data?.recipients ?? []); })
      .catch(() => { /* the directory stays empty; addresses can still be typed */ });
    return () => { alive = false; };
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? recipients.filter((r) => `${r.name} ${r.email}`.toLowerCase().includes(q)) : recipients;
  }, [recipients, query]);

  const toggle = (email: string) =>
    setPicked((list) => (list.includes(email) ? list.filter((e) => e !== email) : [...list, email]));

  return (
    <section className="rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-800 shadow-sm" data-testid={`email-panel-${role}`}>
      <div className={`bg-gradient-to-r ${theme.gradient} text-white p-4 md:p-5 flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-white/20 flex items-center justify-center"><theme.Icon className="w-5 h-5" /></div>
          <div>
            <h2 className="text-base md:text-lg font-black">{s.t(theme.title[0], theme.title[1])}</h2>
            <p className="text-xs text-white/85">{s.t(theme.note[0], theme.note[1])}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="px-3 py-1.5 rounded-xl bg-white/15">{s.t('mailboxes', 'Mailboxes')}: {mailboxCount}</span>
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
            className="px-3 py-1.5 rounded-xl bg-white text-slate-900 flex items-center gap-1.5 shadow-sm">
            <Users className="w-3.5 h-3.5" />
            {s.t('system_users', 'System users')} ({recipients.length})
          </button>
        </div>
      </div>

      {open && (
        <div className="bg-white dark:bg-slate-900 p-3 md:p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-2.5" />
              <input value={query} onChange={(e) => setQuery(e.target.value)}
                placeholder={s.t('search_users', 'Search users by name or email')}
                className="w-full ps-8 pe-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
            </div>
            <button type="button" disabled={picked.length === 0} onClick={() => { onWrite(picked); setPicked([]); }}
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold disabled:opacity-40 flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5" />
              {s.t('write_to_selected', 'Email selected')} ({picked.length})
            </button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4 max-h-64 overflow-y-auto">
            {shown.map((r) => {
              const on = picked.includes(r.email);
              return (
                <button key={r.id} type="button" onClick={() => toggle(r.email)} aria-pressed={on}
                  className={`text-start p-2.5 rounded-xl border flex items-center gap-2.5 transition ${on ? 'border-slate-900 bg-slate-100 dark:border-white dark:bg-slate-800' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'}`}>
                  <span className={`w-8 h-8 shrink-0 rounded-full bg-gradient-to-br ${theme.gradient} text-white text-[11px] font-bold flex items-center justify-center`}>
                    {on ? <Check className="w-4 h-4" /> : (r.name || r.email).slice(0, 2).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold truncate">{r.name}</span>
                    <span className="block text-[11px] text-slate-500 truncate" dir="ltr">{r.email}</span>
                  </span>
                </button>
              );
            })}
            {shown.length === 0 && <p className="text-xs text-slate-500 p-2">{s.t('no_users', 'No users found')}</p>}
          </div>
        </div>
      )}
    </section>
  );
}
