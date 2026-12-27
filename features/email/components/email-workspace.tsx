'use client';

import { Fragment, useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Mail,
  Send,
  Inbox,
  Archive,
  Trash2,
  Star,
  RotateCw,
  Paperclip,
  Reply,
  ReplyAll,
  Forward,
  FileText,
  X,
  CheckCheck,
  SendHorizontal,
  Settings,
  Users,
  Flag,
  MailOpen,
  MailCheck,
  ShieldAlert,
  Undo2,
  KeyRound,
  Eye,
  ShieldCheck,
  SquarePen,
  Save
} from 'lucide-react';
import { useErpScreen } from '@/lib/i18n/use-erp-screen';
import type { ErpSession } from '@/lib/auth/session';
import { mailRoleOf } from '@/lib/email/recipient-scope';
import { ROLE_TITLE, SystemUsersPanel, useMailRecipients } from './email-role-panel';
import { useMailboxCounts } from './mailbox-overview';
import { MessageAttachments } from './message-attachments';
import type { MailAttachment } from '@/lib/email/mail-mime';
import { mailPreview, newestMailFirst, splitMailBody } from '@/lib/email/mail-display';
import { VoiceDictateButton } from '@/components/voice-dictate-button';
import { localizeCountryName } from '@/lib/i18n/country-names';
import {
  ComposePanel,
  ComposeRow,
  composeInputClass,
  FolderGroup,
  FolderItem,
  ListState,
  ListTabs,
  MailAvatar,
  MailboxNode,
  menuItemClass,
  OutlookFrame,
  OutlookMessageList,
  OutlookPanes,
  OutlookRibbon,
  OutlookTopBar,
  PillButton,
  RailButton,
  ReadingEmpty,
  ReadingHeader,
  RibbonButton,
  RibbonDivider,
  TopBarMenu,
  useOutlookMenu,
  type OutlookListItem
} from './outlook/outlook-ui';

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

type MailFolder = 'inbox' | 'sent' | 'drafts' | 'starred' | 'archive' | 'spam' | 'trash';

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
  folder: MailFolder;
  body: string;
  attachments: MailAttachment[];
}

/** One message as /api/erp/email/[id]/fetch returns it. */
interface RawMessage {
  id: string | number;
  from?: string;
  fromName?: string;
  to?: string;
  subject?: string;
  date?: string;
  body?: string;
  preview?: string;
  isRead?: boolean;
  isStarred?: boolean;
  hasAttachment?: boolean;
  attachments?: MailAttachment[];
}

/** Admin pages of the mail system, reached from the settings menu. */
const ADMIN_LINKS = [
  { key: 'mailx.nav_overview', fallback: 'Mail Overview', href: '/dashboard/mail-management', icon: Mail },
  { key: 'mailx.nav_quotas', fallback: 'Mailboxes & Quotas', href: '/dashboard/mail-management/users', icon: Users },
  { key: 'mailx.nav_credentials', fallback: 'Mailbox Credentials', href: '/dashboard/dgt-mail-management', icon: KeyRound },
  { key: 'mailx.nav_activity', fallback: 'Mail Activity', href: '/dashboard/dgt-mail-management/activity', icon: Eye },
  { key: 'mailx.nav_health', fallback: 'Server Health & DNS', href: '/dashboard/mail-management/monitoring', icon: ShieldCheck },
] as const;

const SINGLE_EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

