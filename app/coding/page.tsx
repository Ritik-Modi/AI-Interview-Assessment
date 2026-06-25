'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useUser, UserButton } from '@clerk/nextjs'
import { Logo } from '@/app/src/components/ds/brand/Logo'
import { Card } from '@/app/src/components/ds/core/Card'
import { Button } from '@/app/src/components/ds/core/Button'

/* ─── Icons ─── */
const ClockIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <path d="M12 6v6l4 2" />
  </svg>
)

const AIIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="8" r="4" />
    <path d="M6 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
  </svg>
)

const CodeIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m16 18 6-6-6-6M8 6l-6 6 6 6" />
  </svg>
)

const FeedbackIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M9 12h6M9 16h6M9 8h6" />
  </svg>
)

export default function CodingInterviewPage() {
  const router = useRouter()
  const { user } = useUser()
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium')
  const [useResume, setUseResume] = useState(true)
  const [starting, setStarting] = useState(false)

  async function handleStart() {
    setStarting(true)
    try {
      const res = await fetch('/api/interviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'coding', role: 'swe' }),
      })
      if (!res.ok) throw new Error('Failed to create interview')
      const { interview } = await res.json()
      const params = new URLSearchParams({ difficulty, role: 'swe', interviewId: interview.id })
      if (useResume) params.set('useResume', '1')
      router.push(`/coding/session?${params.toString()}`)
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
            Coding interview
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
          gridTemplateColumns: '1fr 380px',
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
            Coding Interview
          </h1>
          <p
            style={{
              fontSize: 'var(--fs-body)',
              color: 'var(--muted-foreground)',
              marginBottom: 24,
            }}
          >
            Practice with AI-powered interviews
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
              textAlign: 'center',
            }}
          >
            You have <strong>1 mock interview</strong> available
          </div>

          {/* Feature list */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              <span style={{ flexShrink: 0, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted-foreground)' }}>
                <ClockIcon />
              </span>
              <div>
                <div style={{ fontSize: 14, fontWeight: 'var(--fw-semibold)', color: 'var(--foreground)', marginBottom: 3 }}>
                  60-minute coding interview
                </div>
                <div style={{ fontSize: 13, color: 'var(--muted-foreground)', lineHeight: 1.5 }}>
                  Solve algorithmic and data structure problems designed to test your problem-solving skills
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              <span style={{ flexShrink: 0, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted-foreground)' }}>
                <AIIcon />
              </span>
              <div>
                <div style={{ fontSize: 14, fontWeight: 'var(--fw-semibold)', color: 'var(--foreground)', marginBottom: 3 }}>
                  AI Interviewer
                </div>
                <div style={{ fontSize: 13, color: 'var(--muted-foreground)', lineHeight: 1.5 }}>
                  The AI Interviewer will pose challenging and dynamic questions, just like in a real interview
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              <span style={{ flexShrink: 0, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted-foreground)' }}>
                <CodeIcon />
              </span>
              <div>
                <div style={{ fontSize: 14, fontWeight: 'var(--fw-semibold)', color: 'var(--foreground)', marginBottom: 3 }}>
                  Real interview questions
                </div>
                <div style={{ fontSize: 13, color: 'var(--muted-foreground)', lineHeight: 1.5 }}>
                  Get questions on topics like arrays, strings, linked lists, trees, and graphs
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              <span style={{ flexShrink: 0, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted-foreground)' }}>
                <FeedbackIcon />
              </span>
              <div>
                <div style={{ fontSize: 14, fontWeight: 'var(--fw-semibold)', color: 'var(--foreground)', marginBottom: 3 }}>
                  Personalized feedback
                </div>
                <div style={{ fontSize: 13, color: 'var(--muted-foreground)', lineHeight: 1.5 }}>
                  Get detailed feedback on your performance so you can ace your next job interview
                </div>
              </div>
            </div>
          </div>

          {/* Difficulty selector */}
          <div style={{ marginTop: 32, marginBottom: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 'var(--fw-semibold)', color: 'var(--foreground)', marginBottom: 10 }}>
              Difficulty
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {(['easy', 'medium', 'hard'] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => setDifficulty(d)}
                  style={{
                    padding: '6px 16px',
                    borderRadius: 'var(--radius-full)',
                    border: difficulty === d ? '1.5px solid var(--info)' : '1px solid var(--stroke-soft)',
                    background: difficulty === d ? 'rgba(59, 130, 246, 0.1)' : 'transparent',
                    color: difficulty === d ? 'var(--info)' : 'var(--muted-foreground)',
                    fontSize: 13,
                    fontWeight: 'var(--fw-medium)',
                    cursor: 'pointer',
                    textTransform: 'capitalize',
                  }}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          {/* Resume-based toggle */}
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--muted-foreground)', cursor: 'pointer', marginBottom: 24 }}>
            <input
              type="checkbox"
              checked={useResume}
              onChange={(e) => setUseResume(e.target.checked)}
              style={{ accentColor: 'var(--info)' }}
            />
            Tailor problems to my resume
          </label>

          {/* Action buttons */}
          <div style={{ display: 'flex', gap: 12 }}>
            <Button
              variant="primary"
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

        {/* Right Column — Code Editor Preview */}
        <Card padding={0} style={{ overflow: 'hidden' }}>
          {/* Mock editor header */}
          <div
            style={{
              padding: '10px 14px',
              borderBottom: '1px solid var(--stroke-soft)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#f87171' }} />
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#fbbf24' }} />
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#34d399' }} />
            <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--muted-foreground)' }}>solution.py</span>
          </div>

          {/* Mock code area */}
          <div
            style={{
              padding: '16px 14px',
              fontFamily: 'var(--font-mono)',
              fontSize: 12,
              lineHeight: 1.7,
              color: 'var(--muted-foreground)',
              minHeight: 220,
              background: 'var(--glass-2)',
            }}
          >
            <div><span style={{ color: 'var(--info)' }}>def</span> <span style={{ color: 'var(--foreground)' }}>two_sum</span>(nums, target):</div>
            <div style={{ paddingLeft: 16 }}><span style={{ color: 'var(--info)' }}>seen</span> = {'{}'}</div>
            <div style={{ paddingLeft: 16 }}><span style={{ color: 'var(--info)' }}>for</span> i, num <span style={{ color: 'var(--info)' }}>in</span> enumerate(nums):</div>
            <div style={{ paddingLeft: 32 }}>complement = target - num</div>
            <div style={{ paddingLeft: 32 }}><span style={{ color: 'var(--info)' }}>if</span> complement <span style={{ color: 'var(--info)' }}>in</span> seen:</div>
            <div style={{ paddingLeft: 48 }}><span style={{ color: 'var(--info)' }}>return</span> [seen[complement], i]</div>
            <div style={{ paddingLeft: 32 }}>seen[num] = i</div>
            <div style={{ paddingLeft: 16 }}><span style={{ color: 'var(--info)' }}>return</span> []</div>
          </div>

          {/* Footer with Run / Submit */}
          <div
            style={{
              padding: '10px 14px',
              borderTop: '1px solid var(--stroke-soft)',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 8,
            }}
          >
            <Button variant="ghost" size="sm">
              Run
            </Button>
            <Button variant="primary" size="sm">
              Submit
            </Button>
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
