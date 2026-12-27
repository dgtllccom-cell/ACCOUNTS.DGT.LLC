"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Database,
  FileText,
  Flag,
  Forward,
  HardDrive,
  Inbox,
  KeyRound,
  LogOut,
  MailCheck,
  MailOpen,
  RefreshCw,
  Reply,
  ReplyAll,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  SquarePen,
  Star,
  Trash2,
  Undo2,
} from "lucide-react";
import { MailView } from "./mail-view";
import { ComposeModal, type ComposeInitialData } from "./compose-modal";
import { StorageUpgradeModal } from "./storage-upgrade-modal";
import { MailLanguageSwitcher } from "./mail-language-switcher";
import type { PublicMailUser, MailMessage } from "@/lib/public-mail/webmail-service";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { rtlLanguages } from "@/lib/i18n/languages";
import { t } from "@/lib/i18n/ui";
import {
  FolderGroup,
  FolderItem,
  ListState,
  ListTabs,
  MailboxNode,
  menuItemClass,
  OutlookFrame,
  OutlookMessageList,
  OutlookPanes,
  OutlookRibbon,
  OutlookTopBar,
  ReadingEmpty,
  RibbonButton,
  RibbonDivider,
  TopBarMenu,
  useOutlookMenu,
  type OutlookListItem,
} from "@/features/email/components/outlook/outlook-ui";

interface ExtendedUser extends PublicMailUser {
  usage_percent: number;
}

