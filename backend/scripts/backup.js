// Saves every table of the shop's database as JSON in backups/<date-time>/ at the project root.
// Uses DATABASE_URL (the live Supabase database) when set, otherwise the local copy.
// The local copy can only be opened by one program at a time: stop the local server first.
// For the live shop the admin area's "Download backup" button does the same without the database password.
// shortcut: a copy to keep, not a one-click restore; restoring means loading the JSON back by hand.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../src/db/open.js';
import { dumpTables, toJson } from '../src/db/backup.js';

const { db, label } = await openDb(process.env);
if (!db) {
  console.error('No database to back up: set DATABASE_URL in backend/.env.');
  process.exit(1);
}

const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../backups', stamp);

try {
  const tables = await dumpTables(db);
  fs.mkdirSync(dir, { recursive: true });
  let total = 0;
  for (const [table, rows] of Object.entries(tables)) {
    fs.writeFileSync(path.join(dir, `${table}.json`), toJson(rows));
    total += rows.length;
    console.log(`${table}: ${rows.length}`);
  }
  console.log(`\nSaved ${Object.keys(tables).length} tables (${total} rows) from ${label} to ${dir}`);
} finally {
  await db.close?.();
}
