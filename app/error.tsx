'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';

import { CenteredState, ErrorCard } from './_states/error-card';

export default function Error({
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
    <CenteredState>
      <ErrorCard
        body="An unexpected error stopped this page from loading. Your interviews and reports are safe."
        digest={error.digest}
        onRetry={() => unstable_retry()}
        secondary={{ label: 'Go home', href: '/' }}
      />
    </CenteredState>
  );
}
