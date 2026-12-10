'use client';

import Link from 'next/link';
import { Show, UserButton } from '@clerk/nextjs';
import { Logo } from '@/app/src/components/ds/brand/Logo';
import { Button } from '@/app/src/components/ds/core/Button';
import { Card } from '@/app/src/components/ds/core/Card';
import { Orb } from '@/app/src/components/ds/feedback/Orb';
import { BRAND_NAME } from '@/lib/brand';

const features = [
  {
    icon: '🎙️',
    title: 'Voice-First Interviews',
    description:
      'Real-time AI interviewer with natural voice interaction. No typing — just talk through your solution.',
  },
  {
    icon: '💻',
    title: 'Live Code Editor',
    description:
      'Full Monaco editor with 50+ languages. Write, run, and debug code while the AI observes your approach.',
  },
  {
    icon: '🧠',
    title: 'Adaptive Questions',
    description:
      'AI tailors follow-ups based on your resume and responses. Every interview is uniquely yours.',
  },
  {
    icon: '📊',
    title: 'Instant Feedback',
    description:
      'Detailed scoring across communication, problem-solving, and code quality — delivered in seconds.',
  },
];

export default function Home() {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg)',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Ambient page glow */}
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

      {/* Nav */}
      <nav
        style={{
          position: 'relative',
          zIndex: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '20px 32px',
          maxWidth: 1200,
          margin: '0 auto',
        }}
      >
        <Logo size={32} />
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Show when="signed-in">
            <a href="/dashboard">
              <Button variant="glass" style={{ fontSize: 13.5 }}>
                Dashboard
              </Button>
            </a>
            <UserButton
              appearance={{
                elements: {
                  avatarBox: { width: 32, height: 32 },
                },
              }}
            />
          </Show>
          <Show when="signed-out">
            <Link href="/sign-in">
              <Button variant="ghost" style={{ fontSize: 13.5 }}>
                Sign In
              </Button>
            </Link>
            <Link href="/sign-up">
              <Button variant="primary" style={{ fontSize: 13.5 }}>
                Get Started
              </Button>
            </Link>
          </Show>
        </div>
      </nav>

      {/* Hero */}
      <section
        style={{
          position: 'relative',
          zIndex: 5,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          padding: '80px 24px 60px',
          maxWidth: 800,
          margin: '0 auto',
        }}
      >
        {/* Orb as hero visual */}
        <div style={{ marginBottom: 40 }}>
          <Orb size={160} active={true} />
        </div>

        <h1
          style={{
            fontFamily: 'var(--font-sans)',
            fontSize: 'var(--fs-hero)',
            fontWeight: 'var(--fw-bold)',
            lineHeight: 'var(--lh-tight)',
            letterSpacing: 'var(--tracking-tight)',
            color: 'var(--foreground)',
            marginBottom: 18,
          }}
        >
          Ace Your Next Interview{' '}
          <span
            style={{
              background: 'var(--accent-gradient)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
            }}
          >
            with AI
          </span>
        </h1>

        <p
          style={{
            fontSize: 'var(--fs-body)',
            lineHeight: 'var(--lh-relaxed)',
            color: 'var(--muted-foreground)',
            maxWidth: 520,
            marginBottom: 36,
          }}
        >
          Practice real technical interviews with an AI that listens, adapts, and
          gives you actionable feedback — all through natural voice conversation
          and a live code editor.
        </p>

        <div style={{ display: 'flex', gap: 12 }}>
          <Button variant="primary" size="md">
            Start Practicing Free
          </Button>
          <Button variant="glass" size="md">
            See How It Works
          </Button>
        </div>
      </section>

      {/* Features */}
      <section
        style={{
          position: 'relative',
          zIndex: 5,
          maxWidth: 1000,
          margin: '0 auto',
          padding: '60px 24px 80px',
        }}
      >
        <h2
          style={{
            textAlign: 'center',
            fontSize: 'var(--fs-h1)',
            fontWeight: 'var(--fw-semibold)',
            color: 'var(--foreground)',
            marginBottom: 40,
            letterSpacing: 'var(--tracking-snug)',
          }}
        >
          Everything you need to prepare
        </h2>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 'var(--space-4)',
          }}
        >
          {features.map((f) => (
            <Card key={f.title} interactive padding={22}>
              <div style={{ fontSize: 28, marginBottom: 12 }}>{f.icon}</div>
              <h3
                style={{
                  fontSize: 'var(--fs-h3)',
                  fontWeight: 'var(--fw-semibold)',
                  color: 'var(--foreground)',
                  marginBottom: 8,
                }}
              >
                {f.title}
              </h3>
              <p
                style={{
                  fontSize: 'var(--fs-sm)',
                  lineHeight: 'var(--lh-normal)',
                  color: 'var(--muted-foreground)',
                }}
              >
                {f.description}
              </p>
            </Card>
          ))}
        </div>
      </section>

      {/* Social proof / stats */}
      <section
        style={{
          position: 'relative',
          zIndex: 5,
          maxWidth: 700,
          margin: '0 auto',
          padding: '20px 24px 80px',
        }}
      >
        <Card padding={32} style={{ textAlign: 'center' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              gap: 48,
              flexWrap: 'wrap',
            }}
          >
            {[
              { value: '10K+', label: 'Mock Interviews' },
              { value: '95%', label: 'Improved Confidence' },
              { value: '4.9', label: 'Avg. Rating' },
            ].map((stat) => (
              <div key={stat.label}>
                <div
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 'var(--fs-display)',
                    fontWeight: 'var(--fw-bold)',
                    color: 'var(--foreground)',
                    letterSpacing: 'var(--tracking-tight)',
                  }}
                >
                  {stat.value}
                </div>
                <div
                  style={{
                    fontSize: 'var(--fs-xs)',
                    color: 'var(--muted-foreground)',
                    marginTop: 4,
                  }}
                >
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </section>

      {/* CTA */}
      <section
        style={{
          position: 'relative',
          zIndex: 5,
          textAlign: 'center',
          padding: '0 24px 100px',
        }}
      >
        <h2
          style={{
            fontSize: 'var(--fs-h1)',
            fontWeight: 'var(--fw-semibold)',
            color: 'var(--foreground)',
            marginBottom: 14,
          }}
        >
          Ready to level up?
        </h2>
        <p
          style={{
            fontSize: 'var(--fs-body)',
            color: 'var(--muted-foreground)',
            marginBottom: 28,
          }}
        >
          Start your first AI mock interview in under 2 minutes.
        </p>
        <Button variant="primary">Get Started — It&apos;s Free</Button>
      </section>

      {/* Footer */}
      <footer
        style={{
          position: 'relative',
          zIndex: 5,
          borderTop: '1px solid var(--stroke-soft)',
          padding: '24px 32px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          maxWidth: 1200,
          margin: '0 auto',
          fontSize: 'var(--fs-xs)',
          color: 'var(--subtle-foreground)',
        }}
      >
        <Logo size={22} showWord={false} />
        <span>© 2025 {BRAND_NAME}. All rights reserved.</span>
      </footer>
    </div>
  );
}
