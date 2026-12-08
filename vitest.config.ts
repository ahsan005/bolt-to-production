import { defineConfig } from 'vitest/config';

// Tests run against a real Postgres with the real RLS policies applied, so they
// share one database and must not run in parallel.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    fileParallelism: false,
    sequence: { concurrent: false },
  },
});
