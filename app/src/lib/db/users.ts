// =====================================================================
// db/users.ts — data access for the `users` table (mirror of Clerk).
//
// These run server-side via the service-role client. The webhook is the
// primary sync path (Clerk -> users); `upsertUser` is idempotent so the
// fallback `ensureUser` path in auth.ts can also call it safely.
// =====================================================================

import 'server-only';
import { supabaseAdmin } from '@/app/src/lib/supabase/admin';
import type { UsersInsert, UsersRow, UsersUpdate } from '@/app/src/lib/supabase/types';

/** Fetch a user by Clerk id. Returns null if not found. */
export async function getUser(id: string): Promise<UsersRow | null> {
  const { data, error } = await supabaseAdmin()
    .from('users')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) throw new Error(`getUser(${id}) failed: ${error.message}`);
  return data;
}

/**
 * Insert or update a user. Keyed on the Clerk id (primary key), so this is
 * safe to call repeatedly — e.g. from both the webhook and ensureUser().
 * `updated_at` is maintained by the DB trigger on UPDATE.
 */
export async function upsertUser(input: UsersInsert): Promise<UsersRow> {
  const { data, error } = await supabaseAdmin()
    .from('users')
    .upsert(input, { onConflict: 'id' })
    .select('*')
    .single();

  if (error) throw new Error(`upsertUser(${input.id}) failed: ${error.message}`);
  return data;
}

/** Patch mutable profile fields (e.g. target_role from onboarding). */
export async function updateUser(id: string, patch: UsersUpdate): Promise<UsersRow> {
  const { data, error } = await supabaseAdmin()
    .from('users')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw new Error(`updateUser(${id}) failed: ${error.message}`);
  return data;
}

/** Delete a user. ON DELETE CASCADE cleans up dependent rows. */
export async function deleteUser(id: string): Promise<void> {
  const { error } = await supabaseAdmin().from('users').delete().eq('id', id);
  if (error) throw new Error(`deleteUser(${id}) failed: ${error.message}`);
}
