'use client';

/**
 * Outlook.com / Hotmail-style mail chrome shared by the branch mail workspace
 * (features/email/components/email-workspace.tsx) and Public DGT Mail
 * (features/public-mail/components/*). Presentation only: every list, count and
 * action comes from the caller's existing mail API — nothing here invents data.
 *
 * Responsive: under 1100px the reading pane replaces the message list while a
 * mail is open (back arrow); under 700px the folder pane sits behind the menu button.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ChevronDown, ChevronRight, Menu, Paperclip, Search, Star, X } from 'lucide-react';
import { useErpScreen } from '@/lib/i18n/use-erp-screen';

export const OUTLOOK_BLUE = '#0f6cbd';

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

/* ------------------------------------------------------------------ avatar */

const AVATAR_COLOURS = [
  'bg-[#0f6cbd]', 'bg-[#b91c1c]', 'bg-[#047857]', 'bg-[#7c3aed]',
  'bg-[#b45309]', 'bg-[#0e7490]', 'bg-[#be185d]', 'bg-[#4d7c0f]',
];

export function initialsOf(nameOrEmail: string): string {
  const clean = (nameOrEmail || '').replace(/<.*?>/g, '').trim();
  const words = clean.split(/[\s._@-]+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (clean.slice(0, 2) || '?').toUpperCase();
}

export function avatarColour(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_COLOURS[Math.abs(hash) % AVATAR_COLOURS.length];
}

export function MailAvatar({ name, seed, size = 'md' }: { name: string; seed?: string; size?: 'sm' | 'md' | 'lg' }) {
  const dims = size === 'lg' ? 'h-11 w-11 text-sm' : size === 'sm' ? 'h-8 w-8 text-[11px]' : 'h-9 w-9 text-xs';
  return (
    <span aria-hidden className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white', dims, avatarColour(seed ?? name))}>
      {initialsOf(name)}
    </span>
  );
}

/* ------------------------------------------------------------------- frame */

/** Root of the mail app. `fullScreen` fills the viewport (public webmail); otherwise it fits the ERP dashboard. */
export function OutlookFrame({ dir, fullScreen, children, testId }: { dir: 'rtl' | 'ltr'; fullScreen?: boolean; children: ReactNode; testId?: string }) {
  return (
    <div
      dir={dir}
      data-testid={testId}
      className={cx(
        'relative flex flex-col overflow-hidden bg-white text-[#1f2937] dark:bg-slate-950 dark:text-slate-100',
        fullScreen
          ? 'h-[100dvh] w-full'
          : 'm-2 h-[calc(100dvh-6.5rem)] min-h-[560px] rounded-xl border border-[#e5e7eb] shadow-sm sm:m-3 dark:border-slate-800',
      )}
    >
      {children}
    </div>
  );
}

/* ---------------------------------------------------------------- top bar */

export function OutlookTopBar({
  title, onMenu, search, onSearch, searchPlaceholder, address, avatarName, actions,
}: {
  title: string;
  onMenu: () => void;
  search: string;
  onSearch: (value: string) => void;
  searchPlaceholder: string;
  /** Mailbox currently open, shown at the end of the bar. */
  address?: string;
  avatarName: string;
  /** Icon buttons / menus beside the address (settings etc.). */
  actions?: ReactNode;
}) {
  const s = useErpScreen('mailx');
  return (
    <header className="flex shrink-0 items-center gap-2 bg-[#0f6cbd] px-2 py-2 text-white sm:gap-3 sm:px-3">
      <button type="button" onClick={onMenu} aria-label={s.tGlobal('mailx.menu', 'Folders menu')} title={s.tGlobal('mailx.menu', 'Folders menu')}
        className="rounded-md p-1.5 hover:bg-white/15">
        <Menu className="h-5 w-5" />
      </button>
      <span className="whitespace-nowrap text-base font-bold sm:text-lg">{title}</span>
      <label className="relative mx-1 min-w-0 flex-1 sm:mx-3 sm:max-w-xl">
        <span className="sr-only">{searchPlaceholder}</span>
        <Search className="pointer-events-none absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={searchPlaceholder}
          className="w-full rounded-md border-0 bg-white py-1.5 pe-3 ps-8 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-white/60"
        />
      </label>
      <div className="ms-auto flex items-center gap-1 sm:gap-2">
        {actions}
        {address && <span dir="ltr" className="hidden whitespace-nowrap text-sm font-medium md:inline">{address}</span>}
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-[#0f6cbd]">
          {initialsOf(avatarName)}
        </span>
      </div>
    </header>
  );
}

/** Small dropdown menu for the top bar (settings ⚙️ / ⋮). Closes on outside click and Escape. */
export function TopBarMenu({ icon, label, children, testId }: { icon: ReactNode; label: string; children: ReactNode; testId?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" data-testid={testId} onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={label} title={label}
        className="rounded-md p-1.5 hover:bg-white/15 [&>svg]:h-5 [&>svg]:w-5">
        {icon}
      </button>
      {open && (
        <div role="menu" onClick={() => setOpen(false)}
          className="absolute end-0 top-full z-40 mt-1 w-64 overflow-hidden rounded-lg border border-[#e5e7eb] bg-white py-1 text-sm text-slate-800 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          {children}
        </div>
      )}
    </div>
  );
}

export const menuItemClass = 'flex w-full items-center gap-2.5 px-3 py-2 text-start hover:bg-[#f5f8fc] dark:hover:bg-slate-800 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0 [&>svg]:text-[#0f6cbd]';

/* ------------------------------------------------------------------ ribbon */

export function OutlookRibbon({ children }: { children: ReactNode }) {
  return (
    <div role="toolbar" className="flex shrink-0 flex-wrap items-center gap-1 border-b border-[#e5e7eb] bg-[#fafbfc] px-2 py-1.5 sm:px-3 dark:border-slate-800 dark:bg-slate-900">
      {children}
    </div>
  );
}

export function RibbonButton({
  icon, label, onClick, disabled, primary, danger, active, testId, hideLabelOnMobile,
}: {
  icon: ReactNode;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  primary?: boolean;
  danger?: boolean;
  active?: boolean;
  testId?: string;
  hideLabelOnMobile?: boolean;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      title={label}
      className={cx(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0',
        primary
          ? 'me-1 bg-[#0f6cbd] px-3.5 py-2 font-semibold text-white shadow-sm hover:bg-[#115ea3]'
          : cx('px-2.5 py-1.5 hover:bg-[#e8eef7] dark:hover:bg-slate-800', danger ? 'text-[#b91c1c]' : 'text-slate-700 dark:text-slate-200', active && 'bg-[#dbeafe] dark:bg-slate-800'),
      )}
    >
      {icon}
      <span className={hideLabelOnMobile ? 'hidden sm:inline' : undefined}>{label}</span>
    </button>
  );
}

export function RibbonDivider() {
  return <span aria-hidden className="mx-1 hidden h-5 w-px bg-[#d1d5db] sm:inline-block dark:bg-slate-700" />;
}

/* -------------------------------------------------------------------- body */

/**
 * Three panes under the ribbon. `foldersOpen` shows the folder pane over the list on
 * phones (<700px); `readingOpen` swaps the list for the reading pane below 1100px.
 */
export function OutlookPanes({
  rail, folders, list, reading, foldersOpen, onCloseFolders, readingOpen, foldersHidden,
}: {
  rail?: ReactNode;
  folders: ReactNode;
  list: ReactNode;
  reading: ReactNode;
  foldersOpen: boolean;
  onCloseFolders: () => void;
  readingOpen: boolean;
  /** Desktop: the menu button collapses the folder pane. */
  foldersHidden?: boolean;
}) {
  return (
    <div className="relative flex min-h-0 flex-1">
      {rail && (
        <nav className="hidden w-12 shrink-0 flex-col items-center gap-1 border-e border-[#e5e7eb] bg-[#f5f7fa] py-2 min-[700px]:flex dark:border-slate-800 dark:bg-slate-900">
          {rail}
        </nav>
      )}
      {foldersOpen && (
        <button type="button" aria-hidden tabIndex={-1} onClick={onCloseFolders} className="absolute inset-0 z-20 bg-slate-900/30 min-[700px]:hidden" />
      )}
      <aside
        className={cx(
          'min-h-0 w-64 shrink-0 overflow-y-auto border-e border-[#e5e7eb] bg-[#fafbfc] dark:border-slate-800 dark:bg-slate-900',
          foldersOpen ? 'absolute inset-y-0 start-0 z-30 block shadow-xl' : 'hidden',
          foldersHidden ? 'min-[700px]:hidden' : 'min-[700px]:static min-[700px]:block min-[700px]:shadow-none',
        )}
      >
        {folders}
      </aside>
      <section
        className={cx(
          'min-h-0 w-full flex-col border-e border-[#e5e7eb] dark:border-slate-800 min-[1100px]:flex min-[1100px]:w-[380px] min-[1100px]:shrink-0',
          readingOpen ? 'hidden' : 'flex',
        )}
      >
        {list}
      </section>
      <section className={cx('min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-white dark:bg-slate-950 min-[1100px]:flex', readingOpen ? 'flex' : 'hidden')}>
        {reading}
      </section>
    </div>
  );
}

export function RailButton({ icon, label, active, onClick, href }: { icon: ReactNode; label: string; active?: boolean; onClick?: () => void; href?: string }) {
  const cls = cx(
    'relative flex h-9 w-9 items-center justify-center rounded-md [&>svg]:h-5 [&>svg]:w-5',
    active ? 'bg-[#dbeafe] text-[#0f6cbd] before:absolute before:inset-y-1.5 before:start-0 before:w-[3px] before:rounded-full before:bg-[#0f6cbd] dark:bg-slate-800' : 'text-slate-500 hover:bg-[#e8eef7] dark:hover:bg-slate-800',
  );
  if (href) return <a href={href} title={label} aria-label={label} className={cls}>{icon}</a>;
  return <button type="button" onClick={onClick} title={label} aria-label={label} aria-pressed={active} className={cls}>{icon}</button>;
}

/* ------------------------------------------------------------ folder pane */

export function FolderGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="py-1">
      <div className="px-4 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wide text-[#6b7280]">{label}</div>
      {children}
    </div>
  );
}

