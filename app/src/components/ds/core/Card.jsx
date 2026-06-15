'use client';

import React from 'react';

/**
 * InterviewAI Card — the signature dark-glass surface.
 * Translucent fill, soft white hairline, blur+saturate, glass shadow,
 * a diagonal sheen + top inset highlight via an overlay layer.
 * Content is automatically lifted above the sheen.
 */
export function Card({
  children,
  padding = 18,
  interactive = false,
  as: Tag = 'div',
  style,
  ...rest
}) {
  const [hover, setHover] = React.useState(false);

  return (
    <Tag
      onMouseEnter={interactive ? () => setHover(true) : undefined}
      onMouseLeave={interactive ? () => setHover(false) : undefined}
      style={{
        position: 'relative',
        overflow: 'hidden',
        background: interactive && hover ? 'var(--glass-hover)' : 'var(--glass)',
        border: '1px solid var(--stroke-soft)',
        borderRadius: 'var(--radius)',
        backdropFilter: 'var(--glass-blur)',
        WebkitBackdropFilter: 'var(--glass-blur)',
        boxShadow: 'var(--shadow-glass)',
        transition: 'background var(--dur-base)',
        ...style,
      }}
      {...rest}
    >
      {/* sheen + top highlight */}
      <span
        aria-hidden="true"
        style={{
          content: '""',
          position: 'absolute',
          inset: 0,
          borderRadius: 'inherit',
          pointerEvents: 'none',
          background: 'var(--glass-sheen)',
          boxShadow: 'var(--inset-highlight)',
        }}
      />
      <div style={{ position: 'relative', zIndex: 1, padding }}>{children}</div>
    </Tag>
  );
}
