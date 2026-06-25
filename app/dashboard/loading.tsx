import { Skeleton, SkeletonCard, SkeletonStatRow } from '@/app/src/components/ds/feedback/Skeleton'

export default function DashboardLoading() {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', position: 'relative' }}>
      {/* Ambient glow */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          background: 'var(--page-glow)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />

      {/* Nav skeleton */}
      <nav
        style={{
          position: 'relative',
          zIndex: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '14px 24px',
          borderBottom: '1px solid var(--stroke-soft)',
        }}
      >
        <Skeleton width={100} height={24} variant="rect" />
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Skeleton width={80} height={32} variant="rect" />
          <Skeleton width={32} height={32} variant="circle" />
        </div>
      </nav>

      {/* Content skeleton */}
      <main
        style={{
          position: 'relative',
          zIndex: 2,
          maxWidth: 1000,
          margin: '0 auto',
          padding: '32px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: 28,
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton width={200} height={24} variant="text" />
          <Skeleton width={300} height={14} variant="text" />
        </div>

        {/* Stat cards row */}
        <SkeletonStatRow count={4} />

        {/* Recent interviews */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Skeleton width={160} height={16} variant="text" />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </div>
      </main>
    </div>
  )
}
