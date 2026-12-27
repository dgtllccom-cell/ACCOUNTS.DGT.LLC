import type { ErpSession } from "@/lib/auth/session";
import { isClearingMenu } from "@/lib/permissions/clearing-menu";
import { ErpPermissionError, isGlobalSession } from "@/lib/permissions/middleware";

type Rec = Record<string, any>;
const agentBound = (s: ErpSession) => Boolean(s.isShippingScoped) || isClearingMenu(s);
const lineBound = (s: ErpSession) => !isGlobalSession(s) && Boolean(s.shippingLineIds?.length);

/** The register's own rule for one record: a login bound to a clearing agent or a shipping line may only change what it can see there. */
export function canTouchEntry(session: ErpSession, row: Rec): boolean {
  if (agentBound(session) && !session.clearingAgentIds.includes(row.clearing_agent_id)) return false;
  if (lineBound(session) && !session.shippingLineIds!.includes(row.shipping_line_id)) return false;
  return true;
}

/**
 * Agent and shipping line of an entry that is saved. A bound login's register lists only its own agent / line, so an entry saved without
 * one would disappear for the user who wrote it: its first own agent / line is filled in. One of somebody else is refused.
 */
export function ownersForWrite(session: ErpSession, want: { clearingAgentId?: string | null; shippingLineId?: string | null }) {
  const own = (bound: boolean, ids: readonly string[] | undefined, value: string | null | undefined, what: string) => {
    if (!bound) return value ?? null;
    if (value && !ids?.includes(value)) throw new ErpPermissionError(`${what} is outside your access.`);
    return value || ids?.[0] || null;
  };
  return {
    clearingAgentId: own(agentBound(session), session.clearingAgentIds, want.clearingAgentId, "Clearing Agent"),
    shippingLineId: own(lineBound(session), session.shippingLineIds, want.shippingLineId, "Shipping Line"),
  };
}
