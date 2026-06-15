'use client';

import React from 'react';

/**
 * InterviewAI IconButton — square/circular icon-only control.
 * Used for room controls (mic, captions, end) and compact toolbar actions.
 */
export function IconButton({
  children,
  variant = 'glass',
  shape = 'square',
  size = 36,
  active = false,
  disabled = false,
  title,
  onClick,
  style,
  ...rest
}) {
  const [hover, setHover] = React.useState(false);

  const base = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: size,
    height: size,
    borderRadius: shape === 'circle' ? '50%' : 'var(--radius)',
    cursor: disabled ? 'not-allowed' : 'pointer',
    border: '1px solid var(--stroke)',
    color: 'var(--foreground)',
    transition: 'background var(--dur-fast), color var(--dur-fast)',
    opacity: disabled ? 0.5 : 1,
  };

  const variants = {
    glass: {
      background: hover ? 'var(--glass-hover)' : 'var(--glass)',
      backdropFilter: 'var(--glass-blur-sm)',
      WebkitBackdropFilter: 'var(--glass-blur-sm)',
    },
    ghost: {
      background: hover ? 'var(--glass-2)' : 'transparent',
      border: '1px solid transparent',
    },
    danger: {
      background: 'var(--danger-bg)',
      border: '1px solid var(--danger-stroke)',
      color: 'var(--danger)',
    },
  };

  const activeStyle = active
    ? { background: 'var(--info-bg)', border: '1px solid var(--info-stroke)', color: 'var(--info)' }
    : null;

  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{ ...base, ...variants[variant], ...activeStyle, ...style }}
      {...rest}
    >
      <span style={{ display: 'inline-flex', width: 18, height: 18, alignItems: 'center', justifyContent: 'center' }}>
        {children}
      </span>
    </button>
  );
}
