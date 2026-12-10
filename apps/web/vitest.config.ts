import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': resolve(import.meta.dirname) } },
  test: {
    include: ['test/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    env: {
      DATABASE_URL: '',
      PGLITE_DIR: 'memory://',
      DEMO_MODE: 'true',
      JWT_SECRET: 'test-secret-test-secret-test-secret-1234',
      CRON_SECRET: 'test-cron-secret',
      MOCK_LLM: 'true',
      MOCK_WEATHER: 'true',
    },
  },
});