export function MailboxNode({
  address, subtitle, unread, expanded, onToggle, children, warning,
}: {
  address: string;
  subtitle?: string;
  unread?: number;
  expanded: boolean;
  onToggle: () => void;
  children?: ReactNode;
  /** Shown under the address when the mailbox cannot be read (no password, no connection). */
  warning?: string;
}) {
  return (
    <div>
      <button type="button" onClick={onToggle} aria-expanded={expanded}
        className="flex w-full items-start gap-1 px-2 py-1.5 text-start text-sm font-semibold hover:bg-[#eef2f7] dark:hover:bg-slate-800">
        {expanded ? <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" /> : <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 rtl:rotate-180" />}
        <span className="min-w-0 flex-1">
          <span dir="ltr" className="block break-all rtl:text-right">{address}</span>
          {subtitle && <span className="block text-[11px] font-normal text-[#6b7280]">{subtitle}</span>}
          {warning && <span className="block text-[11px] font-semibold text-[#b45309]">{warning}</span>}
        </span>
        {!!unread && <span className="shrink-0 text-xs font-bold text-[#0f6cbd]">{unread}</span>}
      </button>
      {expanded && <div className="pb-1">{children}</div>}
    </div>
  );
}

export function FolderItem({ icon, label, count, active, onClick, testId }: { icon: ReactNode; label: string; count?: number; active?: boolean; onClick: () => void; testId?: string }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} aria-current={active ? 'page' : undefined}
      className={cx(
        'mx-1.5 flex w-[calc(100%-0.75rem)] items-center gap-2.5 rounded-md py-1.5 pe-3 ps-7 text-start text-sm [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0',
        active ? 'bg-[#dbeafe] font-semibold text-[#0b3a6e] dark:bg-slate-800 dark:text-white' : 'text-slate-700 hover:bg-[#eef2f7] dark:text-slate-300 dark:hover:bg-slate-800',
      )}>
      {icon}
      <span className="flex-1">{label}</span>
      {!!count && <span className="text-xs font-bold text-[#0f6cbd]">{count}</span>}
    </button>
  );
}

