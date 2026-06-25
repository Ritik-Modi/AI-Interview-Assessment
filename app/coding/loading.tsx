import { Skeleton } from '@/app/src/components/ds/feedback/Skeleton'

export default function CodingLoading() {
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
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Skeleton width={80} height={28} variant="rect" />
          <Skeleton width={32} height={32} variant="circle" />
        </div>
      </nav>

      {/* Main layout: problem panel + editor */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'grid',
          gridTemplateColumns: '380px 1fr',
          height: 'calc(100vh - 61px)',
        }}
      >
        {/* Problem panel skeleton */}
        <div
          style={{
            borderRight: '1px solid var(--stroke-soft)',
            padding: 20,
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            overflow: 'hidden',
          }}
        >
          <Skeleton width="70%" height={20} variant="text" />
          <div style={{ display: 'flex', gap: 8 }}>
            <Skeleton width={60} height={22} variant="rect" borderRadius="var(--radius-full)" />
            <Skeleton width={80} height={22} variant="rect" borderRadius="var(--radius-full)" />
          </div>
          <Skeleton width="100%" height={12} variant="text" />
          <Skeleton width="100%" height={12} variant="text" />
          <Skeleton width="90%" height={12} variant="text" />
          <Skeleton width="60%" height={12} variant="text" />
          <div style={{ marginTop: 12 }}>
            <Skeleton width="40%" height={14} variant="text" />
            <div style={{ marginTop: 8 }}>
              <Skeleton
                width="100%"
                height={60}
                variant="rect"
                borderRadius="var(--radius-sm)"
              />
            </div>
          </div>
        </div>

        {/* Editor panel skeleton */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Editor toolbar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '8px 16px',
              borderBottom: '1px solid var(--stroke-soft)',
            }}
          >
            <Skeleton width={90} height={26} variant="rect" borderRadius="var(--radius-sm)" />
            <Skeleton width={70} height={26} variant="rect" borderRadius="var(--radius-sm)" />
            <div style={{ flex: 1 }} />
            <Skeleton width={60} height={28} variant="rect" />
          </div>

          {/* Editor area */}
          <div
            style={{
              flex: 1,
              background: 'var(--bg-sunken)',
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <Skeleton width={20} height={10} variant="text" />
                <Skeleton
                  width={`${30 + Math.random() * 50}%`}
                  height={10}
                  variant="text"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
