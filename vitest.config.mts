import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'dotenv';
import { defineConfig } from 'vitest/config';

// Integration tests need a Postgres database whose name ends in "_test".
// TEST_DATABASE_URL comes from the environment (CI) or, locally, from
// .env.local. Only that one key is read from the file, so unit tests never
// see real API keys. Without it (or with TEST_DATABASE_URL= set empty),
// only the unit project runs.
function testDatabaseUrl(): string | undefined {
  if (process.env.TEST_DATABASE_URL !== undefined)
    return process.env.TEST_DATABASE_URL || undefined;
  const file = fileURLToPath(new URL('./.env.local', import.meta.url));
  if (!fs.existsSync(file)) return undefined;
  return parse(fs.readFileSync(file)).TEST_DATABASE_URL || undefined;
}

const TEST_DATABASE_URL = testDatabaseUrl();
// The integration global setup runs in this process, so make it visible here too.
if (TEST_DATABASE_URL) process.env.TEST_DATABASE_URL = TEST_DATABASE_URL;
const exclude = ['node_modules/**', 'node_modules.nosync/**', '.next/**'];

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./', import.meta.url)),
      // 'server-only' throws outside a React Server environment; stub it in tests.
      'server-only': fileURLToPath(new URL('./test/server-only-stub.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['**/*.test.ts'],
          exclude: [...exclude, '**/*.int.test.ts'],
        },
      },
      ...(TEST_DATABASE_URL
        ? [
            {
              extends: true,
              test: {
                name: 'integration',
                include: ['**/*.int.test.ts'],
                exclude,
                env: { TEST_DATABASE_URL },
                globalSetup: ['./test/integration/global-setup.ts'],
                setupFiles: ['./test/integration/setup.ts'],
                // One shared database: files run one at a time.
                fileParallelism: false,
                testTimeout: 15_000,
              },
            },
          ]
        : []),
    ],
  },
});
