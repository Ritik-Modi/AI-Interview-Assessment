// =====================================================================
// client.ts — PostHog in the browser. Pageviews and the identify call only;
// funnel events are sent from the server (lib/analytics/server.ts).
//
//   • No NEXT_PUBLIC_POSTHOG_KEY → never initialised; identify/reset no-op.
//   • Autocapture, session recording, surveys and exception capture are off,
//     and all text and attributes are masked, so typed code, resume text and
//     transcripts are never collected.
//   • Query strings are cut from every URL property before sending.
// =====================================================================

import posthog from 'posthog-js';
import { stripUrlQueries } from '@/lib/observability/scrub';

const DEFAULT_HOST = 'https://us.i.posthog.com';
let started = false;

export function initAnalytics(): void {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!key || started) return;
  started = true;
  posthog.init(key, {
    api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST || DEFAULT_HOST,
    person_profiles: 'identified_only',
    capture_pageview: 'history_change',
    capture_pageleave: true,
    autocapture: false,
    disable_session_recording: true,
    disable_surveys: true,
    capture_exceptions: false,
    mask_all_text: true,
    mask_all_element_attributes: true,
    before_send: (event) => {
      if (!event) return null;
      event.properties = stripUrlQueries(event.properties ?? {});
      return event;
    },
  });
}

/** Link this browser to the Clerk user id. No email or name is sent. */
export function identifyUser(userId: string): void {
  if (!started) return;
  if (posthog.get_distinct_id() !== userId) posthog.identify(userId);
}

export function resetUser(): void {
  if (!started) return;
  posthog.reset();
}
