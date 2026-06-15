'use client';

import React from 'react';

/**
 * InterviewAI SegmentedTabs — inset glass control with a sliding active pill.
 * Used for the sign-in / create-account toggle and small view switches.
 */
export function SegmentedTabs({ tabs = [], value, onChange, style, ...rest }) {
  const active = value ?? tabs[0];
  return (
    <div
      style={{
        display: 'flex',
        gap: 3,
        padding: 3,
        background: 'var(--glass-2)',
        border: '1px solid var(--stroke-soft)',
        borderRadius: 'var(--radius-sm)',
        ...style,
      }}
      {...rest}
    >
      {tabs.map((t) => {
        const on = t === active;
        return (
          <button
            key={t}
            type="button"
            onClick={() => onChange && onChange(t)}
            style={{
              flex: 1,
              border: 'none',
              background: on ? 'var(--glass-3)' : 'transparent',
              boxShadow: on ? 'var(--inset-highlight)' : 'none',
              color: on ? 'var(--foreground)' : 'var(--muted-foreground)',
              fontFamily: 'var(--font-sans)',
              fontSize: 13,
              fontWeight: 'var(--fw-medium)',
              padding: '7px 10px',
              borderRadius: 4,
              cursor: 'pointer',
              transition: 'background var(--dur-fast), color var(--dur-fast)',
            }}
          >
            {t}
          </button>
        );
      })}
    </div>
  );
}
