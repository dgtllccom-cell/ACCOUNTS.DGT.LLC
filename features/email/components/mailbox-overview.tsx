'use client';

import { useCallback, useEffect, useState } from 'react';

export type MailboxCount = { id: string; state: 'ok' | 'no_password' | 'error'; received: number; unread: number; sent: number };

/**
 * Live received / unread / sent counts per mailbox (/api/erp/email/stats), used by the
 * folder pane for each mailbox's unread number and its "password not saved" warning.
 */
export function useMailboxCounts(refreshKey: number) {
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
      // counts stay hidden; mail itself still works
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load, refreshKey]);

  return { counts, loading, reload: load };
}
