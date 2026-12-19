'use client';

import { Download, Eye, FileText, Paperclip } from 'lucide-react';
import type { ErpScreen } from '@/lib/i18n/use-erp-screen';
import { canPreview, type MailAttachment } from '@/lib/email/mail-mime';

/** Files of the open message: preview (PDF / pictures) and download. */
export function MessageAttachments({ mailboxId, messageId, folder, files, screen: s }: {
  mailboxId: string;
  messageId: string;
  folder: string;
  files: MailAttachment[];
  screen: ErpScreen;
}) {
  if (!files.length) return null;
  const href = (part: string, inline = false) =>
    `/api/erp/email/${mailboxId}/attachments?${new URLSearchParams({ folder, messageId, part, ...(inline ? { inline: '1' } : {}) })}`;

  const save = (file: MailAttachment) => {
    const link = document.createElement('a');
    link.href = href(file.part);
    link.download = file.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div className="mb-6 pt-4 border-t border-slate-100 dark:border-slate-800" data-testid="email-attachments">
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="flex items-center gap-1.5 text-xs font-bold">
          <Paperclip className="w-3.5 h-3.5" />{s.t('attachments', 'Attachments')} ({files.length})
        </span>
        {files.length > 1 && (
          <button type="button" onClick={() => files.forEach((f, i) => setTimeout(() => save(f), i * 400))}
            className="flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700">
            <Download className="w-3.5 h-3.5" />{s.t('download_all', 'Download All')}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        {files.map((file) => (
          <div key={file.part} className="flex items-center gap-3 p-2.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 rounded-xl">
            <span className="w-9 h-9 rounded-lg bg-red-100 text-red-600 dark:bg-red-950 flex items-center justify-center shrink-0"><FileText className="w-4 h-4" /></span>
            <span className="min-w-0">
              <span className="block text-xs font-bold truncate max-w-[14rem]" dir="ltr">{file.filename}</span>
              <span className="block text-[11px] text-slate-400" dir="ltr">{(file.size / 1024).toFixed(1)} KB</span>
            </span>
            {canPreview(file.contentType) && (
              <a href={href(file.part, true)} target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-600 hover:bg-white dark:hover:bg-slate-700">
                <Eye className="w-3.5 h-3.5" />{s.t('preview', 'Preview')}
              </a>
            )}
            <button type="button" onClick={() => save(file)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-900 text-white dark:bg-white dark:text-slate-900">
              <Download className="w-3.5 h-3.5" />{s.t('download', 'Download')}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
