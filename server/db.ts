import pg from 'pg';
import { env } from './env.js';
import { SCHEMA_SQL, SCHEMA_VERSION } from './schema.js';

// bigint (Telegram ID) va numeric qiymatlarni JS sonlarga aylantiramiz
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));

let pool: pg.Pool | null = null;

export function getPool(): pg.Pool {
  if (!pool) {
    const url = env.databaseUrl;
    const local = /localhost|127\.0\.0\.1/.test(url);
    pool = new pg.Pool({
      connectionString: url,
      ssl: local ? undefined : { rejectUnauthorized: false },
      max: 3,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 10000,
    });
    pool.on('error', (e) => console.error('pg pool error', e.message));
  }
  return pool;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = any;

export async function q<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  await ensureSchema();
  const r = await getPool().query(text, params as any[]);
  return r.rows as T[];
}

export async function q1<T = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}

export interface Tx {
  q<T = Row>(text: string, params?: unknown[]): Promise<T[]>;
  q1<T = Row>(text: string, params?: unknown[]): Promise<T | null>;
}

export async function tx<T>(fn: (t: Tx) => Promise<T>): Promise<T> {
  await ensureSchema();
  const client = await getPool().connect();
  const t: Tx = {
    async q(text, params = []) {
      return (await client.query(text, params as any[])).rows as any;
    },
    async q1(text, params = []) {
      return ((await client.query(text, params as any[])).rows[0] ?? null) as any;
    },
  };
  try {
    await client.query('BEGIN');
    const res = await fn(t);
    await client.query('COMMIT');
    return res;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

let schemaPromise: Promise<void> | null = null;

/** Jadvallarni avtomatik yaratadi (har bir yangi server ishga tushganda bir marta). */
export function ensureSchema(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const p = getPool();
      const exists = await p.query(`select to_regclass('public.kv') as t`);
      if (exists.rows[0]?.t) {
        const v = await p.query(`select v from kv where k = 'schema_version'`);
        if (Number(v.rows[0]?.v) === SCHEMA_VERSION) return;
      }
      await p.query('select pg_advisory_lock(424242)');
      try {
        await p.query(SCHEMA_SQL);
        await p.query(
          `insert into kv(k, v) values ('schema_version', $1::jsonb) on conflict (k) do update set v = excluded.v`,
          [JSON.stringify(SCHEMA_VERSION)],
        );
        const { seedIfEmpty } = await import('./seed.js');
        await seedIfEmpty(p);
      } finally {
        await p.query('select pg_advisory_unlock(424242)');
      }
    })().catch((e) => {
      schemaPromise = null;
      throw e;
    });
  }
  return schemaPromise;
}
