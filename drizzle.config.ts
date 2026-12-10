import { defineConfig } from 'drizzle-kit';

// `pnpm db:generate` only reads the schema. Migrations are applied by
// `pnpm db:migrate` (scripts/db-migrate.ts), not by drizzle-kit.
export default defineConfig({
  dialect: 'postgresql',
  schema: './lib/db/schema/index.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
  strict: true,
  verbose: true,
});
