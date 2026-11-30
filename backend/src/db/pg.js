import pg from 'pg';

/**
 * Db = { query(text, params) → { rows }, transaction(fn(tx)) → result, close() }.
 * Production uses a pg Pool; tests use PGlite through the same interface.
 */
export function createPgDb(connectionString, { pool: given } = {}) {
  // Checked here because URL's own error repeats the input, which would print the password in the logs.
  if (!URL.canParse(connectionString)) {
    throw new Error('DATABASE_URL is not a valid connection string. It should look like postgresql://USER:PASSWORD@HOST:5432/postgres');
  }
  const host = new URL(connectionString).hostname;
  // Supabase's pooler presents a certificate chain Node does not trust by default.
  const ssl = /supabase\.(co|com)$/.test(host) ? { rejectUnauthorized: false } : undefined;
  const pool = given ?? new pg.Pool({ connectionString, ssl }); // `pool` option: tests only
  return {
    query: (text, params) => pool.query(text, params),
    async transaction(fn) {
      const client = await pool.connect();
      let broken;
      try {
        await client.query('BEGIN');
        const result = await fn({
          query: (text, params) => client.query(text, params),
          exec: (sql) => client.query(sql), // no params: simple protocol allows several statements
        });
        await client.query('COMMIT');
        return result;
      } catch (err) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackErr) {
          // The connection is unusable: keep it out of the pool, and report the original error.
          broken = rollbackErr;
        }
        throw err;
      } finally {
        if (broken) client.release(broken);
        else client.release();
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
