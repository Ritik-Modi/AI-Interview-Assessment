'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';
import { Button } from '@/app/src/components/ds/core/Button';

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
      {/* Ambient glow */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          background: 'var(--page-glow)',
          pointerEvents: 'none',
        }}
      />

      <div
        style={{
          position: 'relative',
          zIndex: 1,
          textAlign: 'center',
          maxWidth: 420,
        }}
      >
        {/* Error icon */}
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: 'var(--radius-lg)',
            background: 'var(--danger-bg)',
            border: '1px solid var(--danger-stroke)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 24,
            marginBottom: 20,
          }}
        >
          ⚠️
        </div>

        <h1
          style={{
            fontSize: 'var(--fs-h1)',
            fontWeight: 'var(--fw-bold)',
            color: 'var(--foreground)',
            marginBottom: 8,
          }}
        >
          Something went wrong
        </h1>

        <p
          style={{
            fontSize: 'var(--fs-body)',
            color: 'var(--muted-foreground)',
            marginBottom: 24,
            lineHeight: 'var(--lh-relaxed)',
          }}
        >
          An unexpected error occurred. Please try again.
        </p>

        {error.digest && (
          <p
            style={{
              fontSize: 'var(--fs-xs)',
              color: 'var(--subtle-foreground)',
              fontFamily: 'var(--font-mono)',
              marginBottom: 20,
            }}
          >
            Error ID: {error.digest}
          </p>
        )}

        <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
          <Button variant="glass" onClick={() => unstable_retry()}>
            Try again
          </Button>
          <Button variant="ghost" onClick={() => (window.location.href = '/')}>
            Go home
          </Button>
        </div>
      </div>
    </div>
  );
}
