// Browser instrumentation: runs before the app becomes interactive.
// Sentry and PostHog each stay off when their key is not set.
import * as Sentry from '@sentry/nextjs';
import { initAnalytics } from '@/lib/analytics/client';
import { sharedSentryOptions } from '@/lib/observability/sentry-options';

Sentry.init({
  ...sharedSentryOptions(),
  // No session replay: it would record typed code and resume text.
});

try {
  initAnalytics();
} catch (err) {
  console.warn('[analytics] PostHog init failed', err);
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
