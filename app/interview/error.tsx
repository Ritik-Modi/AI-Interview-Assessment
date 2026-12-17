'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';
import { MicrophoneSlash } from '@phosphor-icons/react';

import { CenteredState, ErrorCard } from '../_states/error-card';

// No app shell here: this boundary also covers the full-screen interview room.
export default function InterviewError({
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
        title="The interview hit a problem"
        body="Something went wrong loading the interview. Your progress has been saved."
        icon={MicrophoneSlash}
        digest={error.digest}
        onRetry={() => unstable_retry()}
        secondary={{ label: 'Back to dashboard', href: '/dashboard' }}
      />
    </CenteredState>
  );
}
