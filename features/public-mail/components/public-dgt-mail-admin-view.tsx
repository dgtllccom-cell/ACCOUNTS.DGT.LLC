'use client';

import { useState, useEffect, useMemo } from 'react';
import { Check, Eye, EyeOff, ExternalLink, Mail, RotateCw, UserPlus, Users, X } from 'lucide-react';
import { useErpScreen } from '@/lib/i18n/use-erp-screen';
import {
  FolderGroup,
  FolderItem,
  ListState,
  ListTabs,
  MailAvatar,
  OutlookFrame,
  OutlookMessageList,
  OutlookPanes,
  OutlookRibbon,
  OutlookTopBar,
  ReadingEmpty,
  RibbonButton,
  RibbonDivider,
  useOutlookMenu,
  type OutlookListItem,
} from '@/features/email/components/outlook/outlook-ui';

interface PublicMailUser {
  id: string;
  username: string;
  email_address: string;
  display_name: string;
  storage_quota_mb: number;
  storage_used_mb: number;
  plan_type: string;
  status: string;
  last_login: string | null;
  created_at: string;
}

const fieldClass = 'w-full rounded-md border border-[#d1d5db] bg-white px-3 py-2 text-sm focus:border-[#0f6cbd] focus:outline-none focus:ring-1 focus:ring-[#0f6cbd] dark:border-slate-700 dark:bg-slate-900';

/**
 * PUBLIC DGT MAIL (Super Admin): the public @dgt.llc accounts in the Outlook-style mail
 * layout. Each account reads its own mail in the public webmail (/mail/inbox) after
 * signing in; this screen lists the accounts and creates new ones.
 */
