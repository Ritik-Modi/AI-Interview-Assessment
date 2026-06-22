// =====================================================================
// env.ts — validated, typed access to server + public environment vars.
//
//   • Import `serverEnv` ONLY from server code (route handlers, server
//     components, server actions). It reads secrets and will throw if a
//     required value is missing.
//   • Import `publicEnv` from anywhere — it only exposes NEXT_PUBLIC_* values.
//
// Validation is lazy (on first access) so that importing a module that
// pulls in env.ts doesn't crash the build when, say, a secret is only
// needed at request time.
// =====================================================================

import { z } from 'zod';

const serverSchema = z.object({
  // Supabase
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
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

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
});

type ServerEnv = z.infer<typeof serverSchema>;
type PublicEnv = z.infer<typeof publicSchema>;

let _server: ServerEnv | null = null;
let _public: PublicEnv | null = null;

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

/** Public env. Safe to read on client or server. */
export function publicEnv(): PublicEnv {
  if (_public) return _public;
  const parsed = publicSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`[env] Invalid/missing public environment variables: ${missing}`);
  }
  _public = parsed.data;
  return _public;
}
