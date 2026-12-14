// Sentry for code on the edge runtime (none today; proxy.ts runs on Node in
// Next 16). Loaded by instrumentation.ts.
import * as Sentry from '@sentry/nextjs';
import { sharedSentryOptions } from '@/lib/observability/sentry-options';

Sentry.init({
  ...sharedSentryOptions(),
});
