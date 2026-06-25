'use client'

import React from 'react'

/**
 * InterviewAI Skeleton — animated shimmer placeholder.
 * Matches the dark-glass aesthetic with a subtle pulse animation.
 * Variants: text, circle, rect (default).
 */
export function Skeleton({
  width,
  height = 16,
  variant = 'rect',
  borderRadius,
  style,
  ...rest
}: {
  width?: number | string
  height?: number | string
  variant?: 'rect' | 'text' | 'circle'
  borderRadius?: number | string
  style?: React.CSSProperties
  [key: string]: unknown
}) {
  const resolvedRadius =
    borderRadius ??
    (variant === 'circle'
      ? '50%'
      : variant === 'text'
        ? 'var(--radius-sm)'
        : 'var(--radius)')

  const resolvedWidth =
    width ?? (variant === 'circle' ? height : '100%')

  return (
    <>
      <span
        aria-hidden="true"
        style={{
          display: 'block',
          width: resolvedWidth,
          height,
          borderRadius: resolvedRadius,
          background: 'var(--glass)',
          animation: 'skeleton-pulse 1.8s ease-in-out infinite',
          ...style,
        }}
        {...rest}
      />
      <style>{`
        @keyframes skeleton-pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
      `}</style>
    </>
  )
}

/**
 * Pre-composed skeleton for a typical card with title + lines of text.
 */
export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div
      style={{
        position: 'relative',
        overflow: 'hidden',
        background: 'var(--glass)',
        border: '1px solid var(--stroke-soft)',
        borderRadius: 'var(--radius)',
        backdropFilter: 'var(--glass-blur)',
        WebkitBackdropFilter: 'var(--glass-blur)',
        boxShadow: 'var(--shadow-glass)',
        padding: 18,
        display: 'flex',
        flexDirection: 'column' as const,
        gap: 12,
      }}
    >
      <Skeleton width="60%" height={14} variant="text" />
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton
          key={i}
          width={i === lines - 1 ? '40%' : '100%'}
          height={10}
          variant="text"
        />
      ))}
    </div>
  )
}

/**
 * Pre-composed skeleton for a stat card row.
 */
export function SkeletonStatRow({ count = 4 }: { count?: number }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${count}, 1fr)`,
        gap: 'var(--space-4)',
      }}
    >
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          style={{
            background: 'var(--glass)',
            border: '1px solid var(--stroke-soft)',
            borderRadius: 'var(--radius)',
            padding: 18,
            display: 'flex',
            flexDirection: 'column' as const,
            gap: 10,
          }}
        >
          <Skeleton width="50%" height={10} variant="text" />
          <Skeleton width="30%" height={22} variant="text" />
          <Skeleton width="60%" height={9} variant="text" />
        </div>
      ))}
    </div>
  )
}
