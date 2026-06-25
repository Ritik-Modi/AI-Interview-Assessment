'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useUser, UserButton } from '@clerk/nextjs'
import { Logo } from '@/app/src/components/ds/brand/Logo'
import { Card } from '@/app/src/components/ds/core/Card'
import { Button } from '@/app/src/components/ds/core/Button'

/* ─── Icons ─── */
const ClockIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <path d="M12 6v6l4 2" />
  </svg>
)

const PersonalizeIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M9 12h6M12 9v6" />
  </svg>
)

const MicIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
    <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
    <path d="M12 18v4" />
  </svg>
)

const ChatIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </svg>
)

const CheckIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 6L9 17l-5-5" />
  </svg>
)

const UserIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="8" r="4" />
    <path d="M6 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
  </svg>
)

const MicLargeIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
    <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
    <path d="M12 18v4" />
  </svg>
)

const VideoIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="5" width="14" height="14" rx="2" />
    <path d="m22 7-4 3v4l4 3V7z" />
  </svg>
)

/* ─── Feature list items ─── */
const FEATURES = [
  {
    icon: <PersonalizeIcon />,
    title: 'Personalized interviews for your job hunt',
    desc: 'Practice with pre-built interviewers for popular roles or create a custom interview by sharing a job description.',
  },
  {
    icon: <MicIcon />,
    title: 'A realistic, voice-based interview',
    desc: 'Build confidence by speaking naturally with an AI recruiter as you would in a real recruiter call.',
  },
  {
    icon: <ChatIcon />,
    title: 'Work on behavioral & technical questions that matter',
    desc: 'Refine how you tell stories about your experiences and demonstrate technical thinking in a way interviewers expect.',
  },
  {
    icon: <CheckIcon />,
    title: 'Improve with clear, actionable feedback',
    desc: 'Build an action plan to improve with specific feedback on your clarity, confidence, and technical skills.',
  },
]

