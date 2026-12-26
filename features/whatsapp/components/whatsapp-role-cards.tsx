"use client";

import React from "react";
import { MessageSquare } from "lucide-react";
import type { RoleWhatsAppGroup, WhatsAppRole } from "@/lib/whatsapp/account-directory";

type Props = {
  groups: RoleWhatsAppGroup[];
  groupTitle: (role: WhatsAppRole) => string;
  chatLabel: string;
  emptyLabel: string;
  groupNames?: Partial<Record<WhatsAppRole, string>>;
  hrefFor?: (phone: string) => string | null;
  onChat?: (phone: string) => void;
};

/** Shared contact layout for directory, account details and contract details. */
export function WhatsAppRoleCards({ groups, groupTitle, chatLabel, emptyLabel, groupNames, hrefFor, onChat }: Props) {
  const ordered: RoleWhatsAppGroup[] = (["E", "O", "C"] as const).map(role => ({ role, numbers: groups.find(g => g.role === role)?.numbers ?? [] }));
  return (
    <div data-testid="wa-role-cards" className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {ordered.map(g => (
        <section key={g.role} data-testid={`wa-role-${g.role}`} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex min-h-12 items-center gap-2 border-b border-border bg-muted/30 px-3 py-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600/10 text-xs font-bold text-emerald-700 dark:text-emerald-300" dir="ltr">{g.role}</span>
            <div className="min-w-0 flex-1">
              <h3 className="break-words text-sm font-semibold">{groupTitle(g.role)}</h3>
              {groupNames?.[g.role] && <p className="mt-0.5 break-words text-xs text-muted-foreground" dir="auto">{groupNames[g.role]}</p>}
            </div>
            <span className="shrink-0 rounded-md bg-background px-2 py-1 text-xs font-medium tabular-nums" dir="ltr">{g.numbers.length}</span>
          </div>
          <div className="flex min-h-20 flex-1 flex-col gap-2 p-2">
            {!g.numbers.length && <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">{emptyLabel}</p>}
            {g.numbers.map((phone, index) => {
              const code = `${g.role}${index + 1}`;
              const primary = g.role === "E" && index === 0;
              const href = hrefFor?.(phone);
              const label = `${chatLabel} · ${code} · ${phone}`;
              const className = `flex min-h-16 w-full min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${primary ? "border-emerald-500 bg-emerald-500/10 hover:bg-emerald-500/15" : "border-border bg-background hover:bg-muted/50"}`;
              const contents = (
                <>
                  <div className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-muted-foreground" dir="ltr">{code}</span>
                    <span className="block break-all text-sm font-medium tabular-nums" dir="ltr">{phone}</span>
                  </div>
                  <MessageSquare aria-hidden="true" className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                </>
              );
              return href ? (
                <a key={phone} href={href} onClick={e => e.stopPropagation()} aria-label={label} className={className}>{contents}</a>
              ) : onChat ? (
                <button key={phone} type="button" onClick={e => { e.stopPropagation(); onChat(phone); }} aria-label={label} className={className}>{contents}</button>
              ) : (
                <div key={phone} className={className}>{contents}</div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
