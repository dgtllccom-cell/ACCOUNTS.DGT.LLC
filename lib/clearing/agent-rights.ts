import { isClearingMenu } from "@/lib/permissions/clearing-menu";

type Who = { isSuperAdmin?: boolean; roles?: readonly string[] | null; permissions?: readonly string[] | null; clearingAgentIds?: readonly string[] | null } | null | undefined;
const ADMINS = ["business_super_admin", "shipping_super_admin", "country_admin", "main_branch_admin", "city_branch_admin", "shipping_line_admin"];
const has = (who: NonNullable<Who>, action: string) => ["*:*", "clearing_agents:*", `clearing_agents:${action}`].some((p) => who.permissions?.includes(p));

/** Who enters a new clearing agent: the admins, and a login that was given the right. A login bound to its own agent never does. */
export const mayAddAgent = (who: Who): boolean => Boolean(who && !isClearingMenu(who as never) && (who.isSuperAdmin || who.roles?.some((r) => ADMINS.includes(r)) || has(who, "create")));
/** Who changes an agent: the same people, and a login bound to its own agents changes only those. */
export const mayChangeAgent = (who: Who, id: string): boolean => Boolean(who && (isClearingMenu(who as never) ? who.clearingAgentIds?.includes(id) : who.isSuperAdmin || who.roles?.some((r) => ADMINS.includes(r)) || has(who, "update")));
/** Agents stand behind orders, bills and customs entries, so only the Super Admin deletes one. */
export const mayDeleteAgent = (who: Who): boolean => Boolean(who?.isSuperAdmin);