export default function TechnicalScreenPage() {
  const router = useRouter()
  const { user } = useUser()
  const [starting, setStarting] = useState(false)

  async function handleStart() {
    setStarting(true)
    try {
      const res = await fetch('/api/interviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'technical_screen', role: 'swe' }),
      })
      if (!res.ok) throw new Error('Failed to create interview')
      const { interview } = await res.json()
      router.push(
        `/interview/session?type=technical_screen&role=swe&interviewId=${interview.id}`,
      )
    } catch {
      setStarting(false)
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', position: 'relative' }}>
      {/* Ambient glow */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          background: 'var(--page-glow)',
        }}
      />

      {/* ─── Top Nav with breadcrumb ─── */}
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
          <Logo size={24} showWord={true} />
          <span style={{ color: 'var(--muted-foreground)', fontSize: 13 }}>›</span>
          <span
            style={{ fontSize: 13, color: 'var(--muted-foreground)', cursor: 'pointer' }}
            onClick={() => router.push('/dashboard')}
          >
            Dashboard
          </span>
          <span style={{ color: 'var(--muted-foreground)', fontSize: 13 }}>›</span>
          <span style={{ fontSize: 13, fontWeight: 'var(--fw-semibold)', color: 'var(--foreground)' }}>
            Technical screen
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <UserButton
            appearance={{
              elements: { avatarBox: { width: 32, height: 32 } },
            }}
          />
          <div style={{ lineHeight: 1.3 }}>
            <div style={{ fontSize: 13, fontWeight: 'var(--fw-medium)', color: 'var(--foreground)' }}>
              {user?.fullName || 'Ritik Modi'}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--muted-foreground)' }}>Free plan</div>
          </div>
        </div>
      </nav>

      {/* ─── Main Content ─── */}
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
        {/* Left Column */}
        <div>
          <h1
            style={{
              fontSize: 'var(--fs-h1)',
              fontWeight: 'var(--fw-bold)',
              letterSpacing: 'var(--tracking-snug)',
              color: 'var(--foreground)',
              marginBottom: 6,
            }}
          >
            Technical Screen
          </h1>
          <p
            style={{
              fontSize: 'var(--fs-body)',
              color: 'var(--muted-foreground)',
              marginBottom: 24,
            }}
          >
            Practice with AI-powered voice interviews
          </p>

          {/* Credits notice */}
          <div
            style={{
              padding: '14px 18px',
              borderRadius: 'var(--radius)',
              border: '1px solid var(--stroke-soft)',
              background: 'var(--glass-2)',
              fontSize: 14,
              color: 'var(--foreground)',
              marginBottom: 32,
            }}
          >
            You have <strong>1 mock interview</strong> available
          </div>

          {/* Feature list */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            {FEATURES.map((f, i) => (
              <div key={i} style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                <span
                  style={{
                    flexShrink: 0,
                    width: 32,
                    height: 32,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--muted-foreground)',
                  }}
                >
                  {f.icon}
                </span>
                <div>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 'var(--fw-semibold)',
                      color: 'var(--foreground)',
                      marginBottom: 3,
                    }}
                  >
                    {f.title}
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      color: 'var(--muted-foreground)',
                      lineHeight: 1.5,
                    }}
                  >
                    {f.desc}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Action buttons */}
          <div style={{ display: 'flex', gap: 12, marginTop: 32 }}>
            <Button
              variant="glass"
              size="md"
              disabled={starting}
              onClick={handleStart}
            >
              {starting ? 'Starting…' : 'Start session'}
            </Button>
            <Button variant="ghost" size="md" onClick={() => router.push('/dashboard')}>
              View Previous Interviews
            </Button>
          </div>
        </div>

        {/* Right Column — Preview Card */}
        <Card padding={0} style={{ overflow: 'hidden' }}>
          {/* Timer bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 14px',
              borderBottom: '1px solid var(--stroke-soft)',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                color: 'var(--muted-foreground)',
              }}
            >
              <ClockIcon />
              30:00
            </span>
            {/* Toggle indicator */}
            <span
              style={{
                width: 36,
                height: 20,
                borderRadius: 10,
                background: 'var(--success)',
                position: 'relative',
                display: 'inline-block',
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  top: 3,
                  right: 3,
                  width: 14,
                  height: 14,
                  borderRadius: '50%',
                  background: '#fff',
                }}
              />
            </span>
          </div>

          {/* Preview illustration */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 10,
              padding: '20px 14px',
            }}
          >
            {/* Candidate side */}
            <div
              style={{
                background: 'var(--glass-3)',
                borderRadius: 'var(--radius)',
                padding: '24px 16px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
              }}
            >
              <span style={{ color: 'var(--muted-foreground)' }}>
                <UserIcon />
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: 'var(--glass-2)',
                    border: '1px solid var(--stroke-soft)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--muted-foreground)',
                    fontSize: 12,
                  }}
                >
                  <MicLargeIcon />
                </span>
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: 'var(--glass-2)',
                    border: '1px solid var(--stroke-soft)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--muted-foreground)',
                    fontSize: 12,
                  }}
                >
                  <VideoIcon />
                </span>
              </div>
            </div>

            {/* AI Interviewer side */}
            <div
              style={{
                background: 'linear-gradient(135deg, #1a3a5c 0%, #0f2940 100%)',
                borderRadius: 'var(--radius)',
                padding: '20px 16px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                border: '1px solid rgba(59,130,246,0.3)',
              }}
            >
              <span
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, #2f6fde, #3ad0e0)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                  fontSize: 16,
                  boxShadow: '0 4px 20px rgba(47,111,222,0.5)',
                }}
              >
                🎙
              </span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 'var(--fw-semibold)',
                  color: '#3ad0e0',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                }}
              >
                Listening...
              </span>
            </div>
          </div>

          {/* Footer label */}
          <div
            style={{
              padding: '10px 14px',
              borderTop: '1px solid var(--stroke-soft)',
              textAlign: 'center',
              fontSize: 11.5,
              color: 'var(--muted-foreground)',
            }}
          >
            AI interviewer · voice-based
          </div>
        </Card>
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
