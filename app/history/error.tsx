'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';
import { Button } from '@/app/src/components/ds/core/Button';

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
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        position: 'relative',
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          background: 'var(--page-glow)',
          pointerEvents: 'none',
        }}
      />

      <div style={{ position: 'relative', zIndex: 1, textAlign: 'center', maxWidth: 400 }}>
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: 'var(--radius-lg)',
            background: 'var(--danger-bg)',
            border: '1px solid var(--danger-stroke)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 20,
            marginBottom: 18,
          }}
        >
          ⚠️
        </div>

        <h2
          style={{
            fontSize: 'var(--fs-h2)',
            fontWeight: 'var(--fw-bold)',
            color: 'var(--foreground)',
            marginBottom: 8,
          }}
        >
          History Error
        </h2>

        <p
          style={{
            fontSize: 'var(--fs-body)',
            color: 'var(--muted-foreground)',
            marginBottom: 20,
            lineHeight: 'var(--lh-relaxed)',
          }}
        >
          We couldn&apos;t load your interview history. This might be a temporary issue.
        </p>

        <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
          <Button variant="glass" onClick={() => unstable_retry()}>
            Try again
          </Button>
          <Button variant="ghost" onClick={() => (window.location.href = '/dashboard')}>
            Back to dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}
