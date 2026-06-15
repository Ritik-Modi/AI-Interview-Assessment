import { auth } from '@clerk/nextjs/server'
import { UserButton } from '@clerk/nextjs'
import { Logo } from '@/app/src/components/ds/brand/Logo'

export default async function DashboardPage() {
  const { userId } = await auth()

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      {/* Dashboard nav */}
      <nav
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px 24px',
          borderBottom: '1px solid var(--stroke-soft)',
        }}
      >
        <Logo size={28} />
        <UserButton
          appearance={{
            elements: {
              avatarBox: { width: 34, height: 34 },
            },
          }}
        />
      </nav>

      {/* Dashboard content */}
      <main style={{ padding: '48px 24px', maxWidth: 900, margin: '0 auto' }}>
        <h1
          style={{
            fontSize: 'var(--fs-h1)',
            fontWeight: 'var(--fw-semibold)',
            color: 'var(--foreground)',
            marginBottom: 8,
          }}
        >
          Welcome back
        </h1>
        <p
          style={{
            fontSize: 'var(--fs-body)',
            color: 'var(--muted-foreground)',
            marginBottom: 32,
          }}
        >
          Ready for your next practice session?
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 14,
          }}
        >
          {[
            {
              icon: '🎙️',
              title: 'Start Interview',
              desc: 'Begin a new AI-powered mock interview',
            },
            {
              icon: '📋',
              title: 'Past Sessions',
              desc: 'Review feedback from previous interviews',
            },
            {
              icon: '📄',
              title: 'Upload Resume',
              desc: 'Tailor interviews to your experience',
            },
          ].map((item) => (
            <div
              key={item.title}
              style={{
                position: 'relative',
                overflow: 'hidden',
                background: 'var(--glass)',
                border: '1px solid var(--stroke-soft)',
                borderRadius: 'var(--radius)',
                backdropFilter: 'blur(20px) saturate(150%)',
                boxShadow: 'var(--shadow-glass)',
                padding: 22,
                cursor: 'pointer',
                transition: 'background 0.22s',
              }}
            >
              <div style={{ fontSize: 28, marginBottom: 12 }}>{item.icon}</div>
              <h3
                style={{
                  fontSize: 'var(--fs-h3)',
                  fontWeight: 'var(--fw-semibold)',
                  color: 'var(--foreground)',
                  marginBottom: 6,
                }}
              >
                {item.title}
              </h3>
              <p
                style={{
                  fontSize: 'var(--fs-sm)',
                  color: 'var(--muted-foreground)',
                  lineHeight: 'var(--lh-normal)',
                }}
              >
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </main>
    </div>
  )
}
