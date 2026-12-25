'use client';

import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Mail,
  Send,
  Inbox,
  Archive,
  Trash2,
  Star,
  Plus,
  CheckSquare,
  Square,
  RotateCw,
  Search,
  Paperclip,
  Reply,
  Forward,
  FileText,
  X,
  CheckCheck,
  SendHorizontal
} from 'lucide-react';
import { useErpScreen } from '@/lib/i18n/use-erp-screen';
import type { ErpSession } from '@/lib/auth/session';
import { MailNavTabs } from '@/components/mail-management/mail-nav-tabs';
import { mailRoleOf } from '@/lib/email/recipient-scope';
import { EmailRolePanel } from './email-role-panel';
import { MailboxOverview } from './mailbox-overview';
import { MessageAttachments } from './message-attachments';
import type { MailAttachment } from '@/lib/email/mail-mime';
import { mailPreview, newestMailFirst, splitMailBody } from '@/lib/email/mail-display';

export interface EmailWorkspaceProps {
  session?: ErpSession | null;
}

interface MailboxAccount {
  id: string;
  emailAddress: string;
  displayName: string;
  countryName: string | null;
  cityBranchName: string | null;
  countryBranchName: string | null;
  scope: string;
  isActive: boolean;
  emailStatus: string;
  smtpStatus: string;
}

interface EmailItem {
  id: string;
  senderName: string;
  senderEmail: string;
  recipientEmail: string;
  subject: string;
  preview: string;
  date: string;
  fullDate: string;
  timestamp: number;
  isRead: boolean;
  isStarred: boolean;
  hasAttachment: boolean;
  folder: 'inbox' | 'sent' | 'drafts' | 'starred' | 'archive' | 'trash';
  avatarInitials: string;
  avatarBg: string;
  body: string;
  attachments: MailAttachment[];
}


