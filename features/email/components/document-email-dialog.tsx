'use client';

import { useEffect, useState } from 'react';
import { CheckCheck, ExternalLink, FileText, Mail, Send, X } from 'lucide-react';
import { useErpScreen } from '@/lib/i18n/use-erp-screen';

export type EmailDocument = { blob: Blob; filename: string; title: string; message?: string };

type Mailbox = { id: string; emailAddress: string; displayName: string; isActive: boolean; hasPassword?: boolean };
type Recipient = { id: string; name: string; email: string };

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** Mail-app style compose window for a generated PDF. Nothing is sent until the user presses Send. */
export function DocumentEmailDialog({ doc, onClose }: { doc: EmailDocument; onClose: () => void }) {
  const s = useErpScreen('email_system');
  const [mailboxes, setMailboxes] = useState<Mailbox[]>([]);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  // why there is nothing to choose: still reading, no mailbox for this person, or none with a saved password
  const [boxes, setBoxes] = useState<'reading' | 'ok' | 'none' | 'no_password' | 'failed'>('reading');
  const [fromId, setFromId] = useState('');
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState(doc.title);
  const [message, setMessage] = useState(doc.message || s.t('doc_message', 'Please find the attached document.'));
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    const url = URL.createObjectURL(doc.blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [doc]);

  useEffect(() => {
    const read = (path: string) => fetch(path, { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    void read('/api/erp/email/accounts').then((json) => {
      // only mailboxes that can actually send: active and with a saved password
      const all: Mailbox[] = json?.data?.accounts ?? [];
      const list = all.filter((m) => m.isActive && m.hasPassword);
      setMailboxes(list);
      setBoxes(!json ? 'failed' : list.length ? 'ok' : all.length ? 'no_password' : 'none');
      setFromId((current) => current || list[0]?.id || '');
    });
    void read('/api/erp/email/recipients').then((json) => setRecipients(json?.data?.recipients ?? []));
  }, []);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!fromId || !to.trim()) return;
    setState('sending');
    setError(null);
    try {
      const res = await fetch(`/api/erp/email/${fromId}/send`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: to.trim(),
          subject: subject.trim() || doc.title,
          body: message || doc.title,
          attachments: [{ filename: doc.filename, contentType: 'application/pdf', content: await toBase64(doc.blob) }],
        }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json?.error || `Server error (${res.status})`);
      }
      setState('sent');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setState('idle');
    }
  };

  const q = { to: encodeURIComponent(to.trim()), su: encodeURIComponent(subject), body: encodeURIComponent(message) };
  const external = [
    { label: 'Gmail', href: `https://mail.google.com/mail/?view=cm&fs=1&to=${q.to}&su=${q.su}&body=${q.body}` },
    { label: 'Outlook / Hotmail', href: `https://outlook.live.com/mail/0/deeplink/compose?to=${q.to}&subject=${q.su}&body=${q.body}` },
    { label: s.t('mail_app', 'Mail app'), href: `mailto:${q.to}?subject=${q.su}&body=${q.body}` },
  ];
  const row = 'flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 py-2';
  const input = 'flex-1 min-w-0 bg-transparent text-sm outline-none';

  return (
    <div dir={s.dir} className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3" role="dialog" aria-modal="true" data-testid="document-email-dialog">
      <div className="w-full max-w-3xl max-h-[94vh] flex flex-col rounded-2xl overflow-hidden bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-slate-900 to-slate-700 text-white px-4 py-3">
          <span className="flex items-center gap-2 text-sm font-bold"><Mail className="w-4 h-4" />{s.t('new_message', 'New message')}</span>
          <button type="button" onClick={onClose} aria-label={s.t('cancel', 'Cancel')} className="p-1 rounded-lg hover:bg-white/15"><X className="w-4 h-4" /></button>
        </div>

        <form onSubmit={send} className="overflow-y-auto px-4 py-2">
          <label className={row}>
            <span className="w-16 text-xs font-bold text-slate-500">{s.t('from_label', 'From')}</span>
            <select value={fromId} onChange={(e) => setFromId(e.target.value)} className={input}>
              {mailboxes.map((m) => <option key={m.id} value={m.id}>{m.displayName} &lt;{m.emailAddress}&gt;</option>)}
            </select>
          </label>
          {boxes !== 'ok' && boxes !== 'reading' && (
            <p role="alert" data-testid="no-mailbox" className="my-2 rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
              {boxes === 'failed' ? s.t('mailboxes_failed', 'The mailboxes could not be read. Close this window and try again.')
                : boxes === 'none' ? s.t('mailboxes_none', 'No mailbox is linked to your branch yet. The Super Admin adds it in Mail Management.')
                : s.t('mailboxes_no_password', 'Your mailbox has no saved password yet, so it cannot send. The Super Admin saves it in Mail Management.')}
              {boxes !== 'failed' && <> <a href="/dashboard/mail-management" target="_blank" rel="noreferrer" className="underline">{s.t('open_mail_management', 'Open Mail Management')}</a></>}
            </p>
          )}
          <label className={row}>
            <span className="w-16 text-xs font-bold text-slate-500">{s.t('to_label', 'To')}</span>
            <input required dir="ltr" list="erp-mail-users" value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@example.com" className={input} />
            <datalist id="erp-mail-users">{recipients.map((r) => <option key={r.id} value={r.email}>{r.name}</option>)}</datalist>
          </label>
          <label className={row}>
            <span className="w-16 text-xs font-bold text-slate-500">{s.t('subject', 'Subject')}</span>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} className={`${input} font-semibold`} />
          </label>
          <textarea rows={5} value={message} onChange={(e) => setMessage(e.target.value)} className="w-full bg-transparent text-sm outline-none py-3 resize-y" />

          <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden mb-3">
            <a href={previewUrl} download={doc.filename} className="flex items-center gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-800">
              <FileText className="w-4 h-4 text-red-600" />
              <span className="text-xs font-bold truncate" dir="ltr">{doc.filename}</span>
              <span className="ms-auto text-[11px] text-slate-500" dir="ltr">{Math.max(1, Math.round(doc.blob.size / 1024))} KB</span>
            </a>
            {previewUrl && <iframe src={previewUrl} title={doc.filename} className="w-full h-56 border-0 bg-slate-100" />}
          </div>

          {error && <p className="mb-2 rounded-xl bg-red-50 text-red-700 text-xs font-semibold p-3">{error}</p>}
          {state === 'sent' && (
            <p className="mb-2 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold p-3 flex items-center gap-2">
              <CheckCheck className="w-4 h-4" />{s.t('doc_sent', 'Email sent')}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 py-2">
            <button type="submit" disabled={state !== 'idle' || !fromId} className="flex items-center gap-2 rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-bold px-6 py-2.5">
              <Send className="w-4 h-4" />{state === 'sending' ? s.t('sending', 'Sending...') : s.t('send_message', 'Send Message')}
            </button>
            <span className="ms-auto flex flex-wrap items-center gap-1.5">
              {external.map((link) => (
                <a key={link.label} href={link.href} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800">
                  {link.label}<ExternalLink className="w-3 h-3" />
                </a>
              ))}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 pb-2">{s.t('external_attach_note', 'Gmail, Outlook and the mail app do not receive the file automatically: attach the downloaded PDF there.')}</p>
        </form>
      </div>
    </div>
  );
}
