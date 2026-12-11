// pnpm webhook:smoke <base-url> [--keep]
//
// Sends a signed Clerk `user.created` event to <base-url>/api/webhooks/clerk,
// the same way Clerk (svix) signs it, then a `user.deleted` event for the same
// fake user. Checks that the deployed CLERK_WEBHOOK_SIGNING_SECRET matches the
// local one and that the route can write to its database.
//
//   --keep   skip the delete, so the row stays and you can find it in Neon
//            (users.id starts with "user_smoke_"; delete it afterwards).
//
// Env: CLERK_WEBHOOK_SIGNING_SECRET (the secret of the endpoint you target),
// VERCEL_AUTOMATION_BYPASS_SECRET (optional, for protected preview deploys).

import { randomUUID } from 'node:crypto';
import { Webhook } from 'svix';
import './lib/db'; // loads .env.local / .env

async function send(url: string, secret: string, event: object): Promise<void> {
  const payload = JSON.stringify(event);
  const id = `msg_smoke_${randomUUID()}`;
  const timestamp = new Date();
  const signature = new Webhook(secret).sign(id, timestamp, payload);
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'svix-id': id,
    'svix-timestamp': String(Math.floor(timestamp.getTime() / 1000)),
    'svix-signature': signature,
  };
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (bypass) headers['x-vercel-protection-bypass'] = bypass;

  const res = await fetch(url, { method: 'POST', headers, body: payload, redirect: 'manual' });
  const text = (await res.text()).slice(0, 200);
  const type = (event as { type: string }).type;
  console.log(`${type}: HTTP ${res.status} ${text}`);
  if (res.status !== 200) {
    throw new Error(`${type} was not accepted (expected HTTP 200)`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const base = args.find((a) => !a.startsWith('--'));
  const keep = args.includes('--keep');
  const secret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
  if (!base || !secret) {
    console.error(
      'Usage: CLERK_WEBHOOK_SIGNING_SECRET=whsec_... pnpm webhook:smoke <base-url> [--keep]',
    );
    process.exit(1);
  }
  const url = new URL('/api/webhooks/clerk', base).toString();
  const userId = `user_smoke_${Date.now()}`;
  console.log(`Target ${url}, fake user ${userId}`);

  await send(url, secret, {
    type: 'user.created',
    data: {
      id: userId,
      email_addresses: [{ id: 'idn_smoke', email_address: `${userId}@example.test` }],
      primary_email_address_id: 'idn_smoke',
      first_name: 'Smoke',
      last_name: 'Test',
    },
  });
  if (keep) {
    console.log(`Kept ${userId}. Check it in Neon: select * from users where id = '${userId}';`);
    return;
  }
  await send(url, secret, { type: 'user.deleted', data: { id: userId, deleted: true } });
  console.log('Webhook smoke passed.');
}

main().catch((err) => {
  console.error('Webhook smoke failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
