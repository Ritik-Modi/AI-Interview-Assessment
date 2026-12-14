'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';

export default function GlobalError({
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
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          background: '#09090b',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          padding: 24,
        }}
      >
        <div style={{ textAlign: 'center', maxWidth: 420 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              background: 'rgba(233,104,95,.15)',
              border: '1px solid rgba(233,104,95,.32)',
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
              fontSize: 22,
              fontWeight: 700,
              color: '#fafafa',
              marginBottom: 8,
            }}
          >
            Critical Error
          </h1>

          <p
            style={{
              fontSize: 15,
              color: '#a1a1aa',
              marginBottom: 24,
              lineHeight: 1.6,
            }}
          >
            Something went very wrong. The application encountered an unrecoverable error.
          </p>

          {error.digest && (
            <p
              style={{
                fontSize: 12,
                color: '#71717a',
                fontFamily: 'monospace',
                marginBottom: 20,
              }}
            >
              Error ID: {error.digest}
            </p>
          )}

          <button
            onClick={() => unstable_retry()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: 36,
              padding: '0 15px',
              borderRadius: '0.65rem',
              background: 'rgba(255,255,255,.045)',
              border: '1px solid rgba(255,255,255,.12)',
              color: '#fafafa',
              fontSize: 13.5,
              fontWeight: 500,
              cursor: 'pointer',
              marginRight: 10,
            }}
          >
            Try again
          </button>
          <button
            onClick={() => (window.location.href = '/')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: 36,
              padding: '0 15px',
              borderRadius: '0.65rem',
              background: 'transparent',
              border: '1px solid transparent',
              color: '#fafafa',
              fontSize: 13.5,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Go home
          </button>
        </div>
      </body>
    </html>
  );
}