export function EmailWorkspace({ session }: EmailWorkspaceProps) {
  const s = useErpScreen('email_system');

  // Load accounts from API
  const [allMailboxes, setAllMailboxes] = useState<MailboxAccount[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);

  const [accountLoadFailed, setAccountLoadFailed] = useState(false);
  const fetchAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    setAccountLoadFailed(false);
    try {
      const response = await fetch('/api/erp/email/accounts', { credentials: 'include' });
      if (!response.ok) throw new Error('Mailbox list request failed');
      const data = await response.json();
      const accounts = data.data?.accounts;
      if (!Array.isArray(accounts)) throw new Error('Invalid mailbox list');
      setAllMailboxes(accounts);
    } catch (err) {
      console.error('Failed to load email accounts:', err);
      setAccountLoadFailed(true);
    } finally {
      setLoadingAccounts(false);
    }
  }, []);
  useEffect(() => { void fetchAccounts(); }, [fetchAccounts]);

  // The API is authoritative; display only its active, already-scoped rows.
  const availableMailboxes = useMemo(() => allMailboxes.filter(m => m.isActive), [allMailboxes]);
  // Selected Mailbox state - default to first available
  const [selectedMailboxId, setSelectedMailboxId] = useState<string>('');

  // Active folder tab
  const [activeFolder, setActiveFolder] = useState<'inbox' | 'sent' | 'drafts' | 'starred' | 'archive' | 'trash'>('inbox');

  // Search query
  const [searchQuery, setSearchQuery] = useState('');

  // Selected email messages (Real IMAP data only)
  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const [selectedEmailIds, setSelectedEmailIds] = useState<string[]>([]);
  const [loadingEmails, setLoadingEmails] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);

  const mailLoad = useRef(0);
  const mailRequestInFlight = useRef(false);
  const loadedOlder = useRef(false);
  const [nextBeforeUid, setNextBeforeUid] = useState<number | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const viewKey = `${selectedMailboxId}:${activeFolder}`;
  const currentView = useRef(viewKey);
  currentView.current = viewKey;

  // Load the live folder. Older pages append by UID and never replace the message being read.
  const fetchRealEmails = useCallback(async (options: { beforeUid?: number; background?: boolean } = {}) => {
    const { beforeUid, background } = options;
    const older = beforeUid !== undefined;
    if (currentView.current !== viewKey || mailRequestInFlight.current) return;
    if (background && (loadedOlder.current || document.visibilityState !== 'visible')) return;
    const loadId = ++mailLoad.current;
    if (!older && !background) {
      setNextBeforeUid(null);
      loadedOlder.current = false;
      setOlderFailed(false);
      setRefreshFailed(false);
      setEmailError(null);
    }
    if (!selectedMailboxId) {
      setLoadingEmails(false);
      setEmails([]);
      setSelectedEmailId(null);
      return;
    }

    const fail = (message: string) => {
      if (older) { setOlderFailed(true); return; }
      if (background) { setRefreshFailed(true); return; }
      setEmailError(message);
      setEmails([]);
      setSelectedEmailId(null);
    };

    mailRequestInFlight.current = true;
    try {
      if (older) { setLoadingOlder(true); setOlderFailed(false); }
      else if (!background) setLoadingEmails(true);

      const mailbox = availableMailboxes.find(m => m.id === selectedMailboxId);
      if (!mailbox) {
        fail(s.t('box_no_connect', 'Could not connect'));
        return;
      }

      const query = new URLSearchParams({ folder: activeFolder });
      if (older) query.set('beforeUid', String(beforeUid));
      const response = await fetch(
        `/api/erp/email/${selectedMailboxId}/fetch?${query}`,
        { credentials: 'include', signal: AbortSignal.timeout(45000) }
      );

      if (loadId !== mailLoad.current) return;
      if (!response.ok) {
        const problem = await response.json().catch(() => ({}));
        if (loadId !== mailLoad.current) return;
        fail(problem.code === 'no_password'
          ? s.t('box_no_password', 'Password not saved yet')
          : s.t('box_no_connect', 'Could not connect'));
        return;
      }

      const data = await response.json();

      if (loadId !== mailLoad.current) return;
      if (!Array.isArray(data.messages)) {
        fail(s.t('box_no_connect', 'Could not connect'));
        return;
      }

      const transformed: EmailItem[] = data.messages.map((msg: any, idx: number) => {
        const fromEmail = msg.from || 'unknown@dgt.llc';
        const fromName = msg.fromName || fromEmail.split('@')[0] || 'Sender';
        const initials = (fromName.substring(0, 2) || 'EM').toUpperCase();
        const parsedDate = new Date(msg.date ?? '');
        const timestamp = Number.isFinite(parsedDate.getTime()) ? parsedDate.getTime() : 0;
        const today = new Date().toDateString() === parsedDate.toDateString();

        const bgColors = [
          'bg-indigo-100 text-indigo-700 border-indigo-200 dark:bg-indigo-950 dark:text-indigo-300',
          'bg-pink-100 text-pink-700 border-pink-200 dark:bg-pink-950 dark:text-pink-300',
          'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950 dark:text-blue-300',
          'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300',
          'bg-teal-100 text-teal-700 border-teal-200 dark:bg-teal-950 dark:text-teal-300',
          'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950 dark:text-rose-300'
        ];

        return {
          id: String(msg.id),
          senderName: fromName,
          senderEmail: fromEmail,
          recipientEmail: msg.to || mailbox.emailAddress,
          subject: msg.subject || '(No Subject)',
          preview: mailPreview(msg.body || msg.preview || '', msg.subject || '…'),
          date: timestamp ? (today ? parsedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : parsedDate.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })) : '—',
          fullDate: timestamp ? parsedDate.toLocaleString() : '—',
          timestamp,
          isRead: msg.isRead !== false,
          isStarred: msg.isStarred || false,
          hasAttachment: Boolean(msg.hasAttachment),
          folder: activeFolder,
          avatarInitials: initials,
          avatarBg: bgColors[idx % bgColors.length],
          body: msg.body || msg.preview || '(Empty message body)',
          attachments: msg.attachments ?? []
        };
      });

      setNextBeforeUid(Number.isSafeInteger(data.nextBeforeUid) && data.nextBeforeUid > 0 ? data.nextBeforeUid : null);
      if (older) {
        loadedOlder.current = true;
        setEmails(previous => {
          const seen = new Set(previous.map(item => item.id));
          return newestMailFirst([...previous, ...transformed.filter(item => !seen.has(item.id))]);
        });
      } else {
        const sorted = newestMailFirst(transformed);
        setEmails(sorted);
        setSelectedEmailId(previous => background && sorted.some(item => item.id === previous)
          ? previous : sorted[0]?.id || null);
      }
      setEmailError(null);
      setRefreshFailed(false);
    } catch (err) {
      if (loadId !== mailLoad.current) return;
      console.error('Failed to load emails:', err);
      fail(s.t('box_no_connect', 'Could not connect'));
    } finally {
      if (loadId === mailLoad.current) {
        mailRequestInFlight.current = false;
        setLoadingEmails(false);
        setLoadingOlder(false);
      }
    }
  }, [selectedMailboxId, activeFolder, availableMailboxes, viewKey, s.t]);

  useEffect(() => {
    setEmails([]);
    setSelectedEmailId(null);
    setSelectedEmailIds([]);
    setLoadingOlder(false);
    void fetchRealEmails();
    return () => { mailLoad.current += 1; mailRequestInFlight.current = false; };
  }, [fetchRealEmails]);

  // Refresh the selected inbox while visible, without replacing manually loaded older pages.
  useEffect(() => {
    if (!selectedMailboxId || activeFolder !== 'inbox') return;
    const timer = window.setInterval(() => { void fetchRealEmails({ background: true }); }, 60000);
    return () => window.clearInterval(timer);
  }, [selectedMailboxId, activeFolder, fetchRealEmails]);

  // Compose Modal State
  const [showCompose, setShowCompose] = useState(false);
  const [composeFromId, setComposeFromId] = useState('');
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [composeSuccess, setComposeSuccess] = useState(false);
  const [composeError, setComposeError] = useState<string | null>(null);

  // Opened from an account's email icon (?compose=1&to=...): open the ERP's own compose window.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const q = new URLSearchParams(window.location.search);
    if (q.get('compose') === '1') {
      const to = q.get('to')?.trim();
      if (to) setComposeTo(to);
      setShowCompose(true);
    }
  }, []);

  // Compose opens on the selected mailbox; the From list can pick another one, and that one sends.
  useEffect(() => {
    setComposeFromId(selectedMailboxId);
    setComposeError(null);
  }, [selectedMailboxId, showCompose]);
  const composeMailbox = availableMailboxes.find(m => m.id === composeFromId)
    ?? availableMailboxes.find(m => m.id === selectedMailboxId);

  // Inline Quick Reply state
  const [replyText, setReplyText] = useState('');
  const [isReplying, setIsReplying] = useState(false);
  const [replyExpanded, setReplyExpanded] = useState(false);

  // Sync selected mailbox with available list and set default on load
  useEffect(() => {
    const requestedId = new URLSearchParams(window.location.search).get("mailbox");
    setSelectedMailboxId((current) => {
      if (availableMailboxes.some((mb) => mb.id === current)) return current;
      return availableMailboxes.find((mb) => mb.id === requestedId)?.id ?? availableMailboxes[0]?.id ?? '';
    });
  }, [availableMailboxes]);

  // Filtered emails based on search query
  const filteredEmails = useMemo(() => {
    if (!searchQuery.trim()) return emails;
    const q = searchQuery.toLowerCase();
    return emails.filter(email =>
      email.senderName.toLowerCase().includes(q) ||
      email.subject.toLowerCase().includes(q) ||
      email.preview.toLowerCase().includes(q) ||
      email.body.toLowerCase().includes(q)
    );
  }, [emails, searchQuery]);

  // Dynamic counts for header and folder badges
  const unreadCount = useMemo(() => emails.filter(e => !e.isRead).length, [emails]);
  const [countsKey, setCountsKey] = useState(0);

  // Active email object
  const activeEmail = useMemo(() => {
    if (!emails.length) return null;
    return emails.find(e => e.id === selectedEmailId) || filteredEmails[0] || null;
  }, [emails, selectedEmailId, filteredEmails]);


  // Only the Super Admin may delete mail (trash); everyone with access may archive.
  const canDeleteMail = session?.isSuperAdmin === true;

  const moveActiveEmail = async (action: 'archive' | 'trash') => {
    if (!activeEmail || !selectedMailboxId) return;
    if (action === 'trash' && !window.confirm(s.t('confirm_delete', 'Move this email to Trash?'))) return;
    try {
      const res = await fetch(`/api/erp/email/${selectedMailboxId}/${encodeURIComponent(activeEmail.id)}/move`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromFolder: activeFolder, toFolder: action === 'trash' ? 'Trash' : 'Archive', action })
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setEmailError(j?.error || `Server error (${res.status})`);
        return;
      }
      setEmails(prev => prev.filter(item => item.id !== activeEmail.id));
      setSelectedEmailId(null);
      setCountsKey(k => k + 1);
    } catch {
      setEmailError('Could not move the email');
    }
  };

  const patchMail = (id: string, action: 'flag' | 'read', body: Record<string, unknown>) =>
    fetch(`/api/erp/email/${selectedMailboxId}/${encodeURIComponent(id)}/${action}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, folder: activeFolder === 'starred' ? 'inbox' : activeFolder })
    }).catch(() => null);

  const handleToggleStar = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const starred = !emails.find(item => item.id === id)?.isStarred;
    setEmails(prev => prev.map(item => (item.id === id ? { ...item, isStarred: starred } : item)));
    void patchMail(id, 'flag', { isFlagged: starred });
  };

  const openEmail = (email: EmailItem) => {
    setSelectedEmailId(email.id);
    setReplyExpanded(false);
    if (email.isRead) return;
    setEmails(prev => prev.map(item => (item.id === email.id ? { ...item, isRead: true } : item)));
    void patchMail(email.id, 'read', { isRead: true });
  };

  const startForward = () => {
    if (!activeEmail) return;
    setComposeTo('');
    setComposeSubject(activeEmail.subject.startsWith('Fwd:') ? activeEmail.subject : `Fwd: ${activeEmail.subject}`);
    setComposeBody(`\n\n---\n${activeEmail.senderName} <${activeEmail.senderEmail}>\n${activeEmail.fullDate}\n\n${activeEmail.body}`);
    setShowCompose(true);
  };

  // Files picked for a new mail: at most 3 and 7 MB together (the send route's limit).
  const [composeFiles, setComposeFiles] = useState<File[]>([]);
  const addFiles = (list: FileList | null) => {
    const next = [...composeFiles, ...Array.from(list ?? [])];
    if (next.length > 3 || next.reduce((sum, f) => sum + f.size, 0) > 7 * 1024 * 1024) {
      setComposeError(s.t('attach_limit', 'Up to 3 files, 7 MB in total.'));
      return;
    }
    setComposeError(null);
    setComposeFiles(next);
  };
  const toBase64 = (file: File) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

  // Select all checkbox handler
  const handleSelectAll = () => {
    if (selectedEmailIds.length === filteredEmails.length) {
      setSelectedEmailIds([]);
    } else {
      setSelectedEmailIds(filteredEmails.map(e => e.id));
    }
  };

  // Toggle single item checkbox
  const handleToggleSelect = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedEmailIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  // Send Compose Email via real API
  const handleSendCompose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeTo || !composeSubject) return;

    setIsSending(true);
    setComposeError(null);
    try {
      if (!composeMailbox) return;
      const attachments = await Promise.all(composeFiles.map(async (file) => ({
        filename: file.name, contentType: file.type || 'application/octet-stream', content: await toBase64(file)
      })));
      const response = await fetch(`/api/erp/email/${composeMailbox.id}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: composeTo,
          subject: composeSubject,
          body: composeBody,
          text: composeBody,
          html: `<div style="font-family: sans-serif; line-height: 1.6; color: #1e293b;">${composeBody.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br/>')}</div>`,
          ...(attachments.length ? { attachments } : {})
        })
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to send email');
      }

      setComposeSuccess(true);
      setTimeout(() => {
        setComposeSuccess(false);
        setShowCompose(false);
        setComposeTo('');
        setComposeSubject('');
        setComposeBody('');
        setComposeFiles([]);
        setCountsKey(k => k + 1);
        fetchRealEmails();
      }, 1000);
    } catch (err: any) {
      setComposeError(err.message || 'Error sending email. Please check configuration.');
    } finally {
      setIsSending(false);
    }
  };

  // Send Inline Quick Reply via real API
  const handleSendReply = async () => {
    if (!replyText.trim() || !activeEmail) return;
    setIsReplying(true);
    try {
      const res = await fetch(`/api/erp/email/${selectedMailboxId}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: activeEmail.senderEmail,
          subject: activeEmail.subject.startsWith('Re:') ? activeEmail.subject : `Re: ${activeEmail.subject}`,
          body: replyText,
          text: replyText,
          html: `<div style="font-family: sans-serif; line-height: 1.6; color: #1e293b;">${replyText.replace(/\n/g, '<br/>')}</div>`
        })
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        window.alert(j?.error || `Server error (${res.status})`);
        return;
      }

      setReplyText('');
      setReplyExpanded(false);
      setCountsKey(k => k + 1);
      fetchRealEmails();
    } catch (err) {
      console.error('Quick reply error:', err);
    } finally {
      setIsReplying(false);
    }
  };

  const currentMailbox = availableMailboxes.find(m => m.id === selectedMailboxId) || availableMailboxes[0];

  return (
    <div dir={s.dir} className="bg-slate-50/50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-3 sm:p-4 flex flex-col gap-3">
      <EmailRolePanel
        below={<MailNavTabs onBar className="py-0" />}
        role={mailRoleOf(session)}
        screen={s}
        mailboxCount={availableMailboxes.length}
        onWrite={(list) => { setComposeTo(list.join(', ')); setShowCompose(true); }}
      />
      <MailboxOverview
        mailboxes={availableMailboxes}
        selectedId={selectedMailboxId}
        onSelect={setSelectedMailboxId}
        screen={s}
        refreshKey={countsKey}
      />

      {/* ========================================================================= */}
      {/* 2. MAIN 3-COLUMN EMAIL WORKSPACE                                          */}
      {/* ========================================================================= */}
      <div className="flex-1 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden flex flex-col md:flex-row md:h-[720px]">
        {/* ----------------------------------------------------------------------- */}
        {/* COLUMN 1: NAVIGATION & MAILBOXES LIST (WIDTH: 260px)                    */}
        {/* ----------------------------------------------------------------------- */}
        <div className="w-full md:w-48 shrink-0 border-b md:border-b-0 md:border-r border-slate-200/80 dark:border-slate-800 p-4 flex flex-col gap-4 bg-slate-50/40 dark:bg-slate-900/50">
          {/* Prominent Compose Email Button */}
          <button
            onClick={() => setShowCompose(true)}
            className="w-full bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white font-semibold py-2.5 px-4 rounded-xl flex items-center justify-center gap-2.5 shadow-md shadow-red-600/20 transition-all text-sm"
          >
            <Plus className="w-4 h-4" />
            <span>{s.t('compose_email', '+ Compose Email')}</span>
          </button>

          {/* Folders List */}
          <div className="space-y-1">
            {/* Inbox */}
            <button
              onClick={() => setActiveFolder('inbox')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeFolder === 'inbox'
                  ? 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Inbox className="w-4 h-4" />
                <span>{s.t('inbox', 'Inbox')}</span>
              </div>
              {unreadCount > 0 && (
                <span className="bg-red-500 text-white text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Sent */}
            <button
              onClick={() => setActiveFolder('sent')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeFolder === 'sent'
                  ? 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Send className="w-4 h-4" />
                <span>{s.t('sent', 'Sent')}</span>
              </div>
            </button>

            {/* Drafts */}
            <button
              onClick={() => setActiveFolder('drafts')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeFolder === 'drafts'
                  ? 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <FileText className="w-4 h-4" />
                <span>{s.t('drafts', 'Drafts')}</span>
              </div>
            </button>

            {/* Starred */}
            <button
              onClick={() => setActiveFolder('starred')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeFolder === 'starred'
                  ? 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Star className="w-4 h-4 text-amber-500" />
                <span>{s.t('starred', 'Starred')}</span>
              </div>
            </button>

            {/* Archive */}
            <button
              onClick={() => setActiveFolder('archive')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeFolder === 'archive'
                  ? 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Archive className="w-4 h-4" />
                <span>{s.t('archive', 'Archive')}</span>
              </div>
            </button>

            {/* Trash */}
            <button
              onClick={() => setActiveFolder('trash')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeFolder === 'trash'
                  ? 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Trash2 className="w-4 h-4" />
                <span>{s.t('trash', 'Trash')}</span>
              </div>
            </button>
          </div>

        </div>

        {/* ----------------------------------------------------------------------- */}
        {/* COLUMN 2: EMAIL LIST PANEL (WIDTH: 360px - 400px)                       */}
        {/* ----------------------------------------------------------------------- */}
        <div className="w-full md:w-[min(36%,360px)] lg:w-[min(40%,440px)] 2xl:w-[480px] shrink-0 min-h-0 border-b md:border-b-0 md:border-r border-slate-200/80 dark:border-slate-800 flex flex-col">
          {/* Toolbar */}
          <div className="p-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/20 dark:bg-slate-900/20">
            <div className="flex items-center gap-1.5">
              <button
                onClick={handleSelectAll}
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-500 transition-colors"
                title={s.t('select_all', 'Select All')}
              >
                {selectedEmailIds.length > 0 && selectedEmailIds.length === filteredEmails.length ? (
                  <CheckSquare className="w-4 h-4 text-red-600" />
                ) : (
                  <Square className="w-4 h-4" />
                )}
              </button>
              <button
                onClick={() => selectedMailboxId ? void fetchRealEmails() : void fetchAccounts()}
                disabled={loadingAccounts || loadingEmails || loadingOlder}
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-500 transition-colors"
                title={s.t('refresh', 'Refresh')}
              >
                <RotateCw className={`w-4 h-4 ${loadingEmails ? 'animate-spin text-red-600' : ''}`} />
              </button>
            </div>

            {/* Search Emails Input */}
            <div className="relative flex-1 max-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
              <input
                type="text"
                placeholder={s.t('search_emails', 'Search emails...')}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-100 dark:bg-slate-800 border-none rounded-lg text-slate-900 dark:text-white placeholder-slate-400 focus:ring-2 focus:ring-red-500/30"
              />
            </div>
          </div>

          {/* Scrollable Email List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
            {loadingAccounts || loadingEmails ? (
              <div className="p-12 text-center text-slate-400 text-xs flex flex-col items-center justify-center">
                <RotateCw className="w-6 h-6 mx-auto mb-2 text-red-600 animate-spin" />
                <p className="font-semibold text-slate-600 dark:text-slate-300">{s.t('connecting_mail', 'Connecting to mail server...')}</p>
                <p className="text-[11px] text-slate-400 mt-1">Fetching live emails for {currentMailbox?.emailAddress}</p>
              </div>
            ) : accountLoadFailed || availableMailboxes.length === 0 ? (
              <div className="p-8 text-center text-xs flex flex-col items-center justify-center">
                <Mail className="w-6 h-6 mb-3" />
                <p className="font-semibold">{accountLoadFailed ? s.t('box_no_connect', 'Could not connect') : `${s.t('mailboxes', 'Mailboxes')}: 0`}</p>
                <button type="button" onClick={() => void fetchAccounts()} className="mt-3 text-red-600 font-semibold">
                  {s.t('retry', 'Retry')}
                </button>
              </div>
            ) : emailError ? (
              <div className="p-8 text-center text-xs flex flex-col items-center justify-center">
                <div className="w-10 h-10 rounded-full bg-red-50 dark:bg-red-950/50 flex items-center justify-center text-red-600 mb-2">
                  <Mail className="w-5 h-5" />
                </div>
                <p className="font-bold text-red-600 dark:text-red-400">{emailError}</p>
                <p className="text-[11px] text-slate-400 mt-1 max-w-[220px]">
                  Unable to load emails for {currentMailbox?.emailAddress}.
                </p>
                <button
                  onClick={() => fetchRealEmails()}
                  className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-xs transition"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>{s.t('retry', 'Retry')}</span>
                </button>
              </div>
            ) : filteredEmails.length === 0 ? (
              <div className="p-12 text-center text-slate-400 text-xs flex flex-col items-center justify-center">
                <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mb-2">
                  <Inbox className="w-5 h-5" />
                </div>
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  {searchQuery.trim() ? 'No matching emails found' : 'No emails in this mailbox folder'}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Folder is empty for {currentMailbox?.emailAddress}
                </p>
              </div>
            ) : (
              filteredEmails.map(item => {
                const isSelected = activeEmail?.id === item.id;
                const isChecked = selectedEmailIds.includes(item.id);

                return (
                  <div
                    key={item.id}
                    onClick={() => openEmail(item)}
                    className={`p-3.5 flex items-start gap-3 cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-red-50/70 dark:bg-red-950/25 border-l-4 border-l-red-600'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 border-l-4 border-l-transparent'
                    }`}
                  >
                    {/* Checkbox */}
                    <div
                      onClick={e => handleToggleSelect(item.id, e)}
                      className="pt-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {isChecked ? (
                        <CheckSquare className="w-3.5 h-3.5 text-red-600" />
                      ) : (
                        <Square className="w-3.5 h-3.5" />
                      )}
                    </div>

                    {/* Circular Avatar with Initials */}
                    <div
                      className={`w-9 h-9 rounded-full flex-shrink-0 flex items-center justify-center text-xs font-bold border ${item.avatarBg}`}
                    >
                      {item.avatarInitials}
                    </div>

                    {/* Middle Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <span className={`text-sm font-bold min-w-0 break-words line-clamp-2 ${item.isRead ? 'text-slate-700 dark:text-slate-300' : 'text-slate-900 dark:text-white font-extrabold'}`} title={item.folder === 'sent' || item.folder === 'drafts' ? item.recipientEmail : item.senderName}>
                          {item.folder === 'sent' || item.folder === 'drafts' ? item.recipientEmail : item.senderName}
                        </span>
                        <span className="text-[11px] text-slate-500 flex-shrink-0 tabular-nums" title={item.fullDate}>
                          {item.date}
                        </span>
                      </div>

                      {item.folder !== 'sent' && item.folder !== 'drafts' && <div className="text-xs text-slate-500 break-all mb-0.5" dir="ltr">{item.senderEmail}</div>}
                      <div className="text-sm font-semibold text-slate-800 dark:text-slate-200 break-words line-clamp-2 mb-0.5" title={item.subject}>
                        {item.subject}
                      </div>

                      <div className="text-[11px] text-slate-500 line-clamp-1">
                        {item.preview}
                      </div>
                    </div>

                    {/* Right Attachment & Star */}
                    <div className="flex flex-col items-end gap-2 pt-0.5 flex-shrink-0">
                      {item.hasAttachment && (
                        <Paperclip className="w-3.5 h-3.5 text-slate-400" />
                      )}
                      <button
                        onClick={e => handleToggleStar(item.id, e)}
                        className="text-slate-300 hover:text-amber-500 transition-colors"
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            item.isStarred ? 'fill-amber-400 text-amber-400' : ''
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
            {refreshFailed && (
              <button type="button" onClick={() => void fetchRealEmails()} className="w-full px-3 py-2 text-xs font-semibold text-red-600">
                {s.t('box_no_connect', 'Could not connect')} · {s.t('retry', 'Retry')}
              </button>
            )}
            {nextBeforeUid !== null && !emailError && !loadingEmails && (
              <button type="button" disabled={loadingOlder} onClick={() => void fetchRealEmails({ beforeUid: nextBeforeUid })}
                className="w-full px-3 py-3 text-xs font-semibold text-red-600 disabled:opacity-50">
                {loadingOlder ? s.t('connecting_mail', 'Connecting to mail server...') : olderFailed ? s.t('retry', 'Retry') : s.tGlobal('common.load_more', 'Load more')}
              </button>
            )}
          </div>
        </div>

        {/* ----------------------------------------------------------------------- */}
        {/* COLUMN 3: EMAIL DETAIL / READING PANE                                  */}
        {/* ----------------------------------------------------------------------- */}
        <div className="flex-1 min-w-0 flex flex-col bg-white dark:bg-slate-900 overflow-y-auto">
          {activeEmail ? (
            <div className="flex-1 min-w-0 flex flex-col p-4 lg:p-6">
              {/* Top Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-4 mb-5">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    onClick={() => setReplyExpanded(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Reply className="w-3.5 h-3.5" />
                    <span>{s.t('reply', 'Reply')}</span>
                  </button>
                  <button
                    onClick={startForward}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Forward className="w-3.5 h-3.5" />
                    <span>{s.t('forward', 'Forward')}</span>
                  </button>
                  <button
                    data-testid="email-to-followup"
                    onClick={() => {
                      // Hand the email to Conversation Intelligence (important dates / actions → tasks). Nothing is sent.
                      try {
                        sessionStorage.setItem('ci_prefill', JSON.stringify({
                          channel: 'email',
                          text: `Subject: ${activeEmail.subject}
From: ${activeEmail.senderName} <${activeEmail.senderEmail}>
Date: ${activeEmail.fullDate}

${activeEmail.body}`,
                          sourceRoute: '/dashboard/messages/email',
                          sourceLabel: `${activeEmail.subject} — ${activeEmail.senderEmail}`,
                        }));
                      } catch { /* storage unavailable: the page opens empty */ }
                      window.location.href = '/dashboard/customer-inquiries/intelligence?from=email';
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>{s.t('to_followup', 'Create follow-up / task')}</span>
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void moveActiveEmail('archive')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>{s.t('archive', 'Archive')}</span>
                  </button>
                  {/* Delete is reserved for the Super Admin (the server enforces this too). */}
                  {canDeleteMail && (
                    <button
                      type="button"
                      data-testid="email-delete"
                      onClick={() => void moveActiveEmail('trash')}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-500" />
                      <span>{s.t('delete', 'Delete')}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Email Subject Heading with Star */}
              <div className="flex items-center gap-2 mb-4">
                <h2 className="text-lg md:text-xl font-extrabold text-slate-900 dark:text-white">
                  {activeEmail.subject}
                </h2>
                <button onClick={e => handleToggleStar(activeEmail.id, e)}>
                  <Star
                    className={`w-4 h-4 ${
                      activeEmail.isStarred ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                    }`}
                  />
                </button>
              </div>

              {/* Sender Details Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm border ${activeEmail.avatarBg}`}
                  >
                    {activeEmail.avatarInitials}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-sm font-bold break-words text-slate-900 dark:text-white">
                        {activeEmail.senderName}
                      </span>
                      <span className="text-xs text-slate-500 break-all" dir="ltr">
                        &lt;{activeEmail.senderEmail}&gt;
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      To: <span className="font-semibold text-slate-700 dark:text-slate-300">{activeEmail.recipientEmail}</span>
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs text-slate-500 font-medium">
                    {activeEmail.fullDate}
                  </div>
                </div>
              </div>

              {/* Formatted Email Body */}
              <div className="min-w-0 text-sm md:text-base text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] max-w-none mb-6 font-normal" dir="auto">
                {splitMailBody(activeEmail.body).map((part, index) => part.kind === 'link'
                  ? <a key={index} className="text-blue-700 dark:text-blue-300 underline decoration-blue-400 underline-offset-2" href={part.href} target="_blank" rel="noopener noreferrer" dir="ltr">{part.text}</a>
                  : <React.Fragment key={index}>{part.text}</React.Fragment>)}
              </div>

              <MessageAttachments
                mailboxId={selectedMailboxId}
                messageId={activeEmail.id}
                folder={activeFolder === 'starred' ? 'inbox' : activeFolder}
                files={activeEmail.attachments}
                screen={s}
              />

              {/* Inline Quick Reply Box */}
              <div className="mt-auto pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-red-600 text-white flex items-center justify-center text-xs font-bold flex-shrink-0">
                    {(session?.fullName || 'ME').slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1">
                    {!replyExpanded ? (
                      <div
                        onClick={() => setReplyExpanded(true)}
                        className="w-full p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-400 cursor-pointer hover:border-slate-300 transition-colors"
                      >
                        {s.t('click_to_reply', 'Click to reply or forward...')}
                      </div>
                    ) : (
                      <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-3 bg-slate-50/50 dark:bg-slate-800/50 space-y-3">
                        <div className="text-xs text-slate-500 font-medium">
                          Replying to <span className="font-bold text-slate-700 dark:text-slate-300">{activeEmail.senderEmail}</span>
                        </div>
                        <textarea
                          rows={4}
                          value={replyText}
                          onChange={e => setReplyText(e.target.value)}
                          placeholder={s.t('type_response', 'Type your response here...')}
                          className="w-full p-2.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:ring-2 focus:ring-red-500/20"
                        />
                        <div className="flex items-center justify-between pt-1">
                          <button
                            onClick={() => setReplyExpanded(false)}
                            className="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-700 font-medium"
                          >
                            {s.t('cancel', 'Cancel')}
                          </button>
                          <button
                            onClick={handleSendReply}
                            disabled={isReplying || !replyText.trim()}
                            className="flex items-center gap-1.5 px-4 py-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-sm transition-all"
                          >
                            <SendHorizontal className="w-3.5 h-3.5" />
                            <span>{isReplying ? s.t('sending', 'Sending...') : s.t('send_reply', 'Send Reply')}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-slate-400">
              <Mail className="w-12 h-12 mb-3 opacity-20" />
              <p className="text-sm font-medium">Select an email to view full conversation</p>
            </div>
          )}
        </div>
      </div>


      {/* ========================================================================= */}
      {/* 4. COMPOSE NEW EMAIL MODAL                                                */}
      {/* ========================================================================= */}
      {showCompose && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-red-600" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  New Message — {composeMailbox?.displayName || 'No Mailbox'}
                </h3>
              </div>
              <button
                onClick={() => setShowCompose(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-200/50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Compose Form */}
            <form onSubmit={handleSendCompose} className="p-6 space-y-4 overflow-y-auto flex-1">
              {composeSuccess && (
                <div className="p-3 bg-emerald-50 text-emerald-700 text-xs font-semibold rounded-xl flex items-center gap-2">
                  <CheckCheck className="w-4 h-4" />
                  <span>{s.t('email_sent_success', 'Email sent successfully via')} {composeMailbox?.emailAddress}!</span>
                </div>
              )}
              {composeError && (
                <div className="p-3 bg-red-50 text-red-700 text-xs font-semibold rounded-xl flex items-center gap-2">
                  <X className="w-4 h-4 text-red-600 flex-shrink-0" />
                  <span>{composeError}</span>
                </div>
              )}

              {/* From / Send As */}
              <div className="flex items-center gap-3">
                <label className="text-xs font-bold text-slate-500 w-12 text-right">From:</label>
                <select
                  value={composeMailbox?.id ?? ''}
                  onChange={e => { setComposeFromId(e.target.value); setComposeError(null); }}
                  disabled={availableMailboxes.length <= 1}
                  className="flex-1 px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 font-semibold"
                >
                  {availableMailboxes.map(mb => (
                      <option key={mb.id} value={mb.id}>
                        {mb.displayName} &lt;{mb.emailAddress}&gt;
                      </option>
                    ))}
                </select>
              </div>

              {/* To */}
              <div className="flex items-center gap-3">
                <label className="text-xs font-bold text-slate-500 w-12 text-right">To:</label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  placeholder="recipient@example.com"
                  value={composeTo}
                  onChange={e => setComposeTo(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 font-medium focus:ring-2 focus:ring-red-500/20"
                />
              </div>

              {/* Subject */}
              <div className="flex items-center gap-3">
                <label className="text-xs font-bold text-slate-500 w-12 text-right">{s.t('subject', 'Subject')}:</label>
                <input
                  type="text"
                  required
                  placeholder={s.t('enter_subject', 'Enter email subject...')}
                  value={composeSubject}
                  onChange={e => setComposeSubject(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 font-medium focus:ring-2 focus:ring-red-500/20"
                />
              </div>

              {/* Body */}
              <div>
                <textarea
                  rows={8}
                  required
                  placeholder={s.t('write_message', 'Write your email message here...')}
                  value={composeBody}
                  onChange={e => setComposeBody(e.target.value)}
                  className="w-full p-3 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 font-normal focus:ring-2 focus:ring-red-500/20"
                />
              </div>

              {composeFiles.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {composeFiles.map((file, idx) => (
                    <span key={`${file.name}-${idx}`} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold">
                      <Paperclip className="w-3 h-3" /><span dir="ltr" className="truncate max-w-[14rem]">{file.name}</span>
                      <button type="button" aria-label={s.t('remove', 'Remove')} onClick={() => setComposeFiles(list => list.filter((_, i) => i !== idx))}>
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex items-center justify-between pt-2">
                <label className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                  <Paperclip className="w-4 h-4" />
                  {s.t('attach_file', 'Attach File')}
                  <input type="file" multiple className="sr-only" data-testid="compose-files"
                    onChange={e => { addFiles(e.target.files); e.target.value = ''; }} />
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCompose(false)}
                    className="px-4 py-2 text-xs text-slate-600 font-semibold hover:bg-slate-100 rounded-xl"
                  >
                    {s.t('discard', 'Discard')}
                  </button>
                  <button
                    type="submit"
                    disabled={isSending}
                    className="flex items-center gap-2 px-5 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl shadow-sm transition-all"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isSending ? s.t('sending', 'Sending...') : s.t('send_message', 'Send Message')}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
