import React from 'react';

const TONES = {
  neutral: { bg: 'transparent', fg: 'var(--muted-foreground)', bd: 'var(--stroke-soft)' },
  success: { bg: 'var(--success-bg)', fg: 'var(--success)', bd: 'var(--success-stroke)' },
  warning: { bg: 'var(--warning-bg)', fg: 'var(--warning)', bd: 'var(--warning-stroke)' },
  danger:  { bg: 'var(--danger-bg)',  fg: 'var(--danger)',  bd: 'var(--danger-stroke)' },
  info:    { bg: 'var(--info-bg)',    fg: 'var(--info)',    bd: 'var(--info-stroke)' },
};

/**
 * InterviewAI Badge — pill label for status, score and difficulty.
 * Tinted fill + saturated text, hairline border.
 */
export function Badge({ children, tone = 'neutral', style, ...rest }) {
  const t = TONES[tone] || TONES.neutral;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        fontSize: 12,
        fontWeight: 'var(--fw-semibold)',
        lineHeight: 1,
        padding: '3px 9px',
        borderRadius: 'var(--radius-full)',
        background: t.bg,
        color: t.fg,
        border: `1px solid ${t.bd}`,
        whiteSpace: 'nowrap',
        ...style,
      }}
      {...rest}
    >
      {children}
    </span>
  );
}
