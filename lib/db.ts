import pg from 'pg';

pg.types.setTypeParser(1082, (v) => v); // date as 'YYYY-MM-DD'
pg.types.setTypeParser(1114, (v) => v.slice(0, 16).replace(' ', 'T')); // local timestamp as text
pg.types.setTypeParser(1700, (v) => Number(v));

const globalForDb = globalThis as unknown as { pool?: pg.Pool };
const pool = (globalForDb.pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 }));

export type Db = { query: pg.PoolClient['query'] };

export async function q<T = any>(sql: string, params: unknown[] = [], db: Db = pool): Promise<T[]> {
  return (await db.query(sql, params)).rows as T[];
}
export async function one<T = any>(sql: string, params: unknown[] = [], db: Db = pool): Promise<T | undefined> {
  return (await q<T>(sql, params, db))[0];
}
export async function tx<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const out = await fn(client);
    await client.query('commit');
    return out;
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}
