// @vitest-environment node
/** Live chat and the lock on WhatsApp numbers / mailboxes, against a real (throw-away, local) PostgreSQL. Runs only with ORDER_FLOW_TEST_DB. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";

const URL_ = process.env.ORDER_FLOW_TEST_DB || "";
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ANA, BEN, CAT] = [id(701), id(702), id(703)];
const as = (userId: string) => ({ userId, fullName: "T", isSuperAdmin: true, roles: ["super_admin"], countryIds: [], countryBranchIds: [], cityBranchIds: [], preferredLanguage: "en" }) as any;
const holder = vi.hoisted(() => ({ session: null as any }));
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
vi.mock("@/lib/auth/session", async (real) => ({ ...(await real<any>()), getCurrentErpSession: async () => holder.session }));

describe.skipIf(!local)("live chat", () => {
  let sql: any, service: typeof import("@/lib/dgt-connect/service"), chat = "";
  const clean = async () => { await sql`delete from dgt_conversations where created_by = any(${[ANA, BEN, CAT]}::uuid[])`; await sql`delete from user_role_assignments where user_id = any(${[ANA, BEN, CAT]}::uuid[])`; };
  beforeAll(async () => {
    process.env.DATABASE_URL = URL_; sql = postgres(URL_, { max: 1 });
    await clean();
    await sql`set session_replication_role = replica`;
    for (const [u, name] of [[ANA, "Ana"], [BEN, "Ben"], [CAT, "Cat"]]) await sql`insert into profiles ${sql({ id: u, full_name: name })} on conflict do nothing`;
    for (const u of [ANA, BEN, CAT]) await sql`insert into user_role_assignments ${sql({ user_id: u, role: "super_admin", is_active: true })}`;
    await sql`set session_replication_role = origin`;
    await sql`create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$`;
    await sql`grant usage on schema public, auth to authenticated`; await sql`grant select on dgt_messages, dgt_message_receipts to authenticated`;
    service = await import("@/lib/dgt-connect/service");
    chat = await service.openDirectConversation(as(ANA), BEN);
  });
  afterAll(async () => { if (sql) { await clean(); await sql.end(); } });

  it("sends, counts unread, and shows read ticks", async () => {
    const sent = await service.sendMessage(as(ANA), chat, { body: "salaam", bodyLang: "en" });
    expect(sent.body).toBe("salaam");
    expect((await service.unreadSummary(as(BEN))).byConversation[chat]).toBe(1);
    await service.markRead(as(BEN), chat);
    expect((await service.unreadSummary(as(BEN))).total).toBe(0);
    expect((await service.listMessages(as(ANA), chat))[0].readCount).toBe(1);
    expect((await service.listConversations(as(ANA)))[0].displayName).toBe("Ben");
  });

  it("gives the file on its own and only to the people of the chat", async () => {
    const sent = await service.sendMessage(as(ANA), chat, { body: "", attachment: { name: "a.txt", mime: "text/html", size: 2, dataUrl: "data:text/html;base64,aGk=" } });
    expect(sent.attachment).toEqual({ name: "a.txt", mime: "text/html", size: 2, url: `/api/erp/dgt-connect/messages/${sent.id}/attachment` });
    const { GET } = await import("@/app/api/erp/dgt-connect/messages/[id]/attachment/route");
    const get = (u: string) => { holder.session = as(u); return GET(new Request("http://localhost"), { params: Promise.resolve({ id: sent.id }) }); };
    const file = await get(BEN);
    expect([file.status, file.headers.get("content-type"), await file.text()]).toEqual([200, "application/octet-stream", "hi"]);
    expect((await get(CAT)).status).toBe(404);
  });

  it("live events reach the people of the chat and nobody else", async () => {
    const seen = (u: string) => sql.begin(async (t: any) => {
      await t`select set_config('test.uid', ${u}, true)`; await t`set local role authenticated`;
      return [(await t`select count(*)::int n from dgt_messages where conversation_id = ${chat}`)[0].n, (await t`select count(*)::int n from dgt_message_receipts r where user_id = ${BEN}`)[0].n];
    });
    expect(await seen(BEN)).toEqual([2, 2]);
    expect(await seen(ANA)).toEqual([2, 2]);
    expect(await seen(CAT)).toEqual([0, 0]);
  });
});

describe.skipIf(!local)("WhatsApp numbers and mailboxes are not erased", () => {
  let sql: any;
  const W = id(711), M = id(712), ERASE = "I have a backup";
  const erase = () => sql.begin(async (t: any) => { await t`select set_config('erp.erase_channel_accounts', ${ERASE}, true)`; await t`delete from whatsapp_accounts where id = ${W}`; await t`delete from erp_email_accounts where id = ${M}`; });
  beforeAll(async () => {
    sql = postgres(URL_, { max: 1, onnotice: () => undefined }); await erase();
    await sql`delete from erp_channel_account_log where account_id = any(${[W, M]}::uuid[])`;
    await sql`insert into whatsapp_accounts ${sql({ id: W, scope: "super_admin", display_name: "T", phone_number: "+15550001111", phone_number_id: "999001", waba_id: "1", access_token: "not-a-token" })}`;
    await sql`insert into erp_email_accounts ${sql({ id: M, scope: "super_admin", display_name: "T", email_address: "chat-test@example.com" })}`;
  });
  afterAll(async () => { if (sql) { await erase(); await sql.end(); } });

  it("refuses delete, truncate, truncate through another table, and the clean-up scripts' replica mode", async () => {
    await expect(sql`delete from whatsapp_accounts where id = ${W}`).rejects.toThrow(/PROTECTED/);
    await expect(sql`delete from erp_email_accounts where id = ${M}`).rejects.toThrow(/PROTECTED/);
    await expect(sql`truncate whatsapp_accounts cascade`).rejects.toThrow(/PROTECTED/);
    // through another table: on two tables of its own, because locking a shared one collides with the tests running beside this one
    await sql`drop table if exists lock_test_child, lock_test_parent`;
    await sql`create table lock_test_parent (id int primary key)`;
    await sql`create table lock_test_child (id int references lock_test_parent)`;
    await sql`create trigger t before truncate on lock_test_child for each statement execute function erp_refuse_channel_erase()`;
    await expect(sql`truncate lock_test_parent cascade`).rejects.toThrow(/PROTECTED/);
    await sql`drop table lock_test_child, lock_test_parent`;
    await expect(sql.begin(async (t: any) => { await t`set local session_replication_role = replica`; await t`delete from whatsapp_accounts`; })).rejects.toThrow(/PROTECTED/);
    expect((await sql`select count(*)::int n from whatsapp_accounts where id = ${W}`)[0].n).toBe(1);
  });

  it("removing hides it with its access, bringing back works, and both are logged", async () => {
    await sql`update whatsapp_accounts set deleted_at = now(), is_active = false where id = ${W}`;
    await sql`update whatsapp_accounts set deleted_at = null, is_active = true where id = ${W}`;
    const [row] = await sql`select access_token, is_active from whatsapp_accounts where id = ${W}`;
    expect(row).toEqual({ access_token: "not-a-token", is_active: true });
    const log = await sql`select action, label from erp_channel_account_log where account_id = ${W} order by id`;
    expect(log.map((l: any) => `${l.label} ${l.action}`)).toEqual(["+15550001111 connected", "+15550001111 removed", "+15550001111 brought back"]);
  });
});
