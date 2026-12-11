import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import dotenv from 'dotenv';
import pg from 'pg';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../../../.env'), override: false, quiet: true });

function resolveSsl(connectionString: string): pg.PoolConfig['ssl'] {
  if (process.env.DATABASE_SSL === 'true' || connectionString.includes('sslmode=require')) {
    return { rejectUnauthorized: false };
  }
  return undefined;
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  const pool = new pg.Pool({ connectionString: url, max: 1, ssl: resolveSsl(url) });
  try {
    await migrate(drizzle(pool), { migrationsFolder: path.resolve(here, 'migrations') });
    console.log('Migrations applied');
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
