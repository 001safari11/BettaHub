import { defineConfig } from 'vitest/config';

// `vitest run --mode pg` (npm run test:pg) runs every test against a fresh PGlite database.
// Starting PGlite compiles the engine in each worker, which can pass the default 5 s limit when
// all files start at once; several files use PGlite in either mode, so both allow 30 s per test.
export default defineConfig(({ mode }) => ({
  test: {
    env: { TEST_DB: mode === 'pg' ? 'pglite' : '' },
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
}));
