import { isClearingMenu } from "@/lib/permissions/clearing-menu";
import { Metadata } from "next";
import { requireErpSession } from "@/lib/auth/session";
import { clearingAgentsRepository } from "@/lib/repositories/clearing-agents-repository";
import { agentPlaces } from "@/lib/services/clearing-agent-list-service";
import { ClearingAgentListView } from "@/features/clearing-agent/components/clearing-agent-list-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Clearing Agent List — Shipping & Clearing",
  description: "View and manage registered clearing agents and customs representatives.",
};

export default async function ClearingAgentListPage() {
  const session = await requireErpSession();
  const res = isClearingMenu(session)
    ? { clearingAgents: (await Promise.all(session.clearingAgentIds.map((id) => clearingAgentsRepository.getById(id)))).filter((agent): agent is NonNullable<typeof agent> => Boolean(agent)) }
    : await clearingAgentsRepository.search({ limit: 100 }).catch(() => ({ clearingAgents: [] }));
  const agents = isClearingMenu(session) ? (res.clearingAgents ?? []).filter((agent) => session.clearingAgentIds.includes(agent.id)) : res.clearingAgents ?? [];

  const places = await agentPlaces(agents.map((a) => a.id));
  return <div className="p-3 sm:p-5"><ClearingAgentListView initialAgents={agents.map((a) => ({ ...a, ...places.get(a.id) }))} /></div>;
}
