// Every table of the shop's database as JSON-ready rows: the CLI backup and the admin download share this.
// Login sessions and reset codes are left out: short-lived secrets, useless in a restore and harmful in a leak.
export const SKIPPED_TABLES = ['sessions', 'password_reset_otps', 'login_codes'];

// Pictures are stored as bytes; base64 keeps them readable as text and a third of the size of a number list.
// Postgres gives a Buffer (seen here as { type: 'Buffer', data }), the local copy a plain Uint8Array.
const bytes = (v) => (v instanceof Uint8Array ? v : v?.type === 'Buffer' && Array.isArray(v.data) ? v.data : null);
export const toJson = (value) => JSON.stringify(value, (_k, v) => { const b = bytes(v); return b ? { base64: Buffer.from(b).toString('base64') } : v; }, 2);

/** { tableName: rows } for every table in the public schema, in name order. */
export async function dumpTables(db) {
  const { rows: tables } = await db.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name",
  );
  const out = {};
  for (const { table_name: table } of tables) {
    if (SKIPPED_TABLES.includes(table)) continue;
    out[table] = (await db.query(`SELECT * FROM "${table}"`)).rows;
  }
  return out;
}
