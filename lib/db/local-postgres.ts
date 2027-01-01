import fs from "fs";
import path from "path";
import postgres from "postgres";

/**
 * Shared direct-Postgres connection helper (DATABASE_URL). This bypasses PostgREST/RLS
 * entirely — the connection authenticates as the Postgres role embedded in DATABASE_URL,
 * not the anon/authenticated PostgREST roles that RLS policies gate. Used as the proven,
 * working root-cause bypass for reads/writes on tables where the app's "admin" Supabase
 * client (lib/supabase/admin.ts) cannot be relied on to carry a true service-role key.
 *
 * Originally duplicated ad hoc in lib/repositories/companies-repository.ts and
 * lib/i18n/localize-records.ts; centralized here so every repository can reuse the same
 * lookup logic instead of copy-pasting it (and so there's exactly one place to update if
 * the env var name / precedence ever changes).
 */
export function getDbUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const cwd = path.resolve(process.cwd());
    const roots = [cwd, path.join(cwd, "ACCOUNTS.DGT.LLC"), path.resolve(cwd, "..")];
    for (const root of roots) {
      for (const file of [".env.local", ".env"]) {
        const filePath = path.join(root, file);
        if (fs.existsSync(filePath)) {
          const content = fs.readFileSync(filePath, "utf8");
          const match = content.match(/^DATABASE_URL\s*=\s*(.+)$/m);
          if (match) return match[1].trim().replace(/^['"]|['"]$/g, "");
        }
      }
    }
  } catch {
    // ignore — falls through to "" below, callers treat that as "not configured"
  }
  return "";
}

/**
 * Process-lifetime shared direct-Postgres pool (DATABASE_URL). Unlike {@link withLocalPg},
 * this is created once and never closed, so callers pay the pooler connect cost (~2 s
 * against a remote Supabase pooler) at most once instead of on every call. Use ONLY for
 * fast read-only lookups that run many times per request (e.g. the i18n record localizer,
 * which previously opened/closed a fresh connection per field — ~12 s for a 6-field route).
 * Anything transactional or write-heavy should keep using {@link withLocalPg}.
 */
let _sharedPg: ReturnType<typeof postgres> | null = null;
export function getSharedPg(): ReturnType<typeof postgres> | null {
  const url = getDbUrl();
  if (!url) return null;
  if (_sharedPg) return _sharedPg;
  const isLocal = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/i.test(url);
  _sharedPg = postgres(url, {
    // headroom for a request that fans out several independent read lookups in
    // parallel (e.g. the customer list: own-name resolve + 4 location-name resolves).
    max: 12,
    prepare: false,
    idle_timeout: 1800,
    connect_timeout: 15,
    ssl: isLocal ? false : "require"
  });
  return _sharedPg;
}

/** "relation / function does not exist" for something that does exist: the pooled backend lost its schema path. */
export const isLostPath = (error: any): boolean => error?.code === "42P01" || error?.code === "42883";

/**
 * pg_dump (the backup before every deployment) empties `search_path` for its session. Behind the transaction pooler that session
 * lives on and is handed to the ERP, which then cannot find anything named without its schema. This puts the path of the role back on
 * the idle backends: a few short transactions at the same time, so that each takes another backend.
 */
let healing: Promise<void> | null = null;
export function healSearchPath(): Promise<void> {
  healing ??= (async () => {
    const sql = getSharedPg();
    if (!sql) return;
    await Promise.allSettled(Array.from({ length: 8 }, () => sql.begin(async (tx) => { await tx`reset search_path`; await tx`select pg_sleep(0.15)`; })));
    console.warn("[db] search_path was put back on pooled connections");
  })().catch(() => undefined).finally(() => { healing = null; });
  return healing;
}

/** Repeats work that a backend with a lost path refused. Only for work that is one statement or one transaction. */
export async function retryLostPath<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try { return await work(); } catch (error) {
      if (!isLostPath(error) || attempt >= 4) throw error;
      await healSearchPath();
    }
  }
}

/**
 * Read-only sibling of {@link withLocalPg} that borrows the process-lifetime
 * {@link getSharedPg} pool instead of opening + TLS-handshaking + closing a fresh
 * connection every call (~2–5 s against the remote Supabase pooler). Use for the
 * read path of list / detail / search endpoints — same call shape as `withLocalPg`,
 * returns null when DATABASE_URL isn't set. NEVER use for writes or transactions
 * (the pool is shared and connections are not owned by the caller).
 */
