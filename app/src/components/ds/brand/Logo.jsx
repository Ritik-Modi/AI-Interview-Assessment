import React from 'react';

/**
 * InterviewAI Logo — the ◆ diamond mark in a blue→violet gradient tile,
 * optionally with the "InterviewAI" wordmark.
 */
export function Logo({ size = 30, showWord = true, style }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9, ...style }}>
      <span
        style={{
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.3),
          background: 'var(--accent-gradient)',
          color: '#fff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: Math.round(size * 0.43),
          boxShadow: 'var(--shadow-glow)',
          flex: 'none',
        }}
      >
        ◆
      </span>
      {showWord && (
        <span style={{ fontFamily: 'var(--font-sans)', fontWeight: 'var(--fw-semibold)', fontSize: 15, color: 'var(--foreground)', letterSpacing: 'var(--tracking-snug)' }}>
          InterviewAI
        </span>
      )}
    </span>
  );
}
