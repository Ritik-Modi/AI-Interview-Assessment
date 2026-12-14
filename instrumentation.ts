// Server instrumentation (Next.js `register` + `onRequestError`).
// Sentry stays disabled when NEXT_PUBLIC_SENTRY_DSN is not set.
import * as Sentry from '@sentry/nextjs';

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./sentry.server.config');
  }
  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('./sentry.edge.config');
  }
}

// Errors in server components, route handlers, server actions and the proxy.
export const onRequestError = Sentry.captureRequestError;
