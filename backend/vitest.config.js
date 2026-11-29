import { defineConfig } from 'vitest/config';

// `vitest run --mode pg` (npm run test:pg) runs every test against a fresh PGlite database.
// The first PGlite start in each worker compiles the engine, which can pass the default
// 5 s limit when all files start at once, so that mode allows 30 s per test.
export default defineConfig(({ mode }) => ({
  test: mode === 'pg'
    ? { env: { TEST_DB: 'pglite' }, testTimeout: 30_000, hookTimeout: 30_000 }
    : { env: { TEST_DB: '' } },
}));
