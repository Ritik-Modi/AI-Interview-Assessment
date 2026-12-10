'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useUser, UserButton } from '@clerk/nextjs'
import { Logo } from '@/app/src/components/ds/brand/Logo'
import { Card } from '@/app/src/components/ds/core/Card'
import { Button } from '@/app/src/components/ds/core/Button'
import { StatCard } from '@/app/src/components/ds/data/StatCard'
import { ScoreBadge } from '@/app/src/components/ds/data/ScoreBadge'
import { Pill } from '@/app/src/components/ds/data/Pill'
import { Badge } from '@/app/src/components/ds/core/Badge'
import { ResumeUpload } from '@/app/src/components/resume/ResumeUpload'

/* ─── Icons (inline SVGs matching the design system) ─── */
const MicIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
    <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
    <path d="M12 18v4" />
  </svg>
)

const CodeIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m16 18 6-6-6-6M8 6l-6 6 6 6" />
  </svg>
)

const ClockIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <path d="M12 6v6l4 2" />
  </svg>
)

interface InterviewRow {
  id: string
  type: 'technical_screen' | 'coding'
  role: string
  status: 'in_progress' | 'completed' | 'abandoned'
  score: number | null
  started_at: string
  ended_at: string | null
  created_at: string
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function typeLabel(t: string): string {
  return t === 'coding' ? 'Coding' : 'Tech screen'
}

function typeIcon(t: string): string {
  return t === 'coding' ? 'code' : 'mic'
}

export default function DashboardPage() {
  const router = useRouter()
  const { user } = useUser()
  const firstName = user?.firstName || 'User'

  const [interviews, setInterviews] = useState<InterviewRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch('/api/interviews')
        if (res.ok) {
          const data = await res.json()
          setInterviews(data.interviews)
        }
      } catch {
        // silent — falls back to empty
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  const recentInterviews = interviews.slice(0, 5)
  const completedInterviews = interviews.filter((i) => i.status === 'completed')
  const scores = completedInterviews
    .map((i) => i.score)
    .filter((s): s is number => s !== null)
  const avgScore = scores.length > 0
    ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)
    : '—'
  const bestScore = scores.length > 0 ? Math.max(...scores).toString() : '—'

  const STATS = [
    { label: 'Total interviews', value: String(interviews.length), trend: `${completedInterviews.length} completed` },
    { label: 'Average score', value: avgScore, trend: `${scores.length} scored` },
    { label: 'Best score', value: bestScore, trend: scores.length > 0 ? 'out of 100' : '—' },
    { label: 'Credits left', value: '3', trend: 'Free plan' },
  ]

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', position: 'relative' }}>
      {/* Ambient page glow */}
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

      {/* ─── Top Nav ─── */}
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
        <Logo size={28} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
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
        </div>
      </nav>

      {/* ─── Main Content ─── */}
      <main
        style={{
          position: 'relative',
          zIndex: 2,
          maxWidth: 1040,
          margin: '0 auto',
          padding: '32px 24px',
        }}
      >
        {/* Page title */}
        <div style={{ marginBottom: 8, display: 'flex', alignItems: 'center', gap: 12 }}>
          <h1
            style={{
              fontSize: 'var(--fs-h1)',
              fontWeight: 'var(--fw-bold)',
              letterSpacing: 'var(--tracking-snug)',
              color: 'var(--foreground)',
            }}
          >
            AI-powered Mock Interviews
          </h1>
          <Badge tone="success" style={{ fontSize: 12, padding: '3px 10px' }}>New</Badge>
        </div>
        <p
          style={{
            fontSize: 'var(--fs-body)',
            color: 'var(--muted-foreground)',
            marginBottom: 24,
          }}
        >
          Ace your next job interview by practicing with AI-powered mock interviews.
        </p>