/* ------------------------------------------------------------ message list */

export interface OutlookListItem {
  id: string;
  /** Sender (or recipient in Sent / Drafts). */
  name: string;
  avatarSeed?: string;
  subject: string;
  preview: string;
  /** Short time shown on the row (already formatted by the caller). */
  time: string;
  timeTitle?: string;
  /** ms since epoch; 0 when unknown (goes to "Earlier"). */
  timestamp: number;
  unread: boolean;
  starred: boolean;
  hasAttachment: boolean;
  /** Optional chip before the subject (e.g. verification code). */
  badge?: ReactNode;
}

type DayGroup = 'today' | 'yesterday' | 'earlier';

export function dayGroupOf(timestamp: number, now = new Date()): DayGroup {
  if (!timestamp) return 'earlier';
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (timestamp >= start) return 'today';
  if (timestamp >= start - 86_400_000) return 'yesterday';
  return 'earlier';
}

export function OutlookMessageList({
  items, selectedId, onOpen, onToggleStar, header, empty, footer, starLabel,
}: {
  items: OutlookListItem[];
  selectedId: string | null;
  onOpen: (id: string) => void;
  onToggleStar?: (id: string) => void;
  header?: ReactNode;
  /** Rendered instead of the rows when there are none (loading / error / empty). */
  empty?: ReactNode;
  footer?: ReactNode;
  starLabel?: string;
}) {
  const s = useErpScreen('mailx');
  const groupLabel: Record<DayGroup, string> = {
    today: s.tGlobal('mailx.today', 'Today'),
    yesterday: s.tGlobal('mailx.yesterday', 'Yesterday'),
    earlier: s.tGlobal('mailx.earlier', 'Earlier'),
  };
  const now = new Date();
  let lastGroup: DayGroup | null = null;

  return (
    <>
      {header}
      <div className="min-h-0 flex-1 overflow-y-auto" data-testid="outlook-message-list">
        {items.length === 0 ? empty : items.map((item) => {
          const group = dayGroupOf(item.timestamp, now);
          const heading = group !== lastGroup ? groupLabel[group] : null;
          lastGroup = group;
          const selected = item.id === selectedId;
          return (
            <div key={item.id}>
              {heading && <div className="sticky top-0 z-[1] bg-[#f5f7fa] px-4 py-1 text-xs font-semibold text-[#6b7280] dark:bg-slate-900">{heading}</div>}
              <div
                role="button"
                tabIndex={0}
                onClick={() => onOpen(item.id)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(item.id); } }}
                aria-current={selected ? 'true' : undefined}
                className={cx(
                  'group flex cursor-pointer gap-3 border-b border-[#eef0f3] border-s-[3px] px-3 py-2.5 dark:border-slate-800',
                  selected ? 'border-s-[#0f6cbd] bg-[#dbeafe] dark:bg-slate-800' : item.unread ? 'border-s-[#0f6cbd] hover:bg-[#f5f8fc] dark:hover:bg-slate-900' : 'border-s-transparent hover:bg-[#f5f8fc] dark:hover:bg-slate-900',
                )}
              >
                <MailAvatar name={item.name} seed={item.avatarSeed} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-2">
                    <span className={cx('min-w-0 flex-1 break-words text-sm', item.unread ? 'font-bold text-slate-900 dark:text-white' : 'text-slate-800 dark:text-slate-200')}>{item.name}</span>
                    {item.hasAttachment && <Paperclip className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />}
                    <span className={cx('shrink-0 text-xs tabular-nums', item.unread ? 'font-semibold text-[#0f6cbd]' : 'text-[#6b7280]')} title={item.timeTitle}>{item.time}</span>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <span className={cx('min-w-0 flex-1 break-words text-sm', item.unread ? 'font-bold text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300')}>
                      {item.badge}{item.subject}
                    </span>
                    {onToggleStar && (
                      <button type="button" aria-label={starLabel} title={starLabel} aria-pressed={item.starred}
                        onClick={(e) => { e.stopPropagation(); onToggleStar(item.id); }}
                        className={cx('shrink-0 rounded p-0.5', item.starred ? 'text-amber-500' : 'text-slate-300 opacity-0 hover:text-amber-500 group-hover:opacity-100 focus:opacity-100')}>
                        <Star className={cx('h-3.5 w-3.5', item.starred && 'fill-amber-400')} />
                      </button>
                    )}
                  </div>
                  {/* Outlook clips the preview line at the pane edge. */}
                  <div className="overflow-hidden whitespace-nowrap text-xs text-[#6b7280]" dir="auto">{item.preview}</div>
                </div>
              </div>
            </div>
          );
        })}
        {footer}
      </div>
    </>
  );
}

