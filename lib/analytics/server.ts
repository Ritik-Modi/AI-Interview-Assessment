// =====================================================================
// server.ts — send a funnel event to PostHog from a route handler.
//
//   • No NEXT_PUBLIC_POSTHOG_KEY → does nothing.
//   • The distinct id is the Clerk user id, the same id the browser
//     identifies with, so server and browser events join on one person.
//   • Sending happens in `after()`, once the response is out, so a slow
//     or failing PostHog never delays or breaks the request.
// =====================================================================

import 'server-only';
import { after } from 'next/server';
import { PostHog } from 'posthog-node';
import { validateEvent, type EventName, type EventProps } from './events';

const DEFAULT_HOST = 'https://us.i.posthog.com';

let client: PostHog | null = null;

function posthog(): PostHog | null {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!key) return null;
  client ??= new PostHog(key, {
    host: process.env.NEXT_PUBLIC_POSTHOG_HOST || DEFAULT_HOST,
    // Serverless: send each event on its own, never wait for a batch.
    flushAt: 1,
    flushInterval: 0,
  });
  return client;
}

export function captureServerEvent<N extends EventName>(
  userId: string,
  name: N,
  props: EventProps<N>,
): void {
  const ph = posthog();
  if (!ph) return;
  const properties = validateEvent(name, props);
  if (!properties) {
    console.warn(`[analytics] dropped "${name}": properties failed validation`);
    return;
  }
  const send = () =>
    ph.captureImmediate({ distinctId: userId, event: name, properties }).catch((err: unknown) => {
      console.warn(`[analytics] "${name}" not sent:`, err instanceof Error ? err.message : err);
    });
  try {
    after(send);
  } catch {
    // Outside a request scope (scripts, tests): send without waiting.
    void send();
  }
}
