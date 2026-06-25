import { Skeleton } from '@/app/src/components/ds/feedback/Skeleton'

export default function InterviewLoading() {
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Skeleton width={100} height={24} variant="rect" />
          <Skeleton width={80} height={14} variant="text" />
        </div>
        <Skeleton width={32} height={32} variant="circle" />
      </nav>

      {/* Content */}
      <main
        style={{
          position: 'relative',
          zIndex: 2,
          maxWidth: 1040,
          margin: '0 auto',
          padding: '36px 24px',
          display: 'grid',
          gridTemplateColumns: '1fr 340px',
          gap: 32,
          alignItems: 'start',
        }}
      >
        {/* Left column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <Skeleton width={240} height={26} variant="text" />
          <Skeleton width={300} height={14} variant="text" />

          <div
            style={{
              padding: '14px 18px',
              borderRadius: 'var(--radius)',
              border: '1px solid var(--stroke-soft)',
              background: 'var(--glass-2)',
            }}
          >
            <Skeleton width="70%" height={14} variant="text" />
          </div>

          {/* Feature list skeleton */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                <Skeleton width={32} height={32} variant="rect" borderRadius="var(--radius-sm)" />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <Skeleton width="50%" height={13} variant="text" />
                  <Skeleton width="85%" height={10} variant="text" />
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
            <Skeleton width={110} height={36} variant="rect" />
            <Skeleton width={160} height={36} variant="rect" />
          </div>
        </div>

        {/* Right column — card skeleton */}
        <div
          style={{
            background: 'var(--glass)',
            border: '1px solid var(--stroke-soft)',
            borderRadius: 'var(--radius)',
            overflow: 'hidden',
          }}
        >
          <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--stroke-soft)' }}>
            <Skeleton width={60} height={12} variant="text" />
          </div>
          <div style={{ padding: 20 }}>
            <Skeleton width="100%" height={140} variant="rect" borderRadius="var(--radius)" />
          </div>
          <div
            style={{
              padding: '10px 14px',
              borderTop: '1px solid var(--stroke-soft)',
              textAlign: 'center',
            }}
          >
            <Skeleton width={120} height={10} variant="text" style={{ margin: '0 auto' }} />
          </div>
        </div>
      </main>

      {/* Responsive */}
      <style>{`
        @media (max-width: 820px) {
          main { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  )
}
