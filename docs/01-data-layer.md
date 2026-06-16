# Step 1 — Data Layer + Clerk → Users Sync

The schema is defined (`supabase/schema.sql`) but nothing read or wrote to it yet.
This step adds the server-side data layer and keeps the `users` table in sync with
Clerk, so every later feature (interviews, resumes, feedback) has a real user row to
hang foreign keys on.

## What was built

| File | Purpose |
|------|---------|
| `app/src/lib/env.ts` | Validated, typed env access. `serverEnv()` throws if a secret is missing; `publicEnv()` for `NEXT_PUBLIC_*`. |
| `app/src/lib/supabase/types.ts` | Hand-written `Database` type mirroring `schema.sql` (users table for now). |
| `app/src/lib/supabase/admin.ts` | Singleton **service-role** Supabase client. Server-only (guarded by `import 'server-only'`). |
| `app/src/lib/db/users.ts` | `getUser`, `upsertUser`, `updateUser`, `deleteUser`. |
| `app/src/lib/auth.ts` | `requireUserId()` and `ensureUser()` — bridges a Clerk session to a `users` row. |
| `app/api/webhooks/clerk/route.ts` | `POST` webhook (svix-verified) handling `user.created/updated/deleted`. |
| `proxy.ts` | `/api/webhooks(.*)` marked public so Clerk can reach the endpoint. |

## Architecture notes

- **No Supabase Auth / RLS.** Identities come from Clerk (TEXT ids), so `auth.uid()`
  is unavailable. All DB access is server-side via the service-role key, scoped by
  `user_id` in app code — exactly as `schema.sql` prescribes. Never import
  `supabase/admin.ts` from a Client Component (the `server-only` guard makes that a
  build error).
- **Two sync paths, both idempotent.** The Clerk **webhook** is the source of truth.
  `ensureUser()` is the fallback for the race where a request lands before the webhook
  fires (right after sign-up). Both funnel through `upsertUser` (keyed on the Clerk id),
  so calling them repeatedly is safe.
- **Webhook auth = signature, not session.** The route is public to Clerk's POST, but
  the svix signature check (`CLERK_WEBHOOK_SIGNING_SECRET`) is what authenticates it.
  Transient DB errors return `500` so Clerk retries with backoff.

## Setup to make it live

1. **Install deps** (added to `package.json`):
   ```bash
   pnpm install        # pulls in svix + server-only
   ```

2. **Fill the empty Supabase env vars** in `.env.local` (currently blank):
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
   SUPABASE_SERVICE_ROLE_KEY=<service role key>
   ```

3. **Apply the schema** (if not already):
   ```bash
   supabase db push      # or paste supabase/schema.sql into the SQL editor
   ```

4. **Create the Clerk webhook** — Clerk Dashboard → **Webhooks** → **Add Endpoint**:
   - URL: `https://<your-domain>/api/webhooks/clerk`
   - Events: `user.created`, `user.updated`, `user.deleted`
   - Copy the **Signing Secret** (`whsec_...`) into `.env.local`:
     ```
     CLERK_WEBHOOK_SIGNING_SECRET=whsec_...
     ```
   - For local testing, expose the endpoint with `ngrok http 3000` (or use the Clerk
     dashboard's test-send) and point the endpoint URL at the tunnel.

## How to verify

- **Types:** `tsc --noEmit` passes clean (verified).
- **Webhook:** in the Clerk dashboard, "Send test" a `user.created` event → a row should
  appear in `users`. Update the user's name in Clerk → the row's `full_name` updates.
  Delete the user → the row is removed (cascades clean dependent rows).
- **Fallback path:** sign up a fresh user, then in any server component/route call
  `ensureUser()` — it returns the row, creating it from the Clerk session if the webhook
  hasn't landed yet.

## Usage examples

```ts
// In a protected route handler or server action:
import { ensureUser, requireUserId } from '@/app/src/lib/auth';

const user = await ensureUser();          // guarantees a users row, returns it
const userId = await requireUserId();     // just the Clerk id (throws if signed out)
```

```ts
// Direct DB access (server-side only):
import { updateUser } from '@/app/src/lib/db/users';
await updateUser(userId, { target_role: 'frontend' });   // e.g. from onboarding
```

## Next up (Step 2)

Problem bank + RAG seeding: an ingest script that populates `problems`, generates
512-dim embeddings (truncated `text-embedding-3-small`), and builds the IVFFlat index so
`match_problems()` has data to retrieve.
