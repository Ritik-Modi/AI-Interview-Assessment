// =====================================================================
// POST /api/webhooks/clerk — Clerk -> users table sync.
//
// Handles user.created, user.updated, user.deleted. The request is verified
// with svix using CLERK_WEBHOOK_SIGNING_SECRET before we trust the payload.
//
// Setup (see docs/DEPLOY.md):
//   Clerk Dashboard -> Webhooks -> add endpoint
//     URL:     https://<your-domain>/api/webhooks/clerk
//     Events:  user.created, user.updated, user.deleted
//   Copy the "Signing Secret" into CLERK_WEBHOOK_SIGNING_SECRET.
//
// This route is marked public in proxy.ts so Clerk can reach it unauthenticated;
// the svix signature check is what authenticates the request.
// =====================================================================

import { Webhook } from 'svix';
import { clerkWebhookSecret } from '@/app/src/lib/env';
import { captureServerEvent } from '@/lib/analytics/server';
import { deleteUser, getUser, upsertUser } from '@/lib/db/repo/users';

export const runtime = 'nodejs';

// Minimal shape of the Clerk user event payloads we consume.
type ClerkEmail = { id: string; email_address: string };
type ClerkUserData = {
  id: string;
  email_addresses?: ClerkEmail[];
  primary_email_address_id?: string | null;
  first_name?: string | null;
  last_name?: string | null;
};
type ClerkEvent =
  | { type: 'user.created' | 'user.updated'; data: ClerkUserData }
  | { type: 'user.deleted'; data: { id: string; deleted?: boolean } }
  | { type: string; data: Record<string, unknown> };

function primaryEmail(data: ClerkUserData): string | undefined {
  const list = data.email_addresses ?? [];
  const primary = list.find((e) => e.id === data.primary_email_address_id);
  return (primary ?? list[0])?.email_address;
}

function fullName(data: ClerkUserData): string | null {
  return [data.first_name, data.last_name].filter(Boolean).join(' ').trim() || null;
}

export async function POST(req: Request): Promise<Response> {
  let secret: string;
  try {
    secret = clerkWebhookSecret();
  } catch {
    return new Response('Webhook not configured', { status: 500 });
  }

  // 1) svix signature headers
  const svixId = req.headers.get('svix-id');
  const svixTimestamp = req.headers.get('svix-timestamp');
  const svixSignature = req.headers.get('svix-signature');
  if (!svixId || !svixTimestamp || !svixSignature) {
    return new Response('Missing svix headers', { status: 400 });
  }

  // 2) Verify against the raw body
  const body = await req.text();
  let evt: ClerkEvent;
  try {
    const wh = new Webhook(secret);
    evt = wh.verify(body, {
      'svix-id': svixId,
      'svix-timestamp': svixTimestamp,
      'svix-signature': svixSignature,
    }) as ClerkEvent;
  } catch {
    return new Response('Invalid signature', { status: 400 });
  }

  // 3) Dispatch
  try {
    switch (evt.type) {
      case 'user.created':
      case 'user.updated': {
        const data = evt.data as ClerkUserData;
        const email = primaryEmail(data);
        if (!email) {
          // Without an email we can't satisfy the NOT NULL/unique constraint.
          return new Response('Skipped: no email on user', { status: 202 });
        }
        // Count a sign-up once: skip it if ensureUser() already made the row.
        const isNew = evt.type === 'user.created' && !(await getUser(data.id));
        await upsertUser({ id: data.id, email, full_name: fullName(data) });
        if (isNew) captureServerEvent(data.id, 'user_signed_up', { via: 'webhook' });
        break;
      }
      case 'user.deleted': {
        const id = (evt.data as { id?: string }).id;
        if (id) await deleteUser(id);
        break;
      }
      default:
        // Ignore other event types; ack so Clerk doesn't retry.
        break;
    }
  } catch (err) {
    // Return 500 so Clerk retries with backoff on transient DB errors.
    const message = err instanceof Error ? err.message : 'unknown error';
    return new Response(`Handler error: ${message}`, { status: 500 });
  }

  return new Response('ok', { status: 200 });
}
