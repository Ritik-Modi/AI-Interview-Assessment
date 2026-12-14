// =====================================================================
// auth.ts — server-side auth helpers bridging Clerk -> our users table.
//
// The Clerk webhook (app/api/webhooks/clerk/route.ts) is the source of
// truth for syncing users. But webhooks are async: right after sign-up a
// request can land before the webhook fires. `ensureUser()` closes that
// gap by lazily upserting from Clerk's session on first authenticated use.
// =====================================================================

import 'server-only';
import { auth, currentUser } from '@clerk/nextjs/server';
import { getUser, upsertUser } from '@/lib/db/repo/users';
import type { User } from '@/lib/db/schema';
import { captureServerEvent } from '@/lib/analytics/server';

/**
 * Returns the Clerk user id for the current request, or throws if the
 * request is unauthenticated. Use inside route handlers / server actions
 * that are already protected by middleware.
 */
export async function requireUserId(): Promise<string> {
  const { userId } = await auth();
  if (!userId) throw new Error('Unauthorized: no Clerk session');
  return userId;
}

/**
 * Guarantees a `users` row exists for the current Clerk session and returns
 * it. Idempotent and safe to call on any authenticated request. Pulls
 * email / name from Clerk's currentUser() when an insert is needed.
 */
export async function ensureUser(): Promise<User> {
  const userId = await requireUserId();

  const existing = await getUser(userId);
  if (existing) return existing;

  // No row yet (webhook hasn't landed) — hydrate from the Clerk session.
  const cu = await currentUser();
  const email = cu?.primaryEmailAddress?.emailAddress ?? cu?.emailAddresses?.[0]?.emailAddress;

  if (!email) {
    throw new Error(`ensureUser: Clerk user ${userId} has no email address`);
  }

  const fullName = [cu?.firstName, cu?.lastName].filter(Boolean).join(' ').trim() || null;

  const user = await upsertUser({ id: userId, email, full_name: fullName });
  captureServerEvent(userId, 'user_signed_up', { via: 'first_request' });
  return user;
}
