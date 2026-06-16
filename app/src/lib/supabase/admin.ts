// =====================================================================
// admin.ts — service-role Supabase client (SERVER ONLY).
//
// The schema uses Clerk identities (TEXT ids), so Supabase RLS / auth.uid()
// is NOT in play. Per schema.sql, all DB access happens server-side with the
// SERVICE ROLE key, and every query is scoped by user_id in app code.
//
// NEVER import this from a Client Component. The service-role key bypasses
// RLS entirely; leaking it to the browser is a full database compromise.
// The 'server-only' import makes a client-side import a build error.
// =====================================================================

import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { serverEnv } from '@/app/src/lib/env';
import type { Database } from '@/app/src/lib/supabase/types';

let _admin: ReturnType<typeof createClient<Database>> | null = null;

/**
 * Returns a singleton service-role Supabase client. Auth is disabled
 * (no session persistence / token refresh) since this runs server-side
 * with a static service key.
 */
export function supabaseAdmin() {
  if (_admin) return _admin;
  const env = serverEnv();
  _admin = createClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );
  return _admin;
}