        {/* ─── Stats Grid ─── */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 'var(--space-4)',
            marginBottom: 'var(--space-5)',
          }}
        >
          {STATS.map((stat) => (
            <StatCard
              key={stat.label}
              label={stat.label}
              value={stat.value}
              trend={stat.trend}
            />
          ))}
        </div>

        {/* ─── Resume Upload ─── */}
        <Card padding={22} style={{ marginBottom: 'var(--space-5)' }}>
          <h3
            style={{
              fontSize: 'var(--fs-h3)',
              fontWeight: 'var(--fw-semibold)',
              color: 'var(--foreground)',
              marginBottom: 4,
            }}
          >
            Your resume
          </h3>
          <p
            style={{
              fontSize: 'var(--fs-sm)',
              color: 'var(--muted-foreground)',
              marginBottom: 16,
              lineHeight: 'var(--lh-normal)',
            }}
          >
            Upload your resume so the AI interviewer can personalize questions to your background.
          </p>
          <ResumeUpload />
        </Card>

        {/* ─── Session Types ─── */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 'var(--space-4)',
            marginBottom: 'var(--space-5)',
          }}
        >
          {/* Technical Screen */}
          <Card padding={22}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 'var(--radius)',
                background: 'var(--glass-3)',
                border: '1px solid var(--stroke-soft)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 16,
              }}
            >
              <MicIcon />
            </div>
            <h3
              style={{
                fontSize: 'var(--fs-h3)',
                fontWeight: 'var(--fw-semibold)',
                color: 'var(--foreground)',
                marginBottom: 6,
              }}
            >
              Technical screen
            </h3>
            <p
              style={{
                fontSize: 'var(--fs-sm)',
                color: 'var(--muted-foreground)',
                lineHeight: 'var(--lh-normal)',
                marginBottom: 12,
              }}
            >
              Voice-only Q&A on fundamentals, your background, and role fit — no coding required.
            </p>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                color: 'var(--muted-foreground)',
                marginBottom: 14,
              }}
            >
              <ClockIcon />
              <span>≈ 30 min · no coding</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
              <Pill>Software Engineer</Pill>
              <Pill>Frontend</Pill>
              <Pill>Backend</Pill>
              <Pill>AI Engineer</Pill>
            </div>
            <Button variant="glass" size="sm" onClick={() => router.push('/interview')}>
              Start session
            </Button>
          </Card>

          {/* Coding Interview */}
          <Card padding={22}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 'var(--radius)',
                background: 'var(--glass-3)',
                border: '1px solid var(--stroke-soft)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 16,
              }}
            >
              <CodeIcon />
            </div>
            <h3
              style={{
                fontSize: 'var(--fs-h3)',
                fontWeight: 'var(--fw-semibold)',
                color: 'var(--foreground)',
                marginBottom: 6,
              }}
            >
              Coding interview
            </h3>
            <p
              style={{
                fontSize: 'var(--fs-sm)',
                color: 'var(--muted-foreground)',
                lineHeight: 'var(--lh-normal)',
                marginBottom: 12,
              }}
            >
              Live problem-solving with voice hints and a split-screen editor that scores your approach.
            </p>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                color: 'var(--muted-foreground)',
                marginBottom: 14,
              }}
            >
              <ClockIcon />
              <span>≈ 45 min · 1–2 problems</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
              <Pill>Frontend</Pill>
              <Pill>Backend</Pill>
              <Pill>Full-Stack</Pill>
            </div>
            <Button variant="glass" size="sm" onClick={() => router.push('/coding')}>
              Start session
            </Button>
          </Card>
        </div>

        {/* ─── Recent Interviews Table ─── */}
        <Card padding={0}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px 20px 14px',
            }}
          >
            <div>
              <div
                style={{
                  fontWeight: 'var(--fw-semibold)',
                  fontSize: 'var(--fs-h3)',
                  color: 'var(--foreground)',
                }}
              >
                Recent interviews
              </div>
              <div
                style={{
                  fontSize: 'var(--fs-sm)',
                  color: 'var(--muted-foreground)',
                  marginTop: 2,
                }}
              >
                {loading ? 'Loading…' : `Your last ${recentInterviews.length} session${recentInterviews.length !== 1 ? 's' : ''}`}
              </div>
            </div>
            <Button variant="ghost" size="sm" onClick={() => router.push('/history')}>
              View all
            </Button>
          </div>

          {/* Table */}
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: 'var(--fs-body)',
              }}
            >
              <thead>
                <tr>
                  {['Type', 'Role', 'Date', 'Score', ''].map((col) => (
                    <th
                      key={col}
                      style={{
                        textAlign: 'left',
                        fontWeight: 'var(--fw-medium)',
                        color: 'var(--muted-foreground)',
                        padding: '10px 20px',
                        borderBottom: '1px solid var(--stroke-soft)',
                        fontSize: 'var(--fs-xs)',
                      }}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={5} style={{ padding: '24px 20px', textAlign: 'center', color: 'var(--muted-foreground)' }}>
                      Loading…
                    </td>
                  </tr>
                ) : recentInterviews.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: '24px 20px', textAlign: 'center', color: 'var(--muted-foreground)' }}>
                      No interviews yet. Start one above!
                    </td>
                  </tr>
                ) : (
                  recentInterviews.map((row, i) => (
                    <tr
                      key={row.id}
                      style={{ transition: 'background var(--dur-fast)' }}
                      onMouseEnter={(e) =>
                        (e.currentTarget.style.background = 'var(--glass-2)')
                      }
                      onMouseLeave={(e) =>
                        (e.currentTarget.style.background = 'transparent')
                      }
                    >
                      <td style={{ padding: '12px 20px', borderBottom: i < recentInterviews.length - 1 ? '1px solid var(--stroke-soft)' : 'none' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 'var(--fw-medium)' }}>
                          <span
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: 7,
                              background: 'var(--glass-3)',
                              border: '1px solid var(--stroke-soft)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            {typeIcon(row.type) === 'code' ? <CodeIcon /> : <MicIcon />}
                          </span>
                          {typeLabel(row.type)}
                        </div>
                      </td>
                      <td style={{ padding: '12px 20px', color: 'var(--muted-foreground)', borderBottom: i < recentInterviews.length - 1 ? '1px solid var(--stroke-soft)' : 'none' }}>
                        {row.role}
                      </td>
                      <td style={{ padding: '12px 20px', color: 'var(--muted-foreground)', borderBottom: i < recentInterviews.length - 1 ? '1px solid var(--stroke-soft)' : 'none' }}>
                        {formatDate(row.created_at)}
                      </td>
                      <td style={{ padding: '12px 20px', borderBottom: i < recentInterviews.length - 1 ? '1px solid var(--stroke-soft)' : 'none' }}>
                        {row.score !== null ? (
                          <ScoreBadge score={row.score} />
                        ) : (
                          <span style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>
                            {row.status === 'in_progress' ? 'In progress' : '—'}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '12px 20px', textAlign: 'right', borderBottom: i < recentInterviews.length - 1 ? '1px solid var(--stroke-soft)' : 'none' }}>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (row.status === 'completed') {
                              router.push(`/interview/${row.id}/feedback`)
                            }
                          }}
                          disabled={row.status !== 'completed'}
                        >
                          {row.status === 'completed' ? 'View feedback' : 'View'}
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </main>
    </div>
  )
}
