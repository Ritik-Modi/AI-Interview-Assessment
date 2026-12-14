// =====================================================================
// sentry-options.ts — the Sentry options shared by the browser, Node and
// edge configs (instrumentation-client.ts, sentry.server.config.ts,
// sentry.edge.config.ts).
//
// Without NEXT_PUBLIC_SENTRY_DSN the SDK is initialised with
// `enabled: false`, so nothing is sent and nothing breaks.
// =====================================================================

import { scrubBreadcrumb, scrubEvent } from './scrub';

export function sentryDsn(): string | undefined {
  return process.env.NEXT_PUBLIC_SENTRY_DSN || undefined;
}

export function sentryEnvironment(): string {
  return (
    process.env.NEXT_PUBLIC_VERCEL_ENV ||
    process.env.VERCEL_ENV ||
    process.env.NODE_ENV ||
    'development'
  );
}

/**
 * Options without any SDK-specific types, so every runtime config can
 * spread them into its own `Sentry.init`.
 */
export function sharedSentryOptions() {
  const dsn = sentryDsn();
  return {
    dsn,
    enabled: Boolean(dsn),
    environment: sentryEnvironment(),
    // Never attach IPs, cookies or request bodies.
    sendDefaultPii: false,
    tracesSampleRate: Number(process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE ?? 0.1),
    beforeSend: scrubEvent,
    beforeSendTransaction: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  };
}
