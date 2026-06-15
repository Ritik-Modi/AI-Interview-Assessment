import React from 'react';

/**
 * InterviewAI Pill — small selectable tag / filter chip.
 * Used for skill tags in feedback and the history filter row.
 */
export function Pill({ children, active = false, interactive = false, onClick, style, ...rest }) {
  const [hover, setHover] = React.useState(false);
  const on = active;
  return (
    <span
      onClick={onClick}
      onMouseEnter={interactive ? () => setHover(true) : undefined}
      onMouseLeave={interactive ? () => setHover(false) : undefined}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        fontSize: 12.5,
        fontWeight: 'var(--fw-medium)',
        lineHeight: 1,
        padding: '6px 11px',
        borderRadius: 'var(--radius-full)',
        background: on ? 'var(--info-bg)' : hover ? 'var(--glass-hover)' : 'var(--glass-2)',
        color: on ? 'var(--info)' : 'var(--muted-foreground)',
        border: `1px solid ${on ? 'var(--info-stroke)' : 'var(--stroke-soft)'}`,
        cursor: interactive ? 'pointer' : 'default',
        transition: 'background var(--dur-fast), color var(--dur-fast)',
        ...style,
      }}
      {...rest}
    >
      {children}
    </span>
  );
}
