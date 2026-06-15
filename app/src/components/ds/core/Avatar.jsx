import React from 'react';

/**
 * InterviewAI Avatar — circular initials chip on translucent glass.
 * Falls back to initials; pass src for an image.
 */
export function Avatar({ initials = '', src = null, size = 32, style, ...rest }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        borderRadius: '50%',
        background: src ? `center/cover no-repeat url(${src})` : 'rgba(255,255,255,.10)',
        border: '1px solid var(--stroke)',
        color: 'var(--foreground)',
        fontFamily: 'var(--font-sans)',
        fontWeight: 'var(--fw-semibold)',
        fontSize: Math.round(size * 0.4),
        flex: 'none',
        ...style,
      }}
      {...rest}
    >
      {!src && initials}
    </span>
  );
}