/** Tabs row above the list. The mail backends have no Focused/Other sorting, so only "All" is shown. */
export function ListTabs({ count, end }: { count?: number; end?: ReactNode }) {
  const s = useErpScreen('mailx');
  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-[#e5e7eb] px-4 pt-2 dark:border-slate-800">
      <span className="border-b-2 border-[#0f6cbd] pb-1.5 text-sm font-semibold text-[#0f6cbd]">
        {s.tGlobal('mailx.all', 'All')}{count !== undefined && <span className="ms-1 font-normal text-[#6b7280]">{count}</span>}
      </span>
      <div className="ms-auto flex items-center gap-1 pb-1">{end}</div>
    </div>
  );
}

export function ListState({ icon, title, detail, action }: { icon?: ReactNode; title: string; detail?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center p-10 text-center text-sm text-slate-500">
      {icon && <div className="mb-2 text-slate-300 [&>svg]:h-8 [&>svg]:w-8">{icon}</div>}
      <p className="font-semibold text-slate-700 dark:text-slate-300">{title}</p>
      {detail && <p dir="auto" className="mt-1 break-words text-xs">{detail}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/* ----------------------------------------------------------- reading pane */

export function ReadingHeader({
  subject, senderName, senderEmail, to, time, actions, onBack, badge,
}: {
  subject: string;
  senderName: string;
  senderEmail: string;
  to?: string;
  time: string;
  actions?: ReactNode;
  onBack: () => void;
  badge?: ReactNode;
}) {
  const s = useErpScreen('mailx');
  return (
    <div className="px-4 pt-3 sm:px-6 sm:pt-5">
      <div className="flex items-start gap-2">
        <button type="button" onClick={onBack} aria-label={s.tGlobal('mailx.back', 'Back to list')} title={s.tGlobal('mailx.back', 'Back to list')}
          className="mt-0.5 rounded-md p-1 text-slate-600 hover:bg-[#e8eef7] min-[1100px]:hidden dark:text-slate-300 dark:hover:bg-slate-800">
          <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
        </button>
        <h2 dir="auto" className="min-w-0 flex-1 break-words text-lg font-semibold text-slate-900 sm:text-xl dark:text-white">{subject}</h2>
      </div>
      <div className="mt-4 flex flex-wrap items-start gap-3 border-b border-[#e5e7eb] pb-4 dark:border-slate-800">
        <MailAvatar name={senderName || senderEmail} seed={senderEmail} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="break-words text-sm font-semibold text-slate-900 dark:text-white">{senderName}</span>
            {senderEmail && senderEmail !== senderName && <span dir="ltr" className="break-all text-xs text-[#6b7280]">&lt;{senderEmail}&gt;</span>}
            {badge}
          </div>
          {to && (
            <div className="text-xs text-[#6b7280]">
              {s.tGlobal('mailx.to', 'To')}: <span dir="ltr" className="break-all">{to}</span>
            </div>
          )}
          <div className="text-xs tabular-nums text-[#6b7280]">{time}</div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
      </div>
    </div>
  );
}

export function PillButton({ icon, label, onClick, disabled, testId }: { icon: ReactNode; label: string; onClick: () => void; disabled?: boolean; testId?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} data-testid={testId} title={label}
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[#d1d5db] bg-white px-2.5 py-1.5 text-sm text-slate-700 hover:bg-[#f5f8fc] disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0 rtl:[&>svg]:-scale-x-100">
      {icon}
      <span>{label}</span>
    </button>
  );
}

export function ReadingEmpty({ icon, title, detail }: { icon: ReactNode; title: string; detail?: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center p-10 text-center text-slate-400">
      <div className="mb-3 text-slate-300 [&>svg]:h-12 [&>svg]:w-12">{icon}</div>
      <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">{title}</p>
      {detail && <p className="mt-1 max-w-xs text-xs">{detail}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ compose */

/** Floating "New message" panel: bottom-end on desktop, full screen on phones. */
export function ComposePanel({ title, onClose, children, testId }: { title: string; onClose: () => void; children: ReactNode; testId?: string }) {
  const s = useErpScreen('mailx');
  return (
    <div role="dialog" aria-label={title} data-testid={testId}
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-white shadow-2xl sm:inset-auto sm:bottom-0 sm:end-4 sm:max-h-[85vh] sm:w-[min(600px,calc(100vw-2rem))] sm:rounded-t-xl sm:border sm:border-[#d1d5db] dark:bg-slate-900 dark:sm:border-slate-700">
      <div className="flex shrink-0 items-center gap-2 bg-[#0f6cbd] px-4 py-2.5 text-white">
        <span className="flex-1 text-sm font-semibold">{title}</span>
        <button type="button" onClick={onClose} aria-label={s.tGlobal('mailx.close', 'Close')} title={s.tGlobal('mailx.close', 'Close')} className="rounded p-1 hover:bg-white/15">
          <X className="h-4 w-4" />
        </button>
      </div>
      {children}
    </div>
  );
}

export function ComposeRow({ label, children, htmlFor }: { label: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-[#e5e7eb] px-4 py-1.5 dark:border-slate-800">
      <label htmlFor={htmlFor} className="w-16 shrink-0 text-sm text-[#6b7280]">{label}</label>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export const composeInputClass = 'w-full border-0 bg-transparent py-1.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-0 dark:text-white';

/* ------------------------------------------------------------- menu state */

/** Menu button: opens the folder drawer on phones, collapses the folder pane on wider screens. */
export function useOutlookMenu() {
  const [foldersOpen, setFoldersOpen] = useState(false);
  const [foldersHidden, setFoldersHidden] = useState(false);
  const toggle = () => {
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 700px)').matches) setFoldersHidden((v) => !v);
    else setFoldersOpen((v) => !v);
  };
  return { foldersOpen, foldersHidden, toggle, close: () => setFoldersOpen(false) };
}
