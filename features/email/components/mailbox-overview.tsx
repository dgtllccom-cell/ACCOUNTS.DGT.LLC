'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, RotateCw } from 'lucide-react';
import type { ErpScreen } from '@/lib/i18n/use-erp-screen';

export type MailboxCount = { id: string; state: 'ok' | 'no_password' | 'error'; received: number; unread: number; sent: number };

type Box = { id: string; emailAddress: string; displayName: string };

/** One card per mailbox with its live received / sent counts; clicking a card opens that mailbox. */
export function MailboxOverview({ mailboxes, selectedId, onSelect, screen: s, refreshKey }: {
  mailboxes: Box[];
  selectedId: string;
  onSelect: (id: string) => void;
  screen: ErpScreen;
  refreshKey: number;
}) {
  const [counts, setCounts] = useState<Record<string, MailboxCount>>({});
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/erp/email/stats', { credentials: 'include', signal: AbortSignal.timeout(40000) });
      if (res.ok) {
        const json = await res.json();
        const list: MailboxCount[] = json?.data?.mailboxes ?? [];
        setCounts(Object.fromEntries(list.map((c) => [c.id, c])));
      }
    } catch {
      // the cards show a dash; mail itself still works
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load, refreshKey]);

  const known = Object.values(counts).filter((c) => c.state === 'ok');
  const total = (key: 'received' | 'sent') => (known.length ? known.reduce((sum, c) => sum + c[key], 0) : '—');

  return (
    <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 md:p-4 space-y-3" data-testid="mailbox-overview">
      <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
        <h3 className="text-sm font-black me-auto">{s.t('mailboxes', 'Mailboxes')} ({mailboxes.length})</h3>
        <span className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
          <ArrowDownLeft className="w-3.5 h-3.5" />{s.t('total_received', 'Total received')}: {total('received')}
        </span>
        <span className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
          <ArrowUpRight className="w-3.5 h-3.5" />{s.t('total_sent', 'Total sent')}: {total('sent')}
        </span>
        <button type="button" onClick={() => void load()} title={s.t('refresh', 'Refresh')} aria-label={s.t('refresh', 'Refresh')}
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
          <RotateCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="grid gap-2 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        {mailboxes.map((mb) => {
          const c = counts[mb.id];
          const on = mb.id === selectedId;
          const show = (n: number | undefined) => (c?.state === 'ok' ? n : loading ? '…' : '—');
          return (
            <button key={mb.id} type="button" onClick={() => onSelect(mb.id)} aria-pressed={on}
              className={`text-start rounded-xl border p-3 transition ${on ? 'border-red-500 ring-2 ring-red-500/20 bg-red-50/50 dark:bg-red-950/20' : 'border-slate-200 dark:border-slate-700 hover:border-slate-400'}`}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 me-auto">
                  <div className="text-xs font-bold truncate">{mb.displayName}</div>
                  <div className="text-[11px] text-slate-500 truncate" dir="ltr">{mb.emailAddress}</div>
                </div>
                {c?.state === 'ok' && c.unread > 0 && (
                  <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-600 text-white">{s.t('unread', 'Unread')}: {c.unread}</span>
                )}
              </div>
              {c && c.state !== 'ok' ? (
                <div className="mt-2 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  {c.state === 'no_password' ? s.t('box_no_password', 'Password not saved yet') : s.t('box_no_connect', 'Could not connect')}
                </div>
              ) : (
                <div className="mt-2 flex gap-4 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1"><ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />{s.t('received', 'Received')} <b className="text-sm text-slate-900 dark:text-white">{show(c?.received)}</b></span>
                  <span className="flex items-center gap-1"><ArrowUpRight className="w-3.5 h-3.5 text-blue-600" />{s.t('sent', 'Sent')} <b className="text-sm text-slate-900 dark:text-white">{show(c?.sent)}</b></span>
                </div>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