export function MailClient({ initialUser }: { initialUser: ExtendedUser }) {
  const router = useRouter();
  const lang = useActiveLanguage();
  const isRtl = rtlLanguages.includes(lang);
  const tt = (key: Parameters<typeof t>[1], fallback: string) => t(lang, key, fallback);

  const [user, setUser] = useState<ExtendedUser>(initialUser);
  const [folder, setFolder] = useState<string>("inbox");
  const [messages, setMessages] = useState<MailMessage[]>([]);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [prefilledData, setPrefilledData] = useState<ComposeInitialData | null>(null);
  const [readingOpen, setReadingOpen] = useState(false);
  const [accountCollapsed, setAccountCollapsed] = useState(false);
  const menu = useOutlookMenu();

  // Fetch messages
  const loadMessages = useCallback(async () => {
    setLoading(true);
    try {
      const q = searchQuery ? `&q=${encodeURIComponent(searchQuery)}` : "";
      const res = await fetch(`/api/mail/messages?folder=${folder}${q}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setMessages(data.messages || []);
        // Auto-select first message on desktop if none selected
        if (data.messages && data.messages.length > 0 && !selectedMessageId) {
          setSelectedMessageId(data.messages[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [folder, searchQuery, selectedMessageId]);

  // Refresh user info / storage usage
  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/mail/me", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.authenticated && data.user) {
          setUser(data.user);
        }
      }
    } catch {
      // Ignored
    }
  }, []);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  // Auto-refresh periodically (every 12 seconds) to immediately catch incoming OTP codes
  useEffect(() => {
    const interval = setInterval(() => {
      loadMessages();
      refreshUser();
    }, 12000);
    return () => clearInterval(interval);
  }, [loadMessages, refreshUser]);

  const handleSelectMessage = (id: string) => {
    setSelectedMessageId(id);
    const msg = messages.find((m) => m.id === id);
    if (msg && folder === "drafts") {
      // If clicking a draft, open directly in ComposeModal to continue editing
      setPrefilledData({
        to: msg.recipient_email || "",
        subject: msg.subject || "",
        body: msg.body_text || "",
        attachments: msg.attachments_json || [],
        draftId: msg.id,
        mode: "new",
      });
      setComposeOpen(true);
      return;
    }

    // Mark as read in local state
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, is_read: true } : m))
    );
    // Trigger read update
    fetch(`/api/mail/messages/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_read: true }),
    });
  };

  const handleToggleRead = async (id: string, isRead: boolean) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, is_read: isRead } : m))
    );
    await fetch(`/api/mail/messages/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_read: isRead }),
    });
  };

  const handleToggleStar = async (id: string, isStarred: boolean) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, is_starred: isStarred } : m))
    );
    await fetch(`/api/mail/messages/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_starred: isStarred }),
    });
  };

  const handleDeleteMessage = async (id: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== id));
    if (selectedMessageId === id) {
      const remaining = messages.filter((m) => m.id !== id);
      setSelectedMessageId(remaining.length > 0 ? remaining[0].id : null);
    }
    await fetch(`/api/mail/messages/${id}`, { method: "DELETE" });
    refreshUser();
  };

  const handleRestore = async (id: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== id));
    if (selectedMessageId === id) {
      const remaining = messages.filter((m) => m.id !== id);
      setSelectedMessageId(remaining.length > 0 ? remaining[0].id : null);
    }
    await fetch(`/api/mail/messages/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder: "inbox" }),
    });
    refreshUser();
  };

  const handlePermanentDelete = async (id: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== id));
    if (selectedMessageId === id) {
      const remaining = messages.filter((m) => m.id !== id);
      setSelectedMessageId(remaining.length > 0 ? remaining[0].id : null);
    }
    await fetch(`/api/mail/messages/${id}`, { method: "DELETE" });
    refreshUser();
  };

  const handleReply = (message: MailMessage) => {
    const cleanSubj = (message.subject || "").replace(/^Re:\s*/i, "");
    setPrefilledData({
      to: message.sender_email,
      subject: `Re: ${cleanSubj}`,
      body: `\n\n--- On ${new Date(message.created_at).toLocaleString()}, ${message.sender_name || message.sender_email} wrote: ---\n${message.body_text || ""}`,
      mode: "reply",
    });
    setComposeOpen(true);
  };

  const handleReplyAll = (message: MailMessage) => {
    const recipients = new Set<string>();
    if (message.sender_email && message.sender_email !== user.email_address) {
      recipients.add(message.sender_email.trim());
    }
    if (message.recipient_email) {
      message.recipient_email.split(",").forEach((addr: string) => {
        const trimmed = addr.trim();
        if (trimmed && trimmed.toLowerCase() !== user.email_address.toLowerCase()) {
          recipients.add(trimmed);
        }
      });
    }

    const cleanSubj = (message.subject || "").replace(/^Re:\s*/i, "");
    setPrefilledData({
      to: Array.from(recipients).join(", "),
      subject: `Re: ${cleanSubj}`,
      body: `\n\n--- On ${new Date(message.created_at).toLocaleString()}, ${message.sender_name || message.sender_email} wrote: ---\n${message.body_text || ""}`,
      mode: "replyAll",
    });
    setComposeOpen(true);
  };

  const handleForward = (message: MailMessage) => {
    const cleanSubj = (message.subject || "").replace(/^Fwd:\s*/i, "");
    setPrefilledData({
      to: "",
      subject: `Fwd: ${cleanSubj}`,
      body: `\n\n---------- Forwarded message ---------\nFrom: ${message.sender_name ? `${message.sender_name} <${message.sender_email}>` : message.sender_email}\nDate: ${new Date(message.created_at).toLocaleString()}\nSubject: ${message.subject}\nTo: ${message.recipient_email}\n\n${message.body_text || ""}`,
      attachments: message.attachments_json || [],
      mode: "forward",
    });
    setComposeOpen(true);
  };

  const handleLogout = async () => {
    await fetch("/api/mail/login", { method: "DELETE" });
    router.push("/mail/login");
    router.refresh();
  };

  const selectedMessage = messages.find((m) => m.id === selectedMessageId) || null;
  const unreadCount = messages.filter((m) => !m.is_read).length;
  const availableBytes = Math.max(0, user.quota_bytes - user.used_bytes);
  const isTrash = folder === "trash";
  const hasMail = !!selectedMessage;

  const usedMB = (user.used_bytes / (1024 * 1024)).toFixed(1);
  const quotaGB = (user.quota_bytes / (1024 * 1024 * 1024)).toFixed(1);
  const percentUsed = Math.min(100, Math.round((user.used_bytes / (user.quota_bytes || 1)) * 100));
  const storageWarning = percentUsed >= 80 || user.storage_warning_level >= 1;
  const storageCritical = percentUsed >= 95 || user.storage_warning_level >= 3;

  const folders: Array<{ id: string; label: string; icon: React.ReactNode }> = [
    { id: "inbox", label: tt("mail.inbox", "Inbox"), icon: <Inbox /> },
    { id: "starred", label: tt("mailx.favourites", "Favourites"), icon: <Star /> },
    { id: "drafts", label: tt("mail.drafts", "Drafts"), icon: <FileText /> },
    { id: "sent", label: tt("mailx.sent_items", "Sent items"), icon: <Send /> },
    { id: "spam", label: tt("mailx.junk", "Junk email"), icon: <ShieldAlert /> },
    { id: "trash", label: tt("mailx.deleted_items", "Deleted items"), icon: <Trash2 /> },
  ];

  const openNewMail = () => {
    setPrefilledData(null);
    setComposeOpen(true);
  };

  const listItems: OutlookListItem[] = messages.map((msg) => {
    const outgoing = msg.folder === "sent" || msg.folder === "drafts";
    const created = new Date(msg.created_at);
    const timestamp = Number.isFinite(created.getTime()) ? created.getTime() : 0;
    const today = timestamp && new Date().toDateString() === created.toDateString();
    return {
      id: msg.id,
      name: outgoing ? msg.recipient_email : msg.sender_name || msg.sender_email,
      avatarSeed: outgoing ? msg.recipient_email : msg.sender_email,
      subject: msg.subject || tt("mail.no_subject", "(No Subject)"),
      preview: msg.snippet || msg.body_text?.slice(0, 160) || tt("mail.no_preview", "No preview"),
      time: timestamp
        ? today
          ? created.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
          : created.toLocaleDateString([], { month: "short", day: "numeric" })
        : "—",
      timeTitle: timestamp ? created.toLocaleString() : undefined,
      timestamp,
      unread: !msg.is_read,
      starred: msg.is_starred,
      hasAttachment: msg.has_attachments,
      badge: msg.is_verification_code && msg.extracted_code ? (
        <span className="me-1.5 inline-flex items-center gap-1 rounded bg-[#dbeafe] px-1.5 py-0.5 align-middle text-[11px] font-semibold text-[#0f6cbd]">
          <KeyRound className="h-3 w-3" />
          {tt("mail.code_label", "Code")}: <span dir="ltr">{msg.extracted_code}</span>
        </span>
      ) : undefined,
    };
  });

  return (
    <OutlookFrame dir={isRtl ? "rtl" : "ltr"} fullScreen testId="public-dgt-mail">
      <OutlookTopBar
        title={tt("mailx.public_title", "Public DGT Mail")}
        onMenu={menu.toggle}
        search={searchQuery}
        onSearch={setSearchQuery}
        searchPlaceholder={tt("mail.search_placeholder", "Search mail, senders, subjects, or verification codes...")}
        address={user.email_address}
        avatarName={user.display_name || user.username}
        actions={(
          <>
            <MailLanguageSwitcher language={lang} onDark />
            <TopBarMenu icon={<Settings />} label={tt("mailx.settings", "Settings")}>
              <div className="border-b border-[#e5e7eb] px-3 py-2 dark:border-slate-800">
                <div className="break-words text-sm font-semibold">{user.display_name}</div>
                <div dir="ltr" className="break-all text-xs text-[#6b7280]">{user.email_address}</div>
              </div>
              <Link href="/dashboard" role="menuitem" className={menuItemClass}>
                <Shield />
                <span>{tt("mail.erp_control_hub", "DGT ERP Control Hub")}</span>
              </Link>
              <button type="button" role="menuitem" onClick={() => setUpgradeOpen(true)} className={menuItemClass}>
                <Database />
                <span>{tt("mail.storage_plans", "Storage & Plans")}</span>
              </button>
              <button type="button" role="menuitem" onClick={handleLogout} className={`${menuItemClass} text-[#b91c1c]`}>
                <LogOut />
                <span>{tt("mail.sign_out", "Sign Out")}</span>
              </button>
            </TopBarMenu>
          </>
        )}
      />

      {/* Warning Banner if quota is high */}
      {user.usage_percent >= 80 && (
        <div
          className={`px-3 sm:px-6 py-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs font-medium ${
            user.usage_percent >= 95
              ? "bg-rose-600 text-white"
              : "bg-amber-500 text-slate-950"
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              {user.usage_percent >= 95
                ? tt("mail.critical_quota_msg", `Critical: Your mailbox is ${user.usage_percent}% full. Incoming emails may bounce.`).replace("{percent}", String(user.usage_percent))
                : tt("mail.warning_quota_msg", `Notice: You have used ${user.usage_percent}% of your storage quota.`).replace("{percent}", String(user.usage_percent))}
            </span>
          </div>
          <button
            onClick={() => setUpgradeOpen(true)}
            className="px-3 py-1 rounded bg-white text-slate-900 font-bold hover:bg-slate-100 transition-colors shadow-sm shrink-0"
          >
            {tt("mail.upgrade_storage_plan", "Upgrade Storage Plan")}
          </button>
        </div>
      )}

      <OutlookRibbon>
        <RibbonButton primary icon={<SquarePen />} label={tt("mailx.new_mail", "New mail")} onClick={openNewMail} testId="public-mail-new" />
        {isTrash ? (
          <>
            <RibbonButton icon={<Undo2 />} label={tt("mail.restore_to_inbox", "Restore to Inbox")} disabled={!hasMail}
              onClick={() => selectedMessage && void handleRestore(selectedMessage.id)} hideLabelOnMobile />
            <RibbonButton icon={<Trash2 />} danger label={tt("mail.delete_forever", "Delete Forever")} disabled={!hasMail}
              onClick={() => selectedMessage && void handlePermanentDelete(selectedMessage.id)} hideLabelOnMobile />
          </>
        ) : (
          <RibbonButton icon={<Trash2 />} label={tt("mailx.delete", "Delete")} disabled={!hasMail}
            onClick={() => selectedMessage && void handleDeleteMessage(selectedMessage.id)} hideLabelOnMobile />
        )}
        <RibbonDivider />
        <RibbonButton icon={<Reply className="rtl:-scale-x-100" />} label={tt("mail.reply", "Reply")} disabled={!hasMail}
          onClick={() => selectedMessage && handleReply(selectedMessage)} hideLabelOnMobile />
        <RibbonButton icon={<ReplyAll className="rtl:-scale-x-100" />} label={tt("mailx.reply_all", "Reply all")} disabled={!hasMail}
          onClick={() => selectedMessage && handleReplyAll(selectedMessage)} hideLabelOnMobile />
        <RibbonButton icon={<Forward className="rtl:-scale-x-100" />} label={tt("mail.forward", "Forward")} disabled={!hasMail}
          onClick={() => selectedMessage && handleForward(selectedMessage)} hideLabelOnMobile />
        <RibbonDivider />
        <RibbonButton icon={<Flag />} label={selectedMessage?.is_starred ? tt("mailx.unflag", "Unflag") : tt("mailx.flag", "Flag")}
          active={selectedMessage?.is_starred} disabled={!hasMail}
          onClick={() => selectedMessage && void handleToggleStar(selectedMessage.id, !selectedMessage.is_starred)} hideLabelOnMobile />
        <RibbonButton icon={selectedMessage && !selectedMessage.is_read ? <MailOpen /> : <MailCheck />}
          label={selectedMessage && !selectedMessage.is_read ? tt("mail.mark_read", "Mark as read") : tt("mail.mark_unread", "Mark as unread")}
          disabled={!hasMail} onClick={() => selectedMessage && void handleToggleRead(selectedMessage.id, !selectedMessage.is_read)} hideLabelOnMobile />
        <RibbonDivider />
        <RibbonButton icon={<RefreshCw className={loading ? "animate-spin" : ""} />} label={tt("mail.refresh_messages", "Refresh messages")}
          onClick={() => { void loadMessages(); void refreshUser(); }} hideLabelOnMobile />
      </OutlookRibbon>

      <OutlookPanes
        foldersOpen={menu.foldersOpen}
        foldersHidden={menu.foldersHidden}
        onCloseFolders={menu.close}
        readingOpen={readingOpen && !!selectedMessage}
        folders={(
          <div className="flex min-h-full flex-col">
            <FolderGroup label={tt("mailx.public_accounts", "Public accounts")}>
              <MailboxNode address={user.email_address} unread={unreadCount} expanded={!accountCollapsed} onToggle={() => setAccountCollapsed((v) => !v)}>
                {folders.map((f) => (
                  <FolderItem key={f.id} icon={f.icon} label={f.label} active={folder === f.id}
                    count={f.id === "inbox" ? unreadCount : undefined}
                    onClick={() => { setFolder(f.id); setSelectedMessageId(null); setReadingOpen(false); menu.close(); }} />
                ))}
              </MailboxNode>
            </FolderGroup>

            {/* Storage quota */}
            <div className="mx-3 mb-3 mt-auto space-y-2 rounded-lg border border-[#e5e7eb] bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-1.5"><HardDrive className="h-4 w-4 text-[#0f6cbd]" />{tt("mail.storage", "Storage")}</span>
                <span className={storageCritical ? "text-rose-600" : storageWarning ? "text-amber-600" : "text-[#6b7280]"}>{percentUsed}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                <div className={`h-full rounded-full ${storageCritical ? "bg-rose-500" : storageWarning ? "bg-amber-500" : "bg-[#0f6cbd]"}`} style={{ width: `${percentUsed}%` }} />
              </div>
              <div className="flex items-center justify-between text-[11px] tabular-nums text-[#6b7280]">
                <span>{usedMB} MB {tt("mail.used_of_plan", "used")}</span>
                <span>{quotaGB} GB {tt("mail.plan_suffix", "plan")}</span>
              </div>
              <button type="button" onClick={() => setUpgradeOpen(true)}
                className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#f0f9ff] px-3 py-1.5 text-xs font-semibold text-[#0f6cbd] hover:bg-[#dbeafe]">
                <Database className="h-3 w-3" />{tt("mail.get_more_storage", "Get More Storage")}
              </button>
            </div>
          </div>
        )}
        list={(
          <OutlookMessageList
            items={listItems}
            selectedId={selectedMessageId}
            onOpen={(id) => { handleSelectMessage(id); if (folder !== "drafts") setReadingOpen(true); }}
            onToggleStar={(id) => { const m = messages.find((x) => x.id === id); if (m) void handleToggleStar(id, !m.is_starred); }}
            starLabel={tt("mail.star_message", "Star message")}
            header={<ListTabs count={messages.length} />}
            empty={loading ? (
              <ListState icon={<RefreshCw className="animate-spin text-[#0f6cbd]" />} title={tt("mail.refresh_messages", "Refresh messages")} />
            ) : (
              <ListState icon={<Inbox />} title={`${tt("mail.no_emails_in", "No emails in")} ${folders.find((f) => f.id === folder)?.label ?? ""}`}
                detail={tt("mail.no_emails_hint", "When external senders, social platforms, or services send you emails, they will appear right here.")} />
            )}
          />
        )}
        reading={selectedMessage ? (
          <MailView
            message={selectedMessage}
            onBack={() => setReadingOpen(false)}
            onReply={handleReply}
            onReplyAll={handleReplyAll}
            onForward={handleForward}
          />
        ) : (
          <ReadingEmpty icon={<HardDrive />} title={tt("mail.select_email_to_view", "Select an email to view")}
            detail={tt("mail.select_email_hint", "Choose an email from the list on the left to read its contents or copy verification codes.")} />
        )}
      />

      {/* Compose panel */}
      <ComposeModal
        isOpen={composeOpen}
        onClose={() => {
          setComposeOpen(false);
          setPrefilledData(null);
        }}
        onSent={() => {
          loadMessages();
          refreshUser();
          setPrefilledData(null);
        }}
        senderEmail={user.email_address}
        availableStorageBytes={availableBytes}
        initialData={prefilledData}
      />

      {/* Storage Upgrade Dialog */}
      <StorageUpgradeModal
        isOpen={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        currentPlanId={user.plan_id}
        onUpgradeSuccess={(newPlan, newQuota) => {
          setUser((prev) => ({
            ...prev,
            plan_id: newPlan,
            quota_bytes: newQuota,
            usage_percent: Math.min(100, Math.round((prev.used_bytes / newQuota) * 100)),
          }));
        }}
      />
    </OutlookFrame>
  );
}
