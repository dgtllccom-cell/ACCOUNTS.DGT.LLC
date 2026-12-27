'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, Search, X } from 'lucide-react';
import type { MailRole } from '@/lib/email/recipient-scope';
import type { ErpScreen } from '@/lib/i18n/use-erp-screen';
import { avatarColour } from './outlook/outlook-ui';

type Recipient = { id: string; name: string; email: string; role: string | null };

/** Title of the mail scope for each role (shown at the top of the folder pane). */
export const ROLE_TITLE: Record<MailRole, [string, string]> = {
  super_admin: ['role_super_title', 'Super Admin Mail Centre'],
  country_admin: ['role_country_title', 'Country Admin Mail'],
  branch_admin: ['role_branch_title', 'Branch Admin Mail'],
  user: ['role_user_title', 'My Mail'],
};

/** System users this login may email (from /api/erp/email/recipients). */
export function useMailRecipients() {
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  useEffect(() => {
    let alive = true;
    fetch('/api/erp/email/recipients', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => { if (alive) setRecipients(json?.data?.recipients ?? []); })
      .catch(() => { /* the directory stays empty; addresses can still be typed */ });
    return () => { alive = false; };
  }, []);
  return recipients;
}

/** People pane: pick system users and start a new mail to them. */
export function SystemUsersPanel({ role, screen: s, recipients, onWrite, onClose }: {
  role: MailRole;
  screen: ErpScreen;
  recipients: Recipient[];
  onWrite: (emails: string[]) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? recipients.filter((r) => `${r.name} ${r.email}`.toLowerCase().includes(q)) : recipients;
  }, [recipients, query]);

  const toggle = (email: string) =>
    setPicked((list) => (list.includes(email) ? list.filter((e) => e !== email) : [...list, email]));

  return (
    <section className="flex h-full flex-col" data-testid={`email-panel-${role}`}>
      <div className="flex shrink-0 items-center gap-2 border-b border-[#e5e7eb] px-4 py-3 dark:border-slate-800">
        <h3 className="flex-1 text-base font-semibold">{s.t('system_users', 'System users')} ({recipients.length})</h3>
        <button type="button" onClick={onClose} aria-label={s.tGlobal('mailx.close', 'Close')} className="rounded p-1 text-slate-500 hover:bg-[#e8eef7] dark:hover:bg-slate-800">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 px-4 py-3">
        <div className="relative min-w-[180px] flex-1">
          <Search className="absolute start-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder={s.t('search_users', 'Search users by name or email')}
            className="w-full rounded-md border border-[#d1d5db] bg-white py-2 pe-3 ps-8 text-sm dark:border-slate-700 dark:bg-slate-900" />
        </div>
        <button type="button" disabled={picked.length === 0} onClick={() => { onWrite(picked); setPicked([]); }}
          className="flex items-center gap-1.5 rounded-md bg-[#0f6cbd] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
          <Plus className="h-4 w-4" />
          {s.t('write_to_selected', 'Email selected')} ({picked.length})
        </button>
      </div>
      <div className="grid min-h-0 flex-1 content-start gap-2 overflow-y-auto px-4 pb-4 sm:grid-cols-2">
        {shown.map((r) => {
          const on = picked.includes(r.email);
          return (
            <button key={r.id} type="button" onClick={() => toggle(r.email)} aria-pressed={on}
              className={`flex items-center gap-2.5 rounded-lg border p-2.5 text-start transition ${on ? 'border-[#0f6cbd] bg-[#dbeafe] dark:bg-slate-800' : 'border-[#e5e7eb] hover:bg-[#f5f8fc] dark:border-slate-700 dark:hover:bg-slate-800/60'}`}>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${avatarColour(r.email)}`}>
                {on ? <Check className="h-4 w-4" /> : (r.name || r.email).slice(0, 2).toUpperCase()}
              </span>
              <span className="min-w-0">
                <span className="block break-words text-sm font-semibold">{r.name}</span>
                <span className="block break-all text-xs text-slate-500" dir="ltr">{r.email}</span>
              </span>
            </button>
          );
        })}
        {shown.length === 0 && <p className="p-2 text-sm text-slate-500">{s.t('no_users', 'No users found')}</p>}
      </div>
    </section>
  );
}
