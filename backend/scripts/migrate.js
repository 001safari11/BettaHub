import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPgDb } from '../src/db/pg.js';
import { runMigrations } from '../src/db/migrate.js';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Add your Supabase connection string to backend/.env.');
  process.exit(1);
}

const db = createPgDb(process.env.DATABASE_URL);
try {
  const applied = await runMigrations(db, path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations'));
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
} finally {
  await db.close();
}
