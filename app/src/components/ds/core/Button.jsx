'use client';

import React from 'react';

/**
 * InterviewAI Button — shadcn dark + glass.
 * Variants: primary (white-on-dark), glass (translucent), ghost, danger.
 * Sizes: sm, md. Optionally renders a leading icon node.
 * Hover/press handled with local state so the component is self-contained.
 */
export function Button({
  children,
  variant = 'glass',
  size = 'md',
  icon = null,
  block = false,
  disabled = false,
  type = 'button',
  onClick,
  style,
  ...rest
}) {
  const [hover, setHover] = React.useState(false);
  const [press, setPress] = React.useState(false);

  const height = size === 'sm' ? 32 : 36;
  const base = {
    display: block ? 'flex' : 'inline-flex',
    width: block ? '100%' : undefined,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height,
    padding: size === 'sm' ? '0 12px' : '0 15px',
    borderRadius: 'var(--radius)',
    fontFamily: 'var(--font-sans)',
    fontSize: size === 'sm' ? 13 : 13.5,
    fontWeight: 'var(--fw-medium)',
    lineHeight: 1,
    cursor: disabled ? 'not-allowed' : 'pointer',
    border: '1px solid transparent',
    whiteSpace: 'nowrap',
    transition: 'opacity var(--dur-fast), background var(--dur-fast)',
    opacity: disabled ? 0.5 : 1,
  };

  const variants = {
    primary: {
      background: 'var(--primary)',
      color: 'var(--primary-foreground)',
      opacity: disabled ? 0.5 : hover ? 0.9 : 1,
    },
    glass: {
      background: hover ? 'var(--glass-hover)' : 'var(--glass)',
      border: '1px solid var(--stroke)',
      color: 'var(--foreground)',
      backdropFilter: 'var(--glass-blur-sm)',
      WebkitBackdropFilter: 'var(--glass-blur-sm)',
    },
    ghost: {
      background: hover ? 'var(--glass-2)' : 'transparent',
      color: 'var(--foreground)',
    },
    danger: {
      background: hover ? 'var(--danger-stroke)' : 'var(--danger-bg)',
      border: '1px solid var(--danger-stroke)',
      color: 'var(--danger)',
    },
  };

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => { setHover(false); setPress(false); }}
      onMouseDown={() => setPress(true)}
      onMouseUp={() => setPress(false)}
      style={{
        ...base,
        ...variants[variant],
        transform: press && !disabled ? 'translateY(0.5px)' : 'none',
        ...style,
      }}
      {...rest}
    >
      {icon && <span style={{ display: 'inline-flex', alignItems: 'center', width: 16, height: 16 }}>{icon}</span>}
      {children}
    </button>
  );
}
