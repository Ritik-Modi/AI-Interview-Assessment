'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useUser, UserButton } from '@clerk/nextjs'
import { Logo } from '@/app/src/components/ds/brand/Logo'
import { Card } from '@/app/src/components/ds/core/Card'
import { Button } from '@/app/src/components/ds/core/Button'
import { Badge } from '@/app/src/components/ds/core/Badge'
import { Pill } from '@/app/src/components/ds/data/Pill'
import { StatCard } from '@/app/src/components/ds/data/StatCard'

/* ─── Icons ─── */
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

/* ─── Types ─── */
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

type TypeFilter = 'all' | 'technical_screen' | 'coding'
type StatusFilter = 'all' | 'completed' | 'in_progress' | 'abandoned'

/* ─── Helpers ─── */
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

function scoreTone(score: number): 'success' | 'warning' | 'danger' {
  return score >= 75 ? 'success' : score >= 50 ? 'warning' : 'danger'
}

function statusTone(status: string): 'success' | 'info' | 'neutral' {
  if (status === 'completed') return 'success'
  if (status === 'in_progress') return 'info'
  return 'neutral'
}

function statusLabel(status: string): string {
  if (status === 'completed') return 'Completed'
  if (status === 'in_progress') return 'In progress'
  return 'Abandoned'
}

/* ─── Score trend chart (chronological bar chart of completed scores) ─── */
function ScoreTrendChart({ points }: { points: { date: string; score: number }[] }) {
  if (points.length === 0) {
    return (
      <div
        style={{
          height: 160,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--muted-foreground)',
          fontSize: 'var(--fs-sm)',
        }}
      >
        No scored interviews yet — complete an interview to see your trend.
      </div>
    )
  }

  const chartH = 160
  const barGap = 10
  const maxBarW = 56
  const n = points.length

  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: barGap, height: chartH, paddingTop: 8 }}>
      {points.map((p, i) => {
        const h = Math.max(4, (p.score / 100) * (chartH - 28))
        const tone = scoreTone(p.score)
        const color = `var(--${tone})`
        return (
          <div
            key={i}
            title={`${formatDate(p.date)} · ${p.score}/100`}
            style={{
              flex: `1 1 0`,
              maxWidth: maxBarW,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 'var(--fw-semibold)', color }}>{p.score}</span>
            <div
              style={{
                width: '100%',
                height: h,
                borderRadius: 'var(--radius-sm, 6px) var(--radius-sm, 6px) 0 0',
                background: `var(--${tone}-bg)`,
                border: `1px solid var(--${tone}-stroke)`,
                borderBottom: 'none',
                transition: 'height var(--dur-slow, 0.6s) ease-out',
              }}
            />
            <span style={{ fontSize: 10, color: 'var(--muted-foreground)', whiteSpace: 'nowrap' }}>
              {n <= 12 ? formatDate(p.date).replace(/, \d{4}$/, '') : ''}
            </span>
          </div>
        )
      })}
    </div>
  )
}

