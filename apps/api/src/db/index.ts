import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { env } from '../config/env.js';
import * as schema from './schema/index.js';

function resolveSsl(connectionString: string): pg.PoolConfig['ssl'] {
  if (process.env.DATABASE_SSL === 'true' || connectionString.includes('sslmode=require')) {
    return { rejectUnauthorized: false };
  }
  return undefined;
}

export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  max: 20,
  ssl: resolveSsl(env.DATABASE_URL),
});

export const db = drizzle(pool, { schema });

export type Db = typeof db;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export async function withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(fn);
}

let closed = false;
export async function closeDb(): Promise<void> {
  if (closed) return;
  closed = true;
  await pool.end();
}
