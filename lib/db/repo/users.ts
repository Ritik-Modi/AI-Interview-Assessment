// users mirrors Clerk. The Clerk webhook is the main sync path; ensureUser()
// in app/src/lib/auth.ts is the fallback. upsertUser is idempotent, so both
// can call it.

import { eq } from 'drizzle-orm';
import { getDb } from '../client';
import { users, type NewUser, type User } from '../schema';

export type UserPatch = Partial<Pick<NewUser, 'email' | 'full_name' | 'target_role'>>;

export async function getUser(id: string): Promise<User | null> {
  const [row] = await getDb().select().from(users).where(eq(users.id, id)).limit(1);
  return row ?? null;
}

/** Insert or update by Clerk id. Fields left undefined are not overwritten. */
export async function upsertUser(input: NewUser): Promise<User> {
  const { id, email, full_name, target_role } = input;
  const set: UserPatch = { email };
  if (full_name !== undefined) set.full_name = full_name;
  if (target_role !== undefined) set.target_role = target_role;

  const [row] = await getDb()
    .insert(users)
    .values({ id, email, full_name, target_role })
    .onConflictDoUpdate({ target: users.id, set })
    .returning();
  return row;
}

export async function updateUser(id: string, patch: UserPatch): Promise<User | null> {
  const [row] = await getDb().update(users).set(patch).where(eq(users.id, id)).returning();
  return row ?? null;
}

/** Deletes the user; ON DELETE CASCADE removes everything they own. */
export async function deleteUser(id: string): Promise<void> {
  await getDb().delete(users).where(eq(users.id, id));
}
