// Saves every table of the shop's database as JSON in backups/<date-time>/ at the project root.
// Uses DATABASE_URL (the live Supabase database) when set, otherwise the local copy.
// The local copy can only be opened by one program at a time: stop the local server first.
// shortcut: a copy to keep, not a one-click restore; restoring means loading the JSON back by hand.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../src/db/open.js';

const { db, label } = await openDb(process.env);
if (!db) {
  console.error('No database to back up: set DATABASE_URL in backend/.env.');
  process.exit(1);
}

const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../backups', stamp);
// Pictures are stored as bytes; base64 keeps them readable as text and a third of the size of a number list.
// Postgres gives a Buffer (seen here as { type: 'Buffer', data }), the local copy a plain Uint8Array.
const bytes = (v) => (v instanceof Uint8Array ? v : v?.type === 'Buffer' && Array.isArray(v.data) ? v.data : null);
const toJson = (rows) => JSON.stringify(rows, (_k, v) => { const b = bytes(v); return b ? { base64: Buffer.from(b).toString('base64') } : v; }, 2);

try {
  const { rows: tables } = await db.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name",
  );
  fs.mkdirSync(dir, { recursive: true });
  let total = 0;
  for (const { table_name: table } of tables) {
    const { rows } = await db.query(`SELECT * FROM "${table}"`);
    fs.writeFileSync(path.join(dir, `${table}.json`), toJson(rows));
    total += rows.length;
    console.log(`${table}: ${rows.length}`);
  }
  console.log(`\nSaved ${tables.length} tables (${total} rows) from ${label} to ${dir}`);
} finally {
  await db.close?.();
}
