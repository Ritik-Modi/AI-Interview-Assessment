'use client';

import React from 'react';

/**
 * InterviewAI Input — glass text field. Optional leading icon (search).
 * Renders as a glass pill in headers, or a bordered field in forms (variant="field").
 */
export function Input({
  icon = null,
  variant = 'glass',
  label = null,
  style,
  containerStyle,
  ...rest
}) {
  const [focus, setFocus] = React.useState(false);

  const wrap = {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    height: 36,
    padding: icon ? '0 12px' : '0 12px',
    borderRadius: 'var(--radius)',
    color: 'var(--muted-foreground)',
    fontFamily: 'var(--font-sans)',
    fontSize: 13,
    transition: 'border-color var(--dur-fast), background var(--dur-fast)',
    ...(variant === 'glass'
      ? {
          background: 'var(--glass)',
          border: `1px solid ${focus ? 'var(--stroke-strong)' : 'var(--stroke-soft)'}`,
          backdropFilter: 'var(--glass-blur-sm)',
          WebkitBackdropFilter: 'var(--glass-blur-sm)',
        }
      : {
          background: 'var(--bg-sunken)',
          border: `1px solid ${focus ? 'var(--info-stroke)' : 'var(--stroke)'}`,
        }),
    ...containerStyle,
  };

  const field = (
    <div style={wrap}>
      {icon && <span style={{ display: 'inline-flex', width: 16, height: 16, flex: 'none' }}>{icon}</span>}
      <input
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        style={{
          border: 'none',
          outline: 'none',
          background: 'transparent',
          color: 'var(--foreground)',
          fontFamily: 'inherit',
          fontSize: 13,
          width: '100%',
          ...style,
        }}
        {...rest}
      />
    </div>
  );

  if (!label) return field;
  return (
    <label style={{ display: 'block' }}>
      <span style={{ display: 'block', fontSize: 13, fontWeight: 'var(--fw-medium)', color: 'var(--muted-foreground)', marginBottom: 6 }}>{label}</span>
      {field}
    </label>
  );
}
