import { describe, expect, it } from "vitest";
import { mayAddAgent, mayChangeAgent, mayDeleteAgent } from "@/lib/clearing/agent-rights";
import { CLEARING_MENU_PERMISSIONS } from "@/lib/permissions/clearing-menu";

const boss = { isSuperAdmin: true, roles: ["super_admin"] }, admin = { roles: ["country_admin"], permissions: [] }, clerk = { roles: ["city_branch_user"], permissions: ["clearing_agents:read"] }, bound = { roles: ["city_branch_admin"], permissions: [...CLEARING_MENU_PERMISSIONS], clearingAgentIds: ["a1"] };
describe("who may enter, change and delete a clearing agent", () => {
  it("admins enter and change, a clerk reads, an agent changes only himself, and only the Super Admin deletes", () => {
    expect([boss, admin, clerk, bound, null].map(mayAddAgent)).toEqual([true, true, false, false, false]);
    expect([boss, admin, clerk, bound, null].map((w) => mayChangeAgent(w, "a1"))).toEqual([true, true, false, true, false]);
    expect(mayChangeAgent(bound, "a2")).toBe(false);
    expect([boss, admin, clerk, bound].map(mayDeleteAgent)).toEqual([true, false, false, false]);
    expect(mayAddAgent({ ...clerk, permissions: ["clearing_agents:create"] })).toBe(true);
  });
});