export function EmailWorkspace({ session }: EmailWorkspaceProps) {
  const s = useErpScreen('email_system');
  const L = s.tGlobal;
  const role = mailRoleOf(session);
  const menu = useOutlookMenu();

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

  // Active folder
  const [activeFolder, setActiveFolder] = useState<MailFolder>('inbox');

  // Search query
  const [searchQuery, setSearchQuery] = useState('');

  // Email messages (Real IMAP data only)
  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  // Narrow screens: the reading pane replaces the list only after a mail is opened.
  const [readingOpen, setReadingOpen] = useState(false);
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

      const noSubject = s.tGlobal('mailx.no_subject', '(No subject)');
      const transformed: EmailItem[] = (data.messages as RawMessage[]).map((msg) => {
        const fromEmail = msg.from || 'unknown@dgt.llc';
        const fromName = msg.fromName || fromEmail.split('@')[0] || fromEmail;
        const parsedDate = new Date(msg.date ?? '');
        const timestamp = Number.isFinite(parsedDate.getTime()) ? parsedDate.getTime() : 0;
        const today = new Date().toDateString() === parsedDate.toDateString();

        return {
          id: String(msg.id),
          senderName: fromName,
          senderEmail: fromEmail,
          recipientEmail: msg.to || mailbox.emailAddress,
          subject: msg.subject || noSubject,
          preview: mailPreview(msg.body || msg.preview || '', msg.subject || noSubject),
          date: timestamp ? (today ? parsedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : parsedDate.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })) : '—',
          fullDate: timestamp ? parsedDate.toLocaleString() : '—',
          timestamp,
          isRead: msg.isRead !== false,
          isStarred: msg.isStarred || false,
          hasAttachment: Boolean(msg.hasAttachment),
          folder: activeFolder,
          body: msg.body || msg.preview || '',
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
  }, [selectedMailboxId, activeFolder, availableMailboxes, viewKey, s.t, s.tGlobal]);

  useEffect(() => {
    setEmails([]);
    setSelectedEmailId(null);
    setReadingOpen(false);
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

  // Compose panel state
  const [showCompose, setShowCompose] = useState(false);
  const [composeFromId, setComposeFromId] = useState('');
  const [composeTo, setComposeTo] = useState('');
  const [composeCc, setComposeCc] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [composeSuccess, setComposeSuccess] = useState(false);
  const [composeNotice, setComposeNotice] = useState<string | null>(null);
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
  const [replyError, setReplyError] = useState<string | null>(null);

  // People pane (system users directory)
  const recipients = useMailRecipients();
  const [peopleOpen, setPeopleOpen] = useState(false);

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
      email.senderEmail.toLowerCase().includes(q) ||
      email.recipientEmail.toLowerCase().includes(q) ||
      email.subject.toLowerCase().includes(q) ||
      email.preview.toLowerCase().includes(q) ||
      email.body.toLowerCase().includes(q)
    );
  }, [emails, searchQuery]);

  // Dynamic counts for the folder pane
  const unreadCount = useMemo(() => emails.filter(e => !e.isRead).length, [emails]);
  const [countsKey, setCountsKey] = useState(0);
  const { counts } = useMailboxCounts(countsKey);

  // Active email object
  const activeEmail = useMemo(() => {
    if (!emails.length) return null;
    return emails.find(e => e.id === selectedEmailId) || filteredEmails[0] || null;
  }, [emails, selectedEmailId, filteredEmails]);


  // Only the Super Admin may delete mail (trash); everyone with access may archive.
  const canDeleteMail = session?.isSuperAdmin === true;
  // The move route knows the archive folder as "archived"; starred mail lives in the inbox.
  const serverFolder = activeFolder === 'starred' ? 'inbox' : activeFolder === 'archive' ? 'archived' : activeFolder;

  const moveActiveEmail = async (action: 'archive' | 'trash' | 'restore') => {
    if (!activeEmail || !selectedMailboxId) return;
    if (action === 'trash' && !window.confirm(s.t('confirm_delete', 'Move this email to Trash?'))) return;
    try {
      const res = await fetch(`/api/erp/email/${selectedMailboxId}/${encodeURIComponent(activeEmail.id)}/move`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromFolder: serverFolder, toFolder: action === 'trash' ? 'Trash' : action === 'restore' ? 'INBOX' : 'Archive', action })
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setEmailError(j?.error || `${L('mailx.server_error', 'Server error')} (${res.status})`);
        return;
      }
      setEmails(prev => prev.filter(item => item.id !== activeEmail.id));
      setSelectedEmailId(null);
      setReadingOpen(false);
      setCountsKey(k => k + 1);
    } catch {
      setEmailError(L('mailx.move_failed', 'Could not move the email'));
    }
  };

  const patchMail = (id: string, action: 'flag' | 'read', body: Record<string, unknown>) =>
    fetch(`/api/erp/email/${selectedMailboxId}/${encodeURIComponent(id)}/${action}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, folder: activeFolder === 'starred' ? 'inbox' : activeFolder })
    }).catch(() => null);

  const toggleStar = (id: string) => {
    const starred = !emails.find(item => item.id === id)?.isStarred;
    setEmails(prev => prev.map(item => (item.id === id ? { ...item, isStarred: starred } : item)));
    void patchMail(id, 'flag', { isFlagged: starred });
  };

  const toggleRead = (id: string) => {
    const isRead = !emails.find(item => item.id === id)?.isRead;
    setEmails(prev => prev.map(item => (item.id === id ? { ...item, isRead } : item)));
    void patchMail(id, 'read', { isRead });
  };

  const openEmail = (id: string) => {
    const email = emails.find(item => item.id === id);
    if (!email) return;
    setSelectedEmailId(email.id);
    setReadingOpen(true);
    setReplyExpanded(false);
    setReplyError(null);
    if (email.isRead) return;
    setEmails(prev => prev.map(item => (item.id === email.id ? { ...item, isRead: true } : item)));
    void patchMail(email.id, 'read', { isRead: true });
  };

  const resetCompose = () => {
    setComposeTo('');
    setComposeCc('');
    setComposeSubject('');
    setComposeBody('');
    setComposeFiles([]);
    setComposeError(null);
    setComposeNotice(null);
  };

  const startNewMail = (to = '') => {
    resetCompose();
    setComposeTo(to);
    setShowCompose(true);
  };

  const quoted = (email: EmailItem) => `\n\n---\n${email.senderName} <${email.senderEmail}>\n${email.fullDate}\n\n${email.body}`;

  const startForward = () => {
    if (!activeEmail) return;
    resetCompose();
    setComposeSubject(activeEmail.subject.startsWith('Fwd:') ? activeEmail.subject : `Fwd: ${activeEmail.subject}`);
    setComposeBody(quoted(activeEmail));
    setShowCompose(true);
  };

  // Reply all: the sender plus the other address the server returned, never this mailbox itself.
  const startReplyAll = () => {
    if (!activeEmail) return;
    const own = (currentMailbox?.emailAddress ?? '').toLowerCase();
    const list = [activeEmail.senderEmail, ...activeEmail.recipientEmail.split(',')]
      .map(a => a.trim())
      .filter((a, i, all) => a && a.toLowerCase() !== own && all.findIndex(b => b.toLowerCase() === a.toLowerCase()) === i);
    resetCompose();
    setComposeTo(list.join(', '));
    setComposeSubject(activeEmail.subject.startsWith('Re:') ? activeEmail.subject : `Re: ${activeEmail.subject}`);
    setComposeBody(quoted(activeEmail));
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
          ...(composeCc.trim() ? { cc: composeCc.trim() } : {}),
          subject: composeSubject,
          body: composeBody,
          text: composeBody,
          html: `<div style="font-family: sans-serif; line-height: 1.6; color: #1e293b;">${composeBody.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br/>')}</div>`,
          ...(attachments.length ? { attachments } : {})
        })
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || L('mailx.send_failed', 'Could not send the email'));
      }

      setComposeSuccess(true);
      setTimeout(() => {
        setComposeSuccess(false);
        setShowCompose(false);
        resetCompose();
        setCountsKey(k => k + 1);
        fetchRealEmails();
      }, 1000);
    } catch (err) {
      setComposeError((err instanceof Error && err.message) || L('mailx.send_failed', 'Could not send the email'));
    } finally {
      setIsSending(false);
    }
  };

  // Send Inline Quick Reply via real API
  const handleSendReply = async () => {
    if (!replyText.trim() || !activeEmail) return;
    setIsReplying(true);
    setReplyError(null);
    try {
      const res = await fetch(`/api/erp/email/${selectedMailboxId}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: activeEmail.senderEmail,
          subject: activeEmail.subject.startsWith('Re:') ? activeEmail.subject : `Re: ${activeEmail.subject}`,
          body: replyText,
          text: replyText,
          html: `<div style="font-family: sans-serif; line-height: 1.6; color: #1e293b;">${replyText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br/>')}</div>`
        })
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setReplyError(j?.error || `${L('mailx.server_error', 'Server error')} (${res.status})`);
        return;
      }

      setReplyText('');
      setReplyExpanded(false);
      setCountsKey(k => k + 1);
      fetchRealEmails();
    } catch (err) {
      console.error('Quick reply error:', err);
      setReplyError(L('mailx.send_failed', 'Could not send the email'));
    } finally {
      setIsReplying(false);
    }
  };

  // Save the open compose to the IMAP Drafts folder of the From mailbox (one recipient, as the drafts route requires).
  const canSaveDraft = SINGLE_EMAIL.test(composeTo.trim()) && !!composeSubject.trim() && !!composeBody.trim()
    && (!composeCc.trim() || SINGLE_EMAIL.test(composeCc.trim()));
  const handleSaveDraft = async () => {
    if (!composeMailbox || !canSaveDraft) return;
    setComposeError(null);
    setComposeNotice(null);
    try {
      const res = await fetch(`/api/erp/email/${composeMailbox.id}/drafts`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: composeTo.trim(), cc: composeCc.trim(), subject: composeSubject, body: composeBody })
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setComposeError(j?.error || `${L('mailx.server_error', 'Server error')} (${res.status})`);
        return;
      }
      setComposeNotice(L('mailx.draft_saved', 'Saved to Drafts'));
    } catch {
      setComposeError(L('mailx.draft_failed', 'Could not save the draft'));
    }
  };

  const createFollowUp = () => {
    if (!activeEmail) return;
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
  };

  const currentMailbox = availableMailboxes.find(m => m.id === selectedMailboxId) || availableMailboxes[0];

  // Folder pane: mailboxes grouped by country, in the order the API returned them.
  const mailboxGroups = useMemo(() => {
    const groups = new Map<string, MailboxAccount[]>();
    for (const mb of availableMailboxes) {
      const key = mb.countryName ?? '';
      groups.set(key, [...(groups.get(key) ?? []), mb]);
    }
    return [...groups.entries()];
  }, [availableMailboxes]);
  const [collapsedId, setCollapsedId] = useState<string | null>(null);

  const FOLDERS: Array<{ id: MailFolder; icon: React.ReactNode; label: string }> = [
    { id: 'inbox', icon: <Inbox />, label: L('mailx.inbox', 'Inbox') },
    { id: 'starred', icon: <Star />, label: L('mailx.favourites', 'Favourites') },
    { id: 'drafts', icon: <FileText />, label: L('mailx.drafts', 'Drafts') },
    { id: 'sent', icon: <Send />, label: L('mailx.sent_items', 'Sent items') },
    { id: 'archive', icon: <Archive />, label: L('mailx.archive', 'Archive') },
    { id: 'spam', icon: <ShieldAlert />, label: L('mailx.junk', 'Junk email') },
    { id: 'trash', icon: <Trash2 />, label: L('mailx.deleted_items', 'Deleted items') },
  ];

  const selectFolder = (mailboxId: string, folder: MailFolder) => {
    setSelectedMailboxId(mailboxId);
    setActiveFolder(folder);
    setPeopleOpen(false);
    menu.close();
  };

  const listItems: OutlookListItem[] = filteredEmails.map(item => {
    const outgoing = item.folder === 'sent' || item.folder === 'drafts';
    return {
      id: item.id,
      name: outgoing ? item.recipientEmail : item.senderName,
      avatarSeed: outgoing ? item.recipientEmail : item.senderEmail,
      subject: item.subject,
      preview: item.preview,
      time: item.date,
      timeTitle: item.fullDate,
      timestamp: item.timestamp,
      unread: !item.isRead,
      starred: item.isStarred,
      hasAttachment: item.hasAttachment,
    };
  });

  const hasMail = !!activeEmail;
  const restorable = activeFolder === 'trash' || activeFolder === 'spam' || activeFolder === 'archive';
  const box = currentMailbox?.emailAddress ?? '';

  const listEmpty = loadingAccounts || loadingEmails ? (
    <ListState icon={<RotateCw className="animate-spin text-[#0f6cbd]" />} title={L('mailx.connecting_mail', 'Connecting to mail server...')} detail={box} />
  ) : accountLoadFailed || availableMailboxes.length === 0 ? (
    <ListState icon={<Mail />} title={accountLoadFailed ? s.t('box_no_connect', 'Could not connect') : `${L('mailx.mailboxes', 'Mailboxes')}: 0`}
      action={<button type="button" onClick={() => void fetchAccounts()} className="text-sm font-semibold text-[#0f6cbd]">{L('mailx.retry', 'Retry')}</button>} />
  ) : emailError ? (
    <ListState icon={<Mail className="text-[#b91c1c]" />} title={emailError} detail={box}
      action={<button type="button" onClick={() => fetchRealEmails()} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0f6cbd]"><RotateCw className="h-3.5 w-3.5" />{L('mailx.retry', 'Retry')}</button>} />
  ) : (
    <ListState icon={<Inbox />} title={searchQuery.trim() ? L('mailx.no_matches', 'No matching emails found') : L('mailx.folder_empty', 'This folder is empty')} detail={box} />
  );

  return (
    <OutlookFrame dir={s.dir} testId="dgt-mail">
      <OutlookTopBar
        title={L('mailx.app_title', 'DGT Mail')}
        onMenu={menu.toggle}
        search={searchQuery}
        onSearch={setSearchQuery}
        searchPlaceholder={L('mailx.search_mail', 'Search mail and people')}
        address={box}
        avatarName={session?.fullName || box || 'DGT'}
        actions={(
          <TopBarMenu icon={<Settings />} label={L('mailx.settings', 'Settings')} testId="mail-settings">
            {ADMIN_LINKS.map(link => (
              <a key={link.href} href={link.href} role="menuitem" className={menuItemClass}>
                <link.icon />
                <span>{L(link.key, link.fallback)}</span>
              </a>
            ))}
          </TopBarMenu>
        )}
      />

      <OutlookRibbon>
        <RibbonButton primary icon={<SquarePen />} label={L('mailx.new_mail', 'New mail')} onClick={() => startNewMail()} disabled={!availableMailboxes.length} testId="mail-new" />
        {canDeleteMail && (
          <RibbonButton icon={<Trash2 />} label={L('mailx.delete', 'Delete')} danger onClick={() => void moveActiveEmail('trash')} disabled={!hasMail || activeFolder === 'trash'} testId="email-delete" hideLabelOnMobile />
        )}
        {activeFolder !== 'archive' && (
          <RibbonButton icon={<Archive />} label={L('mailx.archive', 'Archive')} onClick={() => void moveActiveEmail('archive')} disabled={!hasMail} hideLabelOnMobile />
        )}
        {restorable && (
          <RibbonButton icon={<Undo2 />} label={L('mailx.move_to_inbox', 'Move to Inbox')} onClick={() => void moveActiveEmail('restore')} disabled={!hasMail} hideLabelOnMobile />
        )}
        <RibbonDivider />
        <RibbonButton icon={<Reply className="rtl:-scale-x-100" />} label={L('mailx.reply', 'Reply')} onClick={() => { setReadingOpen(true); setReplyExpanded(true); }} disabled={!hasMail} hideLabelOnMobile />
        <RibbonButton icon={<ReplyAll className="rtl:-scale-x-100" />} label={L('mailx.reply_all', 'Reply all')} onClick={startReplyAll} disabled={!hasMail} hideLabelOnMobile />
        <RibbonButton icon={<Forward className="rtl:-scale-x-100" />} label={L('mailx.forward', 'Forward')} onClick={startForward} disabled={!hasMail} hideLabelOnMobile />
        <RibbonDivider />
        <RibbonButton icon={<Flag />} label={activeEmail?.isStarred ? L('mailx.unflag', 'Unflag') : L('mailx.flag', 'Flag')} active={activeEmail?.isStarred}
          onClick={() => activeEmail && toggleStar(activeEmail.id)} disabled={!hasMail} hideLabelOnMobile />
        <RibbonButton icon={activeEmail && !activeEmail.isRead ? <MailOpen /> : <MailCheck />} label={activeEmail && !activeEmail.isRead ? L('mailx.mark_read', 'Mark as read') : L('mailx.mark_unread', 'Mark as unread')}
          onClick={() => activeEmail && toggleRead(activeEmail.id)} disabled={!hasMail} hideLabelOnMobile />
        <RibbonButton icon={<CheckCheck />} label={s.t('to_followup', 'Create follow-up / task')} onClick={createFollowUp} disabled={!hasMail} testId="email-to-followup" hideLabelOnMobile />
        <RibbonDivider />
        <RibbonButton icon={<RotateCw className={loadingEmails ? 'animate-spin' : ''} />} label={L('mailx.refresh', 'Refresh')}
          onClick={() => { setCountsKey(k => k + 1); if (selectedMailboxId) void fetchRealEmails(); else void fetchAccounts(); }}
          disabled={loadingAccounts || loadingEmails || loadingOlder} hideLabelOnMobile />
      </OutlookRibbon>

      <OutlookPanes
        foldersOpen={menu.foldersOpen}
        foldersHidden={menu.foldersHidden}
        onCloseFolders={menu.close}
        readingOpen={readingOpen || peopleOpen}
        rail={(
          <>
            <RailButton icon={<Mail />} label={L('mailx.app_title', 'DGT Mail')} active={!peopleOpen} onClick={() => setPeopleOpen(false)} />
            <RailButton icon={<Users />} label={s.t('system_users', 'System users')} active={peopleOpen} onClick={() => setPeopleOpen(v => !v)} />
          </>
        )}
        folders={(
          <div className="pb-4">
            <div className="px-4 pb-1 pt-3 text-xs font-semibold text-[#0f6cbd]">{s.t(ROLE_TITLE[role][0], ROLE_TITLE[role][1])}</div>
            <button type="button" onClick={() => { setPeopleOpen(true); menu.close(); }}
              className="mx-1.5 flex w-[calc(100%-0.75rem)] items-center gap-2.5 rounded-md px-3 py-1.5 text-start text-sm text-slate-700 hover:bg-[#eef2f7] min-[700px]:hidden dark:text-slate-300">
              <Users className="h-4 w-4 text-[#0f6cbd]" />{s.t('system_users', 'System users')} ({recipients.length})
            </button>
            {mailboxGroups.map(([country, boxes]) => (
              <FolderGroup key={country || '-'} label={country ? localizeCountryName(country, s.lang) : L('mailx.other_mailboxes', 'Other mailboxes')}>
                {boxes.map(mb => {
                  const isSelected = mb.id === selectedMailboxId;
                  const c = counts[mb.id];
                  const inboxUnread = isSelected && activeFolder === 'inbox' && !emailError ? unreadCount : c?.state === 'ok' ? c.unread : 0;
                  const subtitle = [mb.displayName !== mb.emailAddress ? mb.displayName : null, mb.cityBranchName ?? mb.countryBranchName]
                    .filter((v, i, all) => v && all.indexOf(v) === i).join(' · ');
                  return (
                    <MailboxNode
                      key={mb.id}
                      address={mb.emailAddress}
                      subtitle={subtitle || undefined}
                      unread={inboxUnread}
                      warning={c?.state === 'no_password' ? s.t('box_no_password', 'Password not saved yet') : c?.state === 'error' ? s.t('box_no_connect', 'Could not connect') : undefined}
                      expanded={isSelected && collapsedId !== mb.id}
                      onToggle={() => {
                        if (isSelected) setCollapsedId(id => (id === mb.id ? null : mb.id));
                        else { setCollapsedId(null); selectFolder(mb.id, 'inbox'); }
                      }}
                    >
                      {FOLDERS.map(f => (
                        <FolderItem key={f.id} icon={f.icon} label={f.label} active={isSelected && activeFolder === f.id && !peopleOpen}
                          count={f.id === 'inbox' ? inboxUnread : undefined}
                          onClick={() => selectFolder(mb.id, f.id)} testId={isSelected ? `folder-${f.id}` : undefined} />
                      ))}
                    </MailboxNode>
                  );
                })}
              </FolderGroup>
            ))}
          </div>
        )}
        list={(
          <OutlookMessageList
            items={listItems}
            selectedId={activeEmail?.id ?? null}
            onOpen={openEmail}
            onToggleStar={toggleStar}
            starLabel={L('mailx.flag', 'Flag')}
            header={<ListTabs count={loadingEmails ? undefined : filteredEmails.length} />}
            empty={listEmpty}
            footer={(
              <>
                {refreshFailed && (
                  <button type="button" onClick={() => void fetchRealEmails()} className="w-full px-3 py-2 text-xs font-semibold text-[#b91c1c]">
                    {s.t('box_no_connect', 'Could not connect')} · {L('mailx.retry', 'Retry')}
                  </button>
                )}
                {nextBeforeUid !== null && !emailError && !loadingEmails && (
                  <button type="button" disabled={loadingOlder} onClick={() => void fetchRealEmails({ beforeUid: nextBeforeUid })}
                    className="w-full px-3 py-3 text-sm font-semibold text-[#0f6cbd] disabled:opacity-50">
                    {loadingOlder ? L('mailx.connecting_mail', 'Connecting to mail server...') : olderFailed ? L('mailx.retry', 'Retry') : s.tGlobal('common.load_more', 'Load more')}
                  </button>
                )}
              </>
            )}
          />
        )}
        reading={peopleOpen ? (
          <SystemUsersPanel role={role} screen={s} recipients={recipients} onClose={() => setPeopleOpen(false)}
            onWrite={(list) => { setPeopleOpen(false); startNewMail(list.join(', ')); }} />
        ) : activeEmail ? (
          <div className="flex min-h-full flex-col" data-testid="mail-reading-pane">
            <ReadingHeader
              subject={activeEmail.subject}
              senderName={activeEmail.senderName}
              senderEmail={activeEmail.senderEmail}
              to={activeEmail.recipientEmail}
              time={activeEmail.fullDate}
              onBack={() => setReadingOpen(false)}
              badge={(
                <button type="button" onClick={() => toggleStar(activeEmail.id)} aria-label={L('mailx.flag', 'Flag')} title={L('mailx.flag', 'Flag')} aria-pressed={activeEmail.isStarred}>
                  <Star className={`h-4 w-4 ${activeEmail.isStarred ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
                </button>
              )}
              actions={(
                <>
                  <PillButton icon={<Reply />} label={L('mailx.reply', 'Reply')} onClick={() => setReplyExpanded(true)} />
                  <PillButton icon={<ReplyAll />} label={L('mailx.reply_all', 'Reply all')} onClick={startReplyAll} />
                  <PillButton icon={<Forward />} label={L('mailx.forward', 'Forward')} onClick={startForward} />
                </>
              )}
            />

            <div className="min-w-0 px-4 py-4 text-sm leading-relaxed text-slate-800 sm:px-6 dark:text-slate-200 whitespace-pre-wrap [overflow-wrap:anywhere]" dir="auto">
              {activeEmail.body
                ? splitMailBody(activeEmail.body).map((part, index) => part.kind === 'link'
                  ? <a key={index} className="text-[#0f6cbd] underline underline-offset-2 dark:text-blue-300" href={part.href} target="_blank" rel="noopener noreferrer" dir="ltr">{part.text}</a>
                  : <Fragment key={index}>{part.text}</Fragment>)
                : <span className="text-slate-400">{L('mailx.empty_body', '(Empty message body)')}</span>}
            </div>

            <div className="px-4 sm:px-6">
              <MessageAttachments
                mailboxId={selectedMailboxId}
                messageId={activeEmail.id}
                folder={activeFolder === 'starred' ? 'inbox' : activeFolder}
                files={activeEmail.attachments}
                screen={s}
              />
            </div>

            {/* Inline reply, as in Outlook */}
            <div className="mt-auto border-t border-[#e5e7eb] px-4 py-4 sm:px-6 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <MailAvatar name={session?.fullName || box || 'ME'} seed={box} size="sm" />
                <div className="min-w-0 flex-1">
                  {!replyExpanded ? (
                    <button type="button" onClick={() => setReplyExpanded(true)}
                      className="w-full rounded-md border border-[#d1d5db] bg-white p-3 text-start text-sm text-slate-400 hover:border-[#0f6cbd] dark:border-slate-700 dark:bg-slate-900">
                      {L('mailx.click_to_reply', 'Click to reply or forward...')}
                    </button>
                  ) : (
                    <div className="space-y-2 rounded-md border border-[#d1d5db] bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                      <div className="text-xs text-[#6b7280]">
                        {L('mailx.replying_to', 'Replying to')}: <span dir="ltr" className="font-semibold text-slate-700 dark:text-slate-300">{activeEmail.senderEmail}</span>
                      </div>
                      <textarea
                        rows={4}
                        value={replyText}
                        onChange={e => setReplyText(e.target.value)}
                        placeholder={L('mailx.type_response', 'Type your response here...')}
                        dir="auto"
                        className="w-full rounded-md border border-[#e5e7eb] bg-white p-2.5 text-sm text-slate-900 focus:border-[#0f6cbd] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                      {replyError && <p className="text-xs font-semibold text-[#b91c1c]">{replyError}</p>}
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={handleSendReply} disabled={isReplying || !replyText.trim()}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#0f6cbd] px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
                          <SendHorizontal className="h-4 w-4 rtl:-scale-x-100" />
                          <span>{isReplying ? L('mailx.sending', 'Sending...') : L('mailx.send_reply', 'Send Reply')}</span>
                        </button>
                        <VoiceDictateButton value={replyText} onChange={setReplyText} />
                        <button type="button" onClick={() => setReplyExpanded(false)} className="ms-auto px-3 py-1.5 text-sm text-slate-500 hover:text-slate-700">
                          {L('mailx.cancel', 'Cancel')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <ReadingEmpty icon={<Mail />} title={L('mailx.select_mail', 'Select an item to read')} detail={L('mailx.nothing_selected', 'Nothing is selected')} />
        )}
      />

      {/* Floating compose panel (full screen on phones) */}
      {showCompose && (
        <ComposePanel title={L('mailx.new_message', 'New message')} onClose={() => setShowCompose(false)} testId="mail-compose">
          <form onSubmit={handleSendCompose} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto">
              {composeSuccess && (
                <div className="flex items-center gap-2 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-700">
                  <CheckCheck className="h-4 w-4" />
                  <span>{L('mailx.email_sent_success', 'Email sent successfully via')} <span dir="ltr">{composeMailbox?.emailAddress}</span></span>
                </div>
              )}
              {composeNotice && !composeSuccess && (
                <div className="flex items-center gap-2 bg-[#f0f9ff] px-4 py-2 text-xs font-semibold text-[#0f6cbd]"><Save className="h-4 w-4" /><span>{composeNotice}</span></div>
              )}
              {composeError && (
                <div className="flex items-center gap-2 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700">
                  <X className="h-4 w-4 flex-shrink-0 text-red-600" />
                  <span>{composeError}</span>
                </div>
              )}

              <ComposeRow label={L('mailx.from', 'From')} htmlFor="mail-from">
                <select
                  id="mail-from"
                  value={composeMailbox?.id ?? ''}
                  onChange={e => { setComposeFromId(e.target.value); setComposeError(null); }}
                  disabled={availableMailboxes.length <= 1}
                  dir="ltr"
                  className={`${composeInputClass} font-medium`}
                >
                  {availableMailboxes.map(mb => (
                      <option key={mb.id} value={mb.id}>
                        {mb.displayName} &lt;{mb.emailAddress}&gt;
                      </option>
                    ))}
                </select>
              </ComposeRow>
              <ComposeRow label={L('mailx.to', 'To')} htmlFor="mail-to">
                <input id="mail-to" type="text" dir="ltr" required list="mail-people" value={composeTo} onChange={e => setComposeTo(e.target.value)}
                  placeholder={L('mailx.to_placeholder', 'Name or e-mail address')} className={composeInputClass} />
              </ComposeRow>
              <ComposeRow label={L('mailx.cc', 'Cc')} htmlFor="mail-cc">
                <input id="mail-cc" type="text" dir="ltr" list="mail-people" value={composeCc} onChange={e => setComposeCc(e.target.value)} className={composeInputClass} />
              </ComposeRow>
              <datalist id="mail-people">
                {recipients.map(r => <option key={r.id} value={r.email}>{r.name}</option>)}
              </datalist>
              <ComposeRow label={L('mailx.subject', 'Subject')} htmlFor="mail-subject">
                <input id="mail-subject" type="text" required dir="auto" value={composeSubject} onChange={e => setComposeSubject(e.target.value)}
                  placeholder={L('mailx.add_subject', 'Add a subject')} className={composeInputClass} />
              </ComposeRow>
              <textarea
                rows={10}
                required
                dir="auto"
                placeholder={L('mailx.write_message', 'Write your email message here...')}
                value={composeBody}
                onChange={e => setComposeBody(e.target.value)}
                className="block w-full resize-y border-0 bg-transparent px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-0 dark:text-white"
              />

              {composeFiles.length > 0 && (
                <div className="flex flex-wrap gap-2 px-4 pb-3">
                  {composeFiles.map((file, idx) => (
                    <span key={`${file.name}-${idx}`} className="flex items-center gap-1.5 rounded-md border border-[#d1d5db] bg-[#fafbfc] px-2.5 py-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
                      <Paperclip className="h-3 w-3" /><span dir="ltr" className="break-all">{file.name}</span>
                      <button type="button" aria-label={s.t('remove', 'Remove')} onClick={() => setComposeFiles(list => list.filter((_, i) => i !== idx))}>
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[#e5e7eb] px-4 py-2.5 dark:border-slate-800">
              <button type="submit" disabled={isSending}
                className="inline-flex items-center gap-2 rounded-md bg-[#0f6cbd] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#115ea3] disabled:opacity-60">
                <Send className="h-4 w-4 rtl:-scale-x-100" />
                <span>{isSending ? L('mailx.sending', 'Sending...') : L('mailx.send', 'Send')}</span>
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-2 text-sm text-slate-700 hover:bg-[#e8eef7] dark:text-slate-200 dark:hover:bg-slate-800">
                <Paperclip className="h-4 w-4" />
                {L('mailx.attach', 'Attach')}
                <input type="file" multiple className="sr-only" data-testid="compose-files"
                  onChange={e => { addFiles(e.target.files); e.target.value = ''; }} />
              </label>
              <VoiceDictateButton value={composeBody} onChange={setComposeBody} />
              <button type="button" onClick={() => void handleSaveDraft()} disabled={!canSaveDraft} title={L('mailx.save_draft_hint', 'One recipient, a subject and a message are needed to save a draft')}
                className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-sm text-slate-700 hover:bg-[#e8eef7] disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800">
                <Save className="h-4 w-4" />{L('mailx.save_draft', 'Save draft')}
              </button>
              <button type="button" onClick={() => { setShowCompose(false); resetCompose(); }}
                className="ms-auto inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-sm text-slate-600 hover:bg-[#e8eef7] dark:text-slate-300 dark:hover:bg-slate-800">
                <Trash2 className="h-4 w-4" />{L('mailx.discard', 'Discard')}
              </button>
            </div>
          </form>
        </ComposePanel>
      )}
    </OutlookFrame>
  );
}
