'use client';

// Replaces the root layout when it crashes, so it cannot use globals.css, fonts
// or any provider. It inlines the few Paper Lab colours it needs.
import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';

const INK = '#1F1C18';
const INK_2 = '#4D4943';
const PAPER = '#FAF8F3';
const LINE = '#E6E1D6';
const YELLOW = '#FFD84D';
const PINK_SOFT = '#FFE3F3';

const button: React.CSSProperties = {
  height: 40,
  padding: '0 16px',
  borderRadius: 12,
  fontSize: 14,
  fontWeight: 600,
  fontFamily: 'inherit',
  color: INK,
  cursor: 'pointer',
};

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
          background: PAPER,
          color: INK,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
          padding: 16,
          boxSizing: 'border-box',
        }}
      >
        <main
          role="alert"
          style={{
            width: '100%',
            maxWidth: 420,
            boxSizing: 'border-box',
            textAlign: 'center',
            background: '#fff',
            border: `1px solid ${LINE}`,
            borderRadius: 24,
            padding: '40px 24px',
            boxShadow: '0 1px 2px rgb(31 28 24 / 0.06), 0 8px 24px rgb(31 28 24 / 0.06)',
          }}
        >
          <div
            aria-hidden
            style={{
              width: 56,
              height: 56,
              margin: '0 auto',
              borderRadius: 16,
              border: `2px solid ${INK}`,
              background: PINK_SOFT,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 26,
              fontWeight: 800,
            }}
          >
            !
          </div>
          <h1 style={{ fontSize: 24, fontWeight: 800, margin: '20px 0 6px' }}>
            Something went wrong
          </h1>
          <p style={{ fontSize: 14, lineHeight: 1.6, color: INK_2, margin: 0 }}>
            The app hit an error it could not recover from. Your interviews and reports are safe.
          </p>
          {error.digest && (
            <p
              style={{
                display: 'inline-block',
                margin: '14px 0 0',
                padding: '4px 10px',
                borderRadius: 8,
                background: '#F3F0E8',
                fontFamily: 'ui-monospace, monospace',
                fontSize: 12,
                color: INK_2,
                wordBreak: 'break-all',
              }}
            >
              Error ID: {error.digest}
            </p>
          )}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              justifyContent: 'center',
              marginTop: 24,
            }}
          >
            <button
              onClick={() => unstable_retry()}
              style={{
                ...button,
                background: YELLOW,
                border: `2px solid ${INK}`,
                boxShadow: `3px 3px 0 ${INK}`,
              }}
            >
              Try again
            </button>
            <button
              onClick={() => window.location.assign('/')}
              style={{ ...button, background: 'transparent', border: '2px solid transparent' }}
            >
              Go home
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
