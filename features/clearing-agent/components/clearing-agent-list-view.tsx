"use client";

import { pl } from "@/lib/reports/print-label";
import React, { useState, useMemo } from "react";
import Link from "next/link";
import { Users, Search, Plus, Phone, Mail, MapPin, Building2, ExternalLink } from "lucide-react";
import { DemoTopBar, demoNewBtn } from "@/components/design/demo-kit";
import { JournalPrintButton } from "@/components/reports/journal-print-button";
import type { ClearingAgentRow } from "@/lib/repositories/clearing-agents-repository";
import { Th } from "@/components/ui/translated-th";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";

export function ClearingAgentListView({ initialAgents }: { initialAgents: ClearingAgentRow[] }) {
  const lang = useActiveLanguage();
  const [search, setSearch] = useState("");
  const [agents] = useState<ClearingAgentRow[]>(initialAgents);

  const filtered = useMemo(() => {
    if (!search.trim()) return agents;
    const q = search.toLowerCase();
    return agents.filter((a) =>
      (a.name || "").toLowerCase().includes(q) ||
      (a.code || "").toLowerCase().includes(q) ||
      (a.contact_person || "").toLowerCase().includes(q) ||
      (a.phone || "").toLowerCase().includes(q) ||
      (a.email || "").toLowerCase().includes(q)
    );
  }, [agents, search]);

  return (
    <div className="space-y-4">
      <DemoTopBar
        icon={<Users />}
        title={translateHeader(lang, "Clearing Agent List")}
        chips={["Directory & Roster"]}
        search={search}
        onSearch={setSearch}
        searchPlaceholder={translateHeader(lang, "Search clearing agents by name, code, contact or phone...")}
        below={
          <>
            <span className="text-[11px] font-semibold text-indigo-100">
              Registered customs brokers, clearing representatives and authorized shipping partners.
            </span>
            <span className="ms-auto whitespace-nowrap text-[11px] font-bold text-white">
              Total: {filtered.length} agent{filtered.length === 1 ? "" : "s"}
            </span>
          </>
        }
      >
        <JournalPrintButton
          title={pl("Clearing Agents")}
          columns={[
            { key: (r) => String((r as any).clearing_agent_code || (r as any).code || ""), label: pl("Agent Code"), align: "center" },
            { key: "name", label: pl("Agent Name") },
            { key: "contact_person", label: pl("Contact Person") },
            { key: "phone", label: pl("Phone"), align: "center" },
            { key: "email", label: pl("Email") },
            { key: (r) => String((r as any).status || "active"), label: pl("Status"), align: "center", format: "status" },
          ]}
          rows={filtered as unknown as Record<string, unknown>[]}
          filters={search.trim() ? [{ label: pl("Search"), value: search.trim() }] : []}
          orientation="landscape"
        />
        <Link href="/dashboard/shipping-line/agent-entry" className={demoNewBtn}>
          <Plus className="h-3.5 w-3.5" />
          {translateHeader(lang, "New Agent Entry")}
        </Link>
      </DemoTopBar>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-black uppercase text-slate-500 tracking-wider">
                <Th className="px-4 py-3">#</Th>
                <Th className="px-4 py-3">Agent Code</Th>
                <Th className="px-4 py-3">Agent Name</Th>
                <Th className="px-4 py-3">Contact Person</Th>
                <Th className="px-4 py-3">Phone & Email</Th>
                <Th className="px-4 py-3 text-center">Status</Th>
                <Th className="px-4 py-3 text-right">Actions</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
              {filtered.length > 0 ? (
                filtered.map((agent, index) => (
                  <tr key={agent.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 text-slate-400 font-mono text-[11px]">{index + 1}</td>
                    <td className="px-4 py-3 font-mono font-bold text-blue-600 dark:text-blue-400">
                      {agent.clearing_agent_code || agent.code || `AG-${index + 1}`}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="h-7 w-7 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-xs shrink-0">
                          {(agent.name || "A").slice(0, 1).toUpperCase()}
                        </span>
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">{agent.name}</p>
                          {agent.notes && <p className="text-[11px] text-slate-400 whitespace-normal break-words max-w-[200px]">{agent.notes}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      {agent.contact_person || "-"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="space-y-0.5 text-[11px]">
                        {agent.phone && (
                          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                            <Phone className="h-3 w-3 text-slate-400" />
                            <span>{agent.phone}</span>
                          </div>
                        )}
                        {agent.email && (
                          <div className="flex items-center gap-1.5 text-slate-500">
                            <Mail className="h-3 w-3 text-slate-400" />
                            <span className="whitespace-normal break-words max-w-[150px]">{agent.email}</span>
                          </div>
                        )}
                        {!agent.phone && !agent.email && <span className="text-slate-400">-</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-black uppercase tracking-wider ${
                        (agent.status || "active") === "active"
                          ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800"
                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700"
                      }`}>
                        {agent.status || "active"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/dashboard/shipping-line/agent-entry?editId=${agent.id}`}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-700 dark:text-blue-400"
                      >
                        Edit <ExternalLink className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-400 font-medium">
                    No clearing agents found matching &ldquo;{search}&rdquo;.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
