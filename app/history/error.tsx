'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';

import { AppShell } from '@/app/src/components/app/app-shell';
import { ErrorCard } from '../_states/error-card';

export default function HistoryError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
    console.error(error);
  }, [error]);

  return (
    <AppShell crumb="History">
      <div className="py-6 md:py-12">
        <ErrorCard
          title="We couldn't load your history"
          body="This might be a temporary issue. Your interviews and reports are safe."
          digest={error.digest}
          onRetry={() => unstable_retry()}
          secondary={{ label: 'Back to dashboard', href: '/dashboard' }}
        />
      </div>
    </AppShell>
  );
}
