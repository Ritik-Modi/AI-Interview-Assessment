// =====================================================================
// env.ts — validated, typed access to server environment variables.
//
//   • Import `serverEnv` ONLY from server code (route handlers, server
//     components, server actions). It reads secrets and will throw if a
//     required value is missing.
//   • `databaseUrl()` and `clerkWebhookSecret()` validate one variable each,
//     so the data layer and the Clerk webhook work even when unrelated
//     secrets (R2, OpenAI) are not set yet.
//
// Validation is lazy (on first access) so that importing a module that
// pulls in env.ts doesn't crash the build when, say, a secret is only
// needed at request time.
// =====================================================================

import { z } from 'zod';

const serverSchema = z.object({
  // Postgres (local, CI or Neon), read by lib/db/client.ts
  DATABASE_URL: z.string().url(),
  // Clerk
  CLERK_SECRET_KEY: z.string().min(1),
  CLERK_WEBHOOK_SIGNING_SECRET: z.string().min(1),
  // Cloudflare R2 (S3-compatible)
  R2_ACCOUNT_ID: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET_NAME: z.string().min(1),
  // OpenAI (embeddings + resume summarization)
  OPENAI_API_KEY: z.string().min(1),
});

type ServerEnv = z.infer<typeof serverSchema>;

let _server: ServerEnv | null = null;

/** Server-only env. Throws if a required secret is missing. */
export function serverEnv(): ServerEnv {
  if (_server) return _server;
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`[env] Invalid/missing server environment variables: ${missing}`);
  }
  _server = parsed.data;
  return _server;
}

/** DATABASE_URL only. Throws if it is missing or not a URL. */
export function databaseUrl(): string {
  const parsed = z.string().url().safeParse(process.env.DATABASE_URL);
  if (!parsed.success) {
    throw new Error('[env] DATABASE_URL is missing or invalid');
  }
  return parsed.data;
}

/**
 * CLERK_WEBHOOK_SIGNING_SECRET only, so the webhook works in an environment
 * where unrelated vendors (R2, OpenAI) are not configured yet.
 */
export function clerkWebhookSecret(): string {
  const parsed = z.string().min(1).safeParse(process.env.CLERK_WEBHOOK_SIGNING_SECRET);
  if (!parsed.success) {
    throw new Error('[env] CLERK_WEBHOOK_SIGNING_SECRET is missing');
  }
  return parsed.data;
}