export default function HistoryPage() {
  const router = useRouter()
  const { user } = useUser()

  const [interviews, setInterviews] = useState<InterviewRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch('/api/interviews')
        if (!res.ok) throw new Error('Failed to load interviews')
        const data = await res.json()
        setInterviews(data.interviews ?? [])
      } catch {
        setError(true)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  const filtered = useMemo(() => {
    return interviews.filter((i) => {
      if (typeFilter !== 'all' && i.type !== typeFilter) return false
      if (statusFilter !== 'all' && i.status !== statusFilter) return false
      return true
    })
  }, [interviews, typeFilter, statusFilter])

  /* Analytics computed over the filtered set */
  const analytics = useMemo(() => {
    const completed = filtered.filter((i) => i.status === 'completed')
    const scores = completed
      .map((i) => i.score)
      .filter((s): s is number => s !== null)
    const avg = scores.length > 0 ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : '—'
    const best = scores.length > 0 ? Math.max(...scores).toString() : '—'

    // Chronological (oldest → newest) scored points for the trend chart
    const trend = filtered
      .filter((i) => i.status === 'completed' && i.score !== null)
      .slice()
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .map((i) => ({ date: i.created_at, score: i.score as number }))

    return {
      total: filtered.length,
      completedCount: completed.length,
      scoredCount: scores.length,
      avg,
      best,
      trend,
    }
  }, [filtered])

  const STATS = [
    { label: 'Interviews', value: String(analytics.total), trend: `${analytics.completedCount} completed` },
    { label: 'Average score', value: analytics.avg, trend: `${analytics.scoredCount} scored` },
    { label: 'Best score', value: analytics.best, trend: analytics.scoredCount > 0 ? 'out of 100' : '—' },
    {
      label: 'Completion rate',
      value: analytics.total > 0 ? `${Math.round((analytics.completedCount / analytics.total) * 100)}%` : '—',
      trend: `${analytics.total} total`,
    },
  ]

  const TYPE_FILTERS: { key: TypeFilter; label: string }[] = [
    { key: 'all', label: 'All types' },
    { key: 'technical_screen', label: 'Tech screen' },
    { key: 'coding', label: 'Coding' },
  ]

  const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'All statuses' },
    { key: 'completed', label: 'Completed' },
    { key: 'in_progress', label: 'In progress' },
    { key: 'abandoned', label: 'Abandoned' },
  ]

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
            History
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <UserButton appearance={{ elements: { avatarBox: { width: 32, height: 32 } } }} />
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
          padding: '32px 24px',
        }}
      >
        {/* Page title */}
        <h1
          style={{
            fontSize: 'var(--fs-h1)',
            fontWeight: 'var(--fw-bold)',
            letterSpacing: 'var(--tracking-snug)',
            color: 'var(--foreground)',
            marginBottom: 6,
          }}
        >
          Interview History
        </h1>
        <p style={{ fontSize: 'var(--fs-body)', color: 'var(--muted-foreground)', marginBottom: 24 }}>
          Review every session and track your performance over time.
        </p>

        {error ? (
          <Card padding={32} style={{ textAlign: 'center' }}>
            <p style={{ color: 'var(--muted-foreground)', marginBottom: 16 }}>
              We couldn&apos;t load your interview history.
            </p>
            <Button variant="glass" onClick={() => window.location.reload()}>
              Try again
            </Button>
          </Card>
        ) : (
          <>
            {/* ─── Stats Grid ─── */}
            <div
              className="history-stats"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: 'var(--space-4)',
                marginBottom: 'var(--space-5)',
              }}
            >
              {STATS.map((stat) => (
                <StatCard key={stat.label} label={stat.label} value={stat.value} trend={stat.trend} />
              ))}
            </div>

            {/* ─── Score Trend ─── */}
            <Card padding={22} style={{ marginBottom: 'var(--space-5)' }}>
              <h3
                style={{
                  fontSize: 'var(--fs-h3)',
                  fontWeight: 'var(--fw-semibold)',
                  color: 'var(--foreground)',
                  marginBottom: 4,
                }}
              >
                Score trend
              </h3>
              <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted-foreground)', marginBottom: 8 }}>
                Completed interviews, oldest to newest{typeFilter !== 'all' || statusFilter !== 'all' ? ' (filtered)' : ''}.
              </p>
              <ScoreTrendChart points={analytics.trend} />
            </Card>

            {/* ─── Filters ─── */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginBottom: 16, alignItems: 'center' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                {TYPE_FILTERS.map((f) => (
                  <Pill
                    key={f.key}
                    interactive
                    active={typeFilter === f.key}
                    onClick={() => setTypeFilter(f.key)}
                  >
                    {f.label}
                  </Pill>
                ))}
              </div>
              <div style={{ width: 1, height: 20, background: 'var(--stroke-soft)' }} />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                {STATUS_FILTERS.map((f) => (
                  <Pill
                    key={f.key}
                    interactive
                    active={statusFilter === f.key}
                    onClick={() => setStatusFilter(f.key)}
                  >
                    {f.label}
                  </Pill>
                ))}
              </div>
            </div>

            {/* ─── Table ─── */}
            <Card padding={0}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '16px 20px 14px',
                }}
              >
                <div
                  style={{
                    fontWeight: 'var(--fw-semibold)',
                    fontSize: 'var(--fs-h3)',
                    color: 'var(--foreground)',
                  }}
                >
                  All interviews
                </div>
                <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted-foreground)' }}>
                  {loading ? 'Loading…' : `${filtered.length} result${filtered.length !== 1 ? 's' : ''}`}
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--fs-body)' }}>
                  <thead>
                    <tr>
                      {['Type', 'Role', 'Date', 'Status', 'Score', ''].map((col) => (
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
                        <td colSpan={6} style={{ padding: '24px 20px', textAlign: 'center', color: 'var(--muted-foreground)' }}>
                          Loading…
                        </td>
                      </tr>
                    ) : filtered.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ padding: '24px 20px', textAlign: 'center', color: 'var(--muted-foreground)' }}>
                          {interviews.length === 0
                            ? 'No interviews yet. Start one from the dashboard!'
                            : 'No interviews match these filters.'}
                        </td>
                      </tr>
                    ) : (
                      filtered.map((row, i) => (
                        <tr
                          key={row.id}
                          style={{ transition: 'background var(--dur-fast)' }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--glass-2)')}
                          onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                        >
                          <td style={{ padding: '12px 20px', borderBottom: i < filtered.length - 1 ? '1px solid var(--stroke-soft)' : 'none' }}>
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
                                {row.type === 'coding' ? <CodeIcon /> : <MicIcon />}
                              </span>
                              {typeLabel(row.type)}
                            </div>
                          </td>
                          <td style={{ padding: '12px 20px', color: 'var(--muted-foreground)', borderBottom: i < filtered.length - 1 ? '1px solid var(--stroke-soft)' : 'none' }}>
                            {row.role}
                          </td>
                          <td style={{ padding: '12px 20px', color: 'var(--muted-foreground)', borderBottom: i < filtered.length - 1 ? '1px solid var(--stroke-soft)' : 'none' }}>
                            {formatDate(row.created_at)}
                          </td>
                          <td style={{ padding: '12px 20px', borderBottom: i < filtered.length - 1 ? '1px solid var(--stroke-soft)' : 'none' }}>
                            <Badge tone={statusTone(row.status)}>{statusLabel(row.status)}</Badge>
                          </td>
                          <td style={{ padding: '12px 20px', borderBottom: i < filtered.length - 1 ? '1px solid var(--stroke-soft)' : 'none' }}>
                            {row.score !== null ? (
                              <Badge tone={scoreTone(row.score)}>{row.score} / 100</Badge>
                            ) : (
                              <span style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>—</span>
                            )}
                          </td>
                          <td style={{ padding: '12px 20px', textAlign: 'right', borderBottom: i < filtered.length - 1 ? '1px solid var(--stroke-soft)' : 'none' }}>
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
          </>
        )}
      </main>

      {/* Responsive */}
      <style>{`
        @media (max-width: 820px) {
          .history-stats { grid-template-columns: repeat(2, 1fr) !important; }
        }
        @media (max-width: 480px) {
          .history-stats { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  )
}