export function PublicDgtMailAdminView() {
  const s = useErpScreen('public_mail');
  const L = s.tGlobal;
  const menu = useOutlookMenu();
  const [users, setUsers] = useState<PublicMailUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [readingOpen, setReadingOpen] = useState(false);

  const [formData, setFormData] = useState({
    username: '',
    displayName: '',
    password: '',
    storageQuotaMb: 1000,
    planType: 'free',
  });

  useEffect(() => {
    fetchUsers();
  }, []);

  async function fetchUsers() {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetch('/api/public-mail/users', {
        credentials: 'include'
      });
      if (!res.ok) throw new Error('Failed to fetch users');
      const data = await res.json();
      setUsers(data.data?.users || []);
    } catch (err) {
      console.error('Error fetching users:', err);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }

  async function checkUsernameAvailability() {
    if (!formData.username.trim()) {
      setUsernameAvailable(null);
      return;
    }
    setCheckingUsername(true);
    try {
      const res = await fetch(`/api/public-mail/check-username?username=${encodeURIComponent(formData.username)}`);
      const data = await res.json();
      setUsernameAvailable(data.available);
    } catch {
      setUsernameAvailable(null);
    } finally {
      setCheckingUsername(false);
    }
  }

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!usernameAvailable) return;
    setCreating(true);
    setCreateError(null);
    try {
      const res = await fetch('/api/public-mail/users', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || L('mailx.create_failed', 'Could not create the account'));

      setFormData({ username: '', displayName: '', password: '', storageQuotaMb: 1000, planType: 'free' });
      setShowForm(false);
      setUsernameAvailable(null);
      await fetchUsers();
    } catch (err) {
      setCreateError((err instanceof Error && err.message) || L('mailx.create_failed', 'Could not create the account'));
    } finally {
      setCreating(false);
    }
  }

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => `${u.username} ${u.email_address} ${u.display_name}`.toLowerCase().includes(q));
  }, [users, search]);

  const selected = users.find((u) => u.id === selectedId) ?? null;
  const addressOf = (u: PublicMailUser) => u.email_address || `${u.username}@dgt.llc`;
  const statusLabel = (status: string) => (status === 'active' ? L('mailx.status_active', 'Active') : status);

  const items: OutlookListItem[] = shown.map((u) => {
    const when = new Date(u.last_login ?? u.created_at);
    const ts = Number.isFinite(when.getTime()) ? when.getTime() : 0;
    return {
      id: u.id,
      name: u.display_name || u.username,
      avatarSeed: addressOf(u),
      subject: addressOf(u),
      preview: `${u.storage_used_mb}/${u.storage_quota_mb} MB · ${u.plan_type} · ${statusLabel(u.status)}`,
      time: ts ? when.toLocaleDateString([], { day: 'numeric', month: 'short' }) : '—',
      timeTitle: ts ? when.toLocaleString() : undefined,
      timestamp: ts,
      unread: false,
      starred: false,
      hasAttachment: false,
    };
  });

  const openForm = () => { setShowForm(true); setSelectedId(null); setReadingOpen(true); setCreateError(null); menu.close(); };
  const openAccount = (id: string) => { setSelectedId(id); setShowForm(false); setReadingOpen(true); menu.close(); };

  const detailRow = (label: string, value: React.ReactNode) => (
    <div className="grid grid-cols-[9rem_1fr] gap-3 border-b border-[#eef0f3] py-2 text-sm dark:border-slate-800">
      <span className="text-[#6b7280]">{label}</span>
      <span className="min-w-0 break-words">{value}</span>
    </div>
  );

  return (
    <OutlookFrame dir={s.dir} testId="public-dgt-mail-admin">
      <OutlookTopBar
        title={L('mailx.public_title', 'Public DGT Mail')}
        onMenu={menu.toggle}
        search={search}
        onSearch={setSearch}
        searchPlaceholder={L('mailx.search_accounts', 'Search public accounts')}
        avatarName="PD"
      />

      <OutlookRibbon>
        <RibbonButton primary icon={<UserPlus />} label={L('mailx.create_account', 'Create account')} onClick={openForm} testId="public-mail-create" />
        <RibbonDivider />
        <RibbonButton icon={<ExternalLink />} label={L('mailx.open_webmail', 'Open webmail')} onClick={() => window.open('/mail/login', '_blank', 'noopener')} />
        <RibbonButton icon={<RotateCw className={loading ? 'animate-spin' : ''} />} label={L('mailx.refresh', 'Refresh')} onClick={() => void fetchUsers()} disabled={loading} hideLabelOnMobile />
      </OutlookRibbon>

      <OutlookPanes
        foldersOpen={menu.foldersOpen}
        foldersHidden={menu.foldersHidden}
        onCloseFolders={menu.close}
        readingOpen={readingOpen && (showForm || !!selected)}
        folders={(
          <FolderGroup label={L('mailx.public_accounts', 'Public accounts')}>
            <FolderItem icon={<Users />} label={`${L('mailx.all_accounts', 'All accounts')}`} count={users.length} active={!selectedId && !showForm}
              onClick={() => { setSelectedId(null); setShowForm(false); setReadingOpen(false); menu.close(); }} />
            {users.map((u) => (
              <FolderItem key={u.id} icon={<Mail />} label={addressOf(u)} active={u.id === selectedId} onClick={() => openAccount(u.id)} />
            ))}
          </FolderGroup>
        )}
        list={(
          <OutlookMessageList
            items={items}
            selectedId={selectedId}
            onOpen={openAccount}
            header={<ListTabs count={loading ? undefined : shown.length} />}
            empty={loading ? (
              <ListState icon={<RotateCw className="animate-spin text-[#0f6cbd]" />} title={L('mailx.loading_accounts', 'Loading accounts...')} />
            ) : loadFailed ? (
              <ListState icon={<Mail className="text-[#b91c1c]" />} title={L('mailx.accounts_failed', 'Could not load the accounts')}
                action={<button type="button" onClick={() => void fetchUsers()} className="text-sm font-semibold text-[#0f6cbd]">{L('mailx.retry', 'Retry')}</button>} />
            ) : (
              <ListState icon={<Users />} title={search.trim() ? L('mailx.no_accounts_match', 'No matching accounts') : L('mailx.no_accounts', 'No public accounts yet')} />
            )}
          />
        )}
        reading={showForm ? (
          <form onSubmit={handleCreateAccount} className="mx-auto w-full max-w-2xl space-y-4 p-4 sm:p-6" data-testid="public-mail-create-form">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setReadingOpen(false)} className="rounded-md p-1 text-slate-600 hover:bg-[#e8eef7] min-[1100px]:hidden" aria-label={L('mailx.back', 'Back to list')}>
                <X className="h-5 w-5" />
              </button>
              <h2 className="text-xl font-semibold">{L('mailx.create_account', 'Create account')}</h2>
            </div>
            {createError && <p className="rounded-md bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{createError}</p>}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pm-username" className="mb-1.5 block text-sm font-semibold">{L('mailx.username', 'Username')}</label>
                <div className="flex items-center gap-2">
                  <input
                    id="pm-username"
                    type="text"
                    dir="ltr"
                    required
                    value={formData.username}
                    onChange={(e) => {
                      setFormData({ ...formData, username: e.target.value });
                      setUsernameAvailable(null);
                    }}
                    onBlur={checkUsernameAvailability}
                    className={fieldClass}
                  />
                  <span dir="ltr" className="shrink-0 text-sm text-slate-500">@dgt.llc</span>
                  {usernameAvailable === true && <Check className="h-5 w-5 shrink-0 text-green-600" aria-label={L('mailx.available', 'Available')} />}
                  {usernameAvailable === false && <X className="h-5 w-5 shrink-0 text-red-600" aria-label={L('mailx.taken', 'Already taken')} />}
                </div>
                {checkingUsername && <span className="text-xs text-slate-500">{L('mailx.checking', 'Checking...')}</span>}
                {usernameAvailable === false && <span className="text-xs text-red-600">{L('mailx.taken', 'Already taken')}</span>}
              </div>

              <div>
                <label htmlFor="pm-display" className="mb-1.5 block text-sm font-semibold">{L('mailx.display_name', 'Display name')}</label>
                <input
                  id="pm-display"
                  type="text"
                  dir="auto"
                  value={formData.displayName}
                  onChange={(e) => setFormData({ ...formData, displayName: e.target.value })}
                  placeholder={s.tGlobal('common.name', 'Name')}
                  className={fieldClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pm-password" className="mb-1.5 block text-sm font-semibold">{L('mailx.initial_password', 'Initial password')}</label>
                <div className="flex gap-2">
                  <input
                    id="pm-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    className={fieldClass}
                  />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} className="rounded p-2 hover:bg-slate-200"
                    aria-label={showPassword ? L('mailx.hide_password', 'Hide password') : L('mailx.show_password', 'Show password')}>
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="pm-plan" className="mb-1.5 block text-sm font-semibold">{L('mailx.plan_type', 'Plan type')}</label>
                <select id="pm-plan" value={formData.planType} onChange={(e) => setFormData({ ...formData, planType: e.target.value })} className={fieldClass}>
                  <option value="free">{L('mailx.plan_free', 'Free (1 GB)')}</option>
                  <option value="pro">{L('mailx.plan_pro', 'Pro (10 GB)')}</option>
                  <option value="business">{L('mailx.plan_business', 'Business (100 GB)')}</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="pm-quota" className="mb-1.5 block text-sm font-semibold">{L('mailx.storage_quota', 'Storage quota (MB)')}</label>
              <input
                id="pm-quota"
                type="number"
                value={formData.storageQuotaMb}
                onChange={(e) => setFormData({ ...formData, storageQuotaMb: parseInt(e.target.value) })}
                className={fieldClass}
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button type="submit" disabled={usernameAvailable !== true || creating}
                className="rounded-md bg-[#0f6cbd] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115ea3] disabled:opacity-50">
                {L('mailx.create_account', 'Create account')}
              </button>
              <button type="button" onClick={() => { setShowForm(false); setReadingOpen(false); }}
                className="rounded-md px-4 py-2 text-sm text-slate-700 hover:bg-[#e8eef7] dark:text-slate-200">
                {L('mailx.cancel', 'Cancel')}
              </button>
            </div>
          </form>
        ) : selected ? (
          <div className="p-4 sm:p-6" data-testid="public-mail-account">
            <div className="flex flex-wrap items-start gap-3 border-b border-[#e5e7eb] pb-4 dark:border-slate-800">
              <button type="button" onClick={() => setReadingOpen(false)} className="rounded-md p-1 text-slate-600 hover:bg-[#e8eef7] min-[1100px]:hidden" aria-label={L('mailx.back', 'Back to list')}>
                <X className="h-5 w-5" />
              </button>
              <MailAvatar name={selected.display_name || selected.username} seed={addressOf(selected)} size="lg" />
              <div className="min-w-0 flex-1">
                <h2 className="break-words text-xl font-semibold">{selected.display_name || selected.username}</h2>
                <div dir="ltr" className="break-all text-sm text-[#6b7280]">{addressOf(selected)}</div>
              </div>
            </div>
            <div className="mt-3">
              {detailRow(L('mailx.username', 'Username'), <span dir="ltr">{selected.username}</span>)}
              {detailRow(L('mailx.plan_type', 'Plan type'), selected.plan_type)}
              {detailRow(L('mailx.status', 'Status'), <span className={selected.status === 'active' ? 'text-green-700' : 'text-red-700'}>{statusLabel(selected.status)}</span>)}
              {detailRow(L('mailx.storage', 'Storage'), (
                <span className="block">
                  <span className="tabular-nums">{selected.storage_used_mb}/{selected.storage_quota_mb} MB</span>
                  <span className="mt-1 block h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                    <span className="block h-full rounded-full bg-[#0f6cbd]" style={{ width: `${Math.min(100, Math.round((selected.storage_used_mb / (selected.storage_quota_mb || 1)) * 100))}%` }} />
                  </span>
                </span>
              ))}
              {detailRow(L('mailx.created', 'Created'), selected.created_at ? new Date(selected.created_at).toLocaleString() : '—')}
              {detailRow(L('mailx.last_login', 'Last sign-in'), selected.last_login ? new Date(selected.last_login).toLocaleString() : '—')}
            </div>
            <div className="mt-4 rounded-lg border border-[#bfdbfe] bg-[#f0f9ff] p-3 text-sm text-[#0b3a6e] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              {L('mailx.webmail_note', 'This account reads and sends its mail in DGT webmail after signing in with its own password.')}
              <button type="button" onClick={() => window.open('/mail/login', '_blank', 'noopener')} className="ms-2 inline-flex items-center gap-1 font-semibold text-[#0f6cbd] underline">
                <ExternalLink className="h-3.5 w-3.5" />{L('mailx.open_webmail', 'Open webmail')}
              </button>
            </div>
          </div>
        ) : (
          <ReadingEmpty icon={<Users />} title={L('mailx.select_account', 'Select an account')} detail={L('mailx.public_accounts', 'Public accounts')} />
        )}
      />
    </OutlookFrame>
  );
}
