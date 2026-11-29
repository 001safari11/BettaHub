import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { createPgDb, createPgliteDb } from './pg.js';
import { runMigrations } from './migrate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = path.resolve(here, '../../migrations');
export const LOCAL_DATA_DIR = path.resolve(here, '../../.data/pglite');

/**
 * The database for the server and scripts: Supabase/Postgres when DATABASE_URL is set,
 * otherwise (outside production) a local PGlite on disk, migrated on open.
 * Returns { db, label } or { db: undefined } in production without DATABASE_URL.
 * Only one process can open the local PGlite at a time.
 */
export async function openDb(env) {
  if (env.DATABASE_URL) {
    return { db: createPgDb(env.DATABASE_URL), label: `Postgres at ${new URL(env.DATABASE_URL).hostname}`, local: false };
  }
  if (env.NODE_ENV === 'production') return { db: undefined };
  fs.mkdirSync(LOCAL_DATA_DIR, { recursive: true });
  const db = createPgliteDb(new PGlite(LOCAL_DATA_DIR));
  await runMigrations(db, MIGRATIONS_DIR);
  return { db, label: `local PGlite in ${LOCAL_DATA_DIR}`, local: true };
}