export async function withReadPg<T>(fn: (sql: ReturnType<typeof postgres>) => Promise<T>): Promise<T | null> {
  const sql = getSharedPg();
  if (!sql) return null;
  // Production showed ~30% of parallel reads failing with 42P01 "relation ... does not exist" for tables that exist:
  // some pooled backends answer with the wrong schema. The read is idempotent, so retry on another pooled connection
  // instead of surfacing a 500 (a saved booking then opened as "not found").
  const MAX_ATTEMPTS = 4;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(sql);
    } catch (error: any) {
      if (!isLostPath(error) || attempt >= MAX_ATTEMPTS) throw error;
      await healSearchPath();
      console.warn(`[withReadPg] 42P01 undefined_table, retrying (${attempt}/${MAX_ATTEMPTS - 1}): ${error?.message}`);
      await new Promise((resolve) => setTimeout(resolve, 40 * attempt));
    }
  }
}

/**
 * Single-statement reads and writes on the {@link getSharedPg} pool, for small calls that run every few seconds
 * (chat unread counts, presence, typing). Each statement commits on its own, so never use it for a transaction.
 * Returns null when DATABASE_URL isn't set.
 */
export async function withPooledPg<T>(fn: (sql: ReturnType<typeof postgres>) => Promise<T>): Promise<T | null> {
  const sql = getSharedPg();
  if (!sql) return null;
  return await fn(sql);
}

type OwnedClient = { sql: ReturnType<typeof postgres>; openTransaction: boolean; sessionState: boolean };

/** Warm connections that nobody is using. A busy one is never in here, so a caller always owns its connection alone. */
const idleClients: OwnedClient[] = [];
const MAX_IDLE_CLIENTS = 8;
let idleClientsUrl = "";

/** Statements that leave something behind on the connection; such a connection is closed instead of being used again. */
const SESSION_STATE = /^\s*(set\s+(?!local\b|constraints\b)|listen\b|create\s+temp|declare\b|prepare\b)|\bpg_(try_)?advisory_lock(_shared)?\s*\(/i;

function openClient(url: string): OwnedClient {
  const isLocal = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/i.test(url);
  const client = { openTransaction: false, sessionState: false } as OwnedClient;
  client.sql = postgres(url, {
    max: 1,
    prepare: false,
    idle_timeout: 1800,
    connect_timeout: 15,
    ssl: isLocal ? false : "require",
    debug: (_connection, query) => {
      if (/^\s*(begin|start\s+transaction)\b/i.test(query)) client.openTransaction = true;
      else if (/^\s*(commit|end|rollback|abort)\s*;?\s*$/i.test(query)) client.openTransaction = false;
      else if (SESSION_STATE.test(query)) client.sessionState = true;
    }
  });
  return client;
}

function takeClient(url: string): OwnedClient {
  if (idleClientsUrl !== url) {
    for (const old of idleClients.splice(0)) void old.sql.end({ timeout: 5 }).catch(() => undefined);
    idleClientsUrl = url;
  }
  return idleClients.pop() ?? openClient(url);
}

async function giveBack(client: OwnedClient, url: string, worked: boolean): Promise<void> {
  const clean = worked && !client.openTransaction && !client.sessionState;
  if (clean && idleClientsUrl === url && idleClients.length < MAX_IDLE_CLIENTS) idleClients.push(client);
  else await client.sql.end({ timeout: 5 });
}

/**
 * Runs `fn` with a direct-Postgres connection that it owns alone until it finishes, when DATABASE_URL is configured.
 * Returns null if DATABASE_URL isn't set, so callers can fall back to the Supabase client path.
 *
 * Opening a connection to the remote pooler costs 2-5 s, and it used to be paid on every call, so every list waited for it
 * (owner, 2-Jan-2027: tables open slowly). The connection is now kept warm afterwards and given to the next caller. It is
 * closed instead when the work failed, left a transaction open or changed the session, so nothing carries over.
 */
export async function withLocalPg<T>(fn: (sql: ReturnType<typeof postgres>) => Promise<T>): Promise<T | null> {
  const url = getDbUrl();
  if (!url) return null;
  const client = takeClient(url);
  let worked = false;
  try {
    const result = await fn(client.sql);
    worked = true;
    return result;
  } finally {
    await giveBack(client, url, worked);
  }
}

/**
 * The same warm connections for code written as `const sql = postgres(url, …)` … `await sql.end()`: `end()` gives the connection
 * back. Every caller must call `end()` exactly as before; a second `end()` does nothing.
 */
export function leasePg(url: string): ReturnType<typeof postgres> {
  const client = takeClient(url);
  let given = false;
  return new Proxy(client.sql, {
    get(target, key, receiver) {
      if (key !== "end") return Reflect.get(target, key, receiver);
      return async () => {
        if (given) return;
        given = true;
        await giveBack(client, url, true);
      };
    }
  });
}
