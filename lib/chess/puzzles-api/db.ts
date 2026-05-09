/**
 * Postgres connection for the chess puzzle API.
 *
 * Replaces the previous local-SQLite (`better-sqlite3`) implementation.
 * Reads + writes go directly through `pg` against the Supabase Postgres
 * project — same tables (`chess_lib_puzzles`, `chess_lib_themes`,
 * `chess_lib_openings`, `chess_lib_theme_counts`, `chess_lib_opening_counts`,
 * `chess_attempts`, `chess_game_puzzles`) defined by
 * `scripts/sql/chess_library_migration.sql`.
 *
 * Why `pg` instead of the Supabase JS client?
 *   The library query joins puzzles with multiple EXISTS subqueries against
 *   the themes/openings tables (multi-theme AND + opening OR), uses window
 *   functions, and a 1001-row probe count. PostgREST can't express this
 *   shape; defining a sprawling RPC function would just hide the same SQL
 *   behind another layer. A direct pg pool keeps query strings 1:1 with
 *   the original SQLite SQL — every route migrates by swapping `?` for
 *   `$N`, and `db.prepare(...)` for `pool.query(...)`.
 *
 * The pool is stored on `globalThis` so Next.js dev-mode HMR doesn't spawn
 * a fresh pool on every file change (would otherwise leak connections).
 *
 * Prefer **compact** vars for Lambdas:
 * `NEXT_PUBLIC_SUPABASE_URL` (already required) + `SUPABASE_DB_PASSWORD` +
 * `SUPABASE_POOL_REGION` — avoids storing full `postgresql://...@pooler…`
 * (~200–400 chars) inside Netlify’s **4KiB Lambda env limit**.
 *
 * Optional: single `SUPABASE_DB_URL` (pooler URI port 6543) still wins for local dev simplicity.
 */
import { Pool, type PoolClient } from "pg";

const KEY = "__ken_chess_pg_pool" as const;
type Globalish = typeof globalThis & { [KEY]?: Pool };

/** e.g. https://abcd1234.supabase.co → abcd1234 */
export function chessSupabaseProjectRefFromApiUrl(apiUrl: string): string | null {
  try {
    const u = new URL(apiUrl.replace(/\/$/, ""));
    const host = u.hostname.toLowerCase();
    const suf = ".supabase.co";
    if (!host.endsWith(suf))
      return null;
    const sub = host.slice(0, -suf.length);
    if (/^[a-z0-9]{15,}$/i.test(sub))
      return sub;
    return null;
  }
  catch {
    return null;
  }
}

/** Pooler URI (transaction mode): pg ⇄ pooled Postgres on Supabase. */
function chessPooledConnectionString(): string {
  const direct = process.env.SUPABASE_DB_URL?.trim();
  if (direct)
    return direct;

  const pwd = process.env.SUPABASE_DB_PASSWORD?.trim();
  const apiUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const region =
    process.env.SUPABASE_POOL_REGION?.trim()
    || process.env.SUPABASE_REGION?.trim();
  /** Some poolers use `aws-1-REGION`; defaults to `aws-0-REGION`. Match dashboard host. */
  const poolClusterRaw = process.env.SUPABASE_POOL_CLUSTER?.trim() || "0";
  const poolCluster = /^[0-9]{1,2}$/.test(poolClusterRaw) ? poolClusterRaw : "0";

  if (!pwd || !apiUrl || !region) {
    throw new ChessLibUnavailableError(
      "Chess Postgres: set SUPABASE_DB_URL, or compact vars " +
        "NEXT_PUBLIC_SUPABASE_URL + SUPABASE_DB_PASSWORD + SUPABASE_POOL_REGION " +
        "+ optional SUPABASE_POOL_CLUSTER (default 0; use 1 if hostname is aws-1-…). " +
        "This reduces Netlify Lambda env size under the AWS 4KiB limit.",
    );
  }
  const ref = chessSupabaseProjectRefFromApiUrl(apiUrl);
  if (!ref) {
    throw new ChessLibUnavailableError(
      "Could not derive project ref from NEXT_PUBLIC_SUPABASE_URL for chess pooler URL.",
    );
  }
  const user = encodeURIComponent(`postgres.${ref}`);
  const pass = encodeURIComponent(pwd);
  const host = `aws-${poolCluster}-${region}.pooler.supabase.com`;
  return `postgresql://${user}:${pass}@${host}:6543/postgres?sslmode=require`;
}

function buildPool(): Pool {
  let url: string;
  try {
    url = chessPooledConnectionString();
  }
  catch (e) {
    if (e instanceof ChessLibUnavailableError)
      throw e;
    throw new ChessLibUnavailableError(
      String(e instanceof Error ? e.message : e),
    );
  }
  return new Pool({
    connectionString: url,
    max: 4, // Generous for a single-user app; pgBouncer fans out below.
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 8_000,
    // statement_timeout is enforced by Supabase pooler (~8 s on free tier);
    // we don't override here. Long-running aggregates that exceed it will
    // surface as 57014 from Postgres and be visible to the route handler.
  });
}

export class ChessLibUnavailableError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "ChessLibUnavailableError";
  }
}

/** Singleton pg pool. Reuses across hot reloads. */
export function getPool(): Pool {
  const g = globalThis as Globalish;
  if (!g[KEY]) {
    g[KEY] = buildPool();
  }
  return g[KEY]!;
}

/** Run a single query and return its rows. Helper to keep call sites
 *  short — the pg client uses `$1, $2 …` parameter syntax (different from
 *  SQLite's `?`), which is reflected in every query string in this module.
 */
export async function pgRows<T extends Record<string, any>>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const res = await getPool().query<T>(sql, params);
  return res.rows;
}

/** Same but returns a single row or null — for `SELECT … WHERE id = $1`
 *  shaped queries. */
export async function pgOne<T extends Record<string, any>>(
  sql: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await pgRows<T>(sql, params);
  return rows[0] ?? null;
}

/** Borrow a client for a multi-statement transaction. Wraps BEGIN/COMMIT/
 *  ROLLBACK so callers can't forget them. */
export async function pgTx<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    try {
      const out = await fn(client);
      await client.query("COMMIT");
      return out;
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    }
  } finally {
    client.release();
  }
}
