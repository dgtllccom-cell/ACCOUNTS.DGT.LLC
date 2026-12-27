// @vitest-environment node
/** Clearing agents, the facts beside the registers and the entry fields against a throw-away local PostgreSQL (ORDER_FLOW_TEST_DB); never a remote one. */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const URL_ = process.env.ORDER_FLOW_TEST_DB || "", local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => { throw new Error("not here"); } }));

describe.skipIf(!local)("clearing agents (local database)", () => {
  const sql = local ? postgres(URL_, { max: 1, onnotice: () => undefined }) : (null as any), user = randomUUID();
  let country: { id: string; name: string };
  beforeAll(async () => {
    process.env.DATABASE_URL = URL_;
    await sql`set session_replication_role = replica`;
    await sql`insert into profiles (id, full_name) values (${user}, 'Agent Writer')`;
    await sql`set session_replication_role = origin`;
    [country] = await sql`select id, name from countries limit 1`;
  });
  afterAll(async () => { await sql?.end(); });
  it("a new agent is listed with who entered it and its country, and a field that is emptied stays empty", async () => {
    const { clearingAgentsRepository: repo } = await import("@/lib/repositories/clearing-agents-repository"), { agentPlaces } = await import("@/lib/services/clearing-agent-list-service");
    const id = await repo.create({ name: "Test Agent", phone: "+971", email: "wrong@test", headOfficeCountryId: country.id, createdBy: user });
    expect((await agentPlaces([id])).get(id)).toEqual({ country_name: country.name, branch_name: null, created_by_name: "Agent Writer" });
    await repo.update(id, { name: "Test Agent", phone: "+971 5", email: "", headOfficeCountryId: null });
    expect(await repo.getById(id)).toMatchObject({ phone: "+971 5", email: null, head_office_country_id: null, status: "active" });
    await repo.update(id, { notes: "x" });
    expect(await repo.getById(id)).toMatchObject({ phone: "+971 5", notes: "x" });
    expect(await repo.create({ name: "Unknown writer", createdBy: randomUUID() })).toBeTruthy();
  });
});
