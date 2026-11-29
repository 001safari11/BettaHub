import pg from 'pg';

/**
 * Db = { query(text, params) → { rows }, transaction(fn(tx)) → result, close() }.
 * Production uses a pg Pool; tests use PGlite through the same interface.
 */
export function createPgDb(connectionString) {
  const host = new URL(connectionString).hostname;
  // Supabase's pooler presents a certificate chain Node does not trust by default.
  const ssl = /supabase\.(co|com)$/.test(host) ? { rejectUnauthorized: false } : undefined;
  const pool = new pg.Pool({ connectionString, ssl });
  return {
    query: (text, params) => pool.query(text, params),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn({
          query: (text, params) => client.query(text, params),
          exec: (sql) => client.query(sql), // no params: simple protocol allows several statements
        });
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

export function createPgliteDb(pglite) {
  return {
    query: (text, params) => pglite.query(text, params),
    transaction: (fn) => pglite.transaction((tx) => fn({
      query: (text, params) => tx.query(text, params),
      exec: (sql) => tx.exec(sql),
    })),
    close: () => pglite.close(),
  };
}
