'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Inbox, Send, RefreshCw, Search } from 'lucide-react';
import { useErpScreen } from '@/lib/i18n/use-erp-screen';
import { MailPageHeader } from '@/components/mail-management/mail-page-header';
import { DemoChip, DemoListBar, DemoTablePanel, demoGhostBtn } from '@/components/design/demo-kit';
import { ErpDateRangeField } from "@/components/ui/erp-date-range-field";

type Box = 'sent' | 'received';

interface ActivityItem {
  id: string;
  mailbox: string;
  branch: string;
  country: string;
  user: string;
  fromEmail: string;
  to: string;
  subject: string;
  preview: string;
  at: string;
}

export function MailActivityView() {
  const s = useErpScreen('mail_activity');
  const [box, setBox] = useState<Box>('sent');
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [mailboxes, setMailboxes] = useState<string[]>([]);
  const [mailbox, setMailbox] = useState('');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const p = new URLSearchParams({ box });
      if (mailbox) p.set('mailbox', mailbox);
      if (q) p.set('q', q);
      if (from) p.set('from', from);
      if (to) p.set('to', to);
      const res = await fetch(`/api/erp/mail-management/activity?${p.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Failed');
      setItems(json.items ?? []);
      setMailboxes(prev => Array.from(new Set([...prev, ...(json.mailboxes ?? [])])));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [box, mailbox, q, from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  const fieldCls =
    'rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm';

  return (
    <div dir={s.dir} className="w-full max-w-none space-y-3 p-3 md:p-4">
      <MailPageHeader
        title={s.t('title', 'Mail Activity')}
        description={s.t('description', 'Every mail sent or received by any branch mailbox — who, and when. Only the Super Admin can see and delete emails.')}
        secondaryAction={
          <button type="button" onClick={() => void load()} className={demoGhostBtn}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {s.t('refresh', 'Refresh')}
          </button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <select value={mailbox} onChange={e => setMailbox(e.target.value)} className={fieldCls} aria-label={s.t('mailbox', 'Mailbox')}>
          <option value="">{s.t('all_mailboxes', 'All mailboxes')}</option>
          {mailboxes.map(m => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <div className="relative w-full sm:w-auto">
          <Search className="pointer-events-none absolute start-2 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder={s.t('search', 'Search subject or address')}
            className={`${fieldCls} w-full ps-8 sm:w-64`}
          />
        </div>
        <ErpDateRangeField from={from} to={to} onChange={(f, t) => { setFrom(f); setTo(t); }} />
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <DemoTablePanel>
        <DemoListBar title={s.t('title', 'Mail Activity')} suffix={mailbox || s.t('all_mailboxes', 'All mailboxes')} count={items.length}>
          <DemoChip on={box === 'sent'} onClick={() => setBox('sent')}>
            <Send className="h-3.5 w-3.5" />
            {s.t('sent_box', 'Sent box')}
          </DemoChip>
          <DemoChip on={box === 'received'} onClick={() => setBox('received')}>
            <Inbox className="h-3.5 w-3.5" />
            {s.t('received_box', 'Received box')}
          </DemoChip>
        </DemoListBar>
        <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="mail-activity-table">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2 text-start">{s.t('col_time', 'Date & time')}</th>
              <th className="px-3 py-2 text-start">{s.t('col_mailbox', 'Mailbox')}</th>
              <th className="px-3 py-2 text-start">{s.t('col_branch', 'Branch / Country')}</th>
              <th className="px-3 py-2 text-start">{box === 'sent' ? s.t('col_user', 'Sent by') : s.t('col_from', 'From')}</th>
              <th className="px-3 py-2 text-start">{s.t('col_to', 'To')}</th>
              <th className="px-3 py-2 text-start">{s.t('col_subject', 'Subject')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map(i => (
              <tr key={i.id} className="border-t border-slate-100 dark:border-slate-800 align-top">
                <td className="px-3 py-2 whitespace-nowrap" dir="ltr">
                  {new Date(i.at).toLocaleString('en-GB', { calendar: 'gregory', numberingSystem: 'latn' } as Intl.DateTimeFormatOptions)}
                </td>
                <td className="px-3 py-2" dir="ltr">{i.mailbox}</td>
                <td className="px-3 py-2">{[i.branch, i.country].filter(Boolean).join(' · ') || '—'}</td>
                <td className="px-3 py-2">
                  {box === 'sent' ? i.user || i.fromEmail : i.fromEmail}
                </td>
                <td className="px-3 py-2" dir="ltr">{i.to}</td>
                <td className="px-3 py-2">
                  <div className="font-semibold">{i.subject}</div>
                  <div className="text-xs text-slate-500">{i.preview}</div>
                </td>
              </tr>
            ))}
            {!loading && items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                  {s.t('empty', 'No mail activity yet.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </DemoTablePanel>
    </div>
  );
}
