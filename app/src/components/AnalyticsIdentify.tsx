'use client';

// Ties PostHog and Sentry in the browser to the signed-in Clerk user id.
// Only the id is shared: no email, name or other profile field.

import { useEffect } from 'react';
import { useAuth } from '@clerk/nextjs';
import * as Sentry from '@sentry/nextjs';
import { identifyUser, resetUser } from '@/lib/analytics/client';

export function AnalyticsIdentify() {
  const { isLoaded, userId } = useAuth();

  useEffect(() => {
    if (!isLoaded) return;
    if (userId) {
      identifyUser(userId);
      Sentry.setUser({ id: userId });
    } else {
      resetUser();
      Sentry.setUser(null);
    }
  }, [isLoaded, userId]);

  return null;
}
