import { beforeEach, describe, expect, it, vi } from "vitest";

/** A stand-in for the postgres library: every call opens a numbered client that reports its statements to `debug`. */
const opened = vi.hoisted(() => [] as Array<{ id: number; ended: boolean }>);
vi.mock("postgres", () => ({
  default: (_url: string, options: { debug?: (c: number, q: string) => void }) => {
    const client = { id: opened.length + 1, ended: false };
    opened.push(client);
    const sql = (async (parts: TemplateStringsArray) => { options.debug?.(1, parts.join("$")); return [{ client: client.id }]; }) as any;
    sql.end = async () => { client.ended = true; };
    sql.id = client.id;
    return sql;
  }
}));

const load = async () => await import("@/lib/db/local-postgres");
const idOf = (sql: any) => sql.id as number;

beforeEach(() => { opened.length = 0; vi.resetModules(); process.env.DATABASE_URL = "postgres://u:p@db.example:6543/postgres"; });

describe("withLocalPg keeps its connection warm", () => {
  it("gives the next caller the same connection, so a second opening does not connect again", async () => {
    const { withLocalPg } = await load();
    await withLocalPg(async (sql) => sql`select 1`);
    await withLocalPg(async (sql) => sql`select 2`);
    expect(opened).toEqual([{ id: 1, ended: false }]);
  });

  it("never lets two callers share one connection", async () => {
    const { withLocalPg } = await load();
    const ids = await Promise.all([1, 2, 3].map(() => withLocalPg(async (sql) => { await sql`select 1`; return idOf(sql); })));
    expect(new Set(ids).size).toBe(3);
  });

  it("closes a connection whose work failed", async () => {
    const { withLocalPg } = await load();
    await expect(withLocalPg(async () => { throw new Error("no"); })).rejects.toThrow("no");
    expect(opened[0].ended).toBe(true);
    expect(await withLocalPg(async (sql) => idOf(sql))).toBe(2);
  });

  it("closes a connection that is left inside a transaction, and keeps one that finished it", async () => {
    const { withLocalPg } = await load();
    await withLocalPg(async (sql) => { await sql`begin`; await sql`rollback to s1`; });
    expect(opened[0].ended).toBe(true);
    await withLocalPg(async (sql) => { await sql`BEGIN`; await sql`update t set a = 1`; await sql`COMMIT`; });
    expect(opened[1].ended).toBe(false);
  });

  it("closes a connection whose session was changed; transaction-local settings are fine", async () => {
    const { withLocalPg } = await load();
    await withLocalPg(async (sql) => sql`set statement_timeout = 5`);
    expect(opened[0].ended).toBe(true);
    await withLocalPg(async (sql) => sql`select pg_advisory_lock(1)`);
    expect(opened[1].ended).toBe(true);
    await withLocalPg(async (sql) => { await sql`begin`; await sql`set local role x`; await sql`select pg_advisory_xact_lock(1)`; await sql`commit`; });
    expect(opened[2].ended).toBe(false);
  });
});

describe("leasePg", () => {
  it("end() gives the connection back once", async () => {
    const { leasePg, withLocalPg } = await load();
    const sql = leasePg(process.env.DATABASE_URL!);
    await sql`select 1`;
    await sql.end({ timeout: 5 });
    await sql.end();
    const ids = await Promise.all([withLocalPg(async (s) => idOf(s)), withLocalPg(async (s) => idOf(s))]);
    expect(ids).toEqual([1, 2]);
    expect(opened[0].ended).toBe(false);
  });
});
