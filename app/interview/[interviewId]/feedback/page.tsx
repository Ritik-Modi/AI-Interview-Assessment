'use client'

import { useState, useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { Card } from '@/app/src/components/ds/core/Card'
import { Button } from '@/app/src/components/ds/core/Button'
import { Badge } from '@/app/src/components/ds/core/Badge'
import { Pill } from '@/app/src/components/ds/data/Pill'
import { Logo } from '@/app/src/components/ds/brand/Logo'

/* ─── Icons ─── */
const CheckIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 6 9 17l-5-5" />
  </svg>
)

const XIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
)

const LightbulbIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 18h6M10 22h4" />
    <path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14" />
  </svg>
)

const ArrowLeftIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 12H5M12 19l-7-7 7-7" />
  </svg>
)

/* ─── Score Ring ─── */
function ScoreRing({ score }: { score: number }) {
  const radius = 54
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (score / 100) * circumference
  const color =
    score >= 75 ? 'var(--success)' : score >= 50 ? 'var(--warning)' : 'var(--danger)'

  return (
    <div style={{ position: 'relative', width: 140, height: 140 }}>
      <svg width="140" height="140" viewBox="0 0 140 140">
        <circle
          cx="70" cy="70" r={radius}
          fill="none"
          stroke="var(--stroke-soft)"
          strokeWidth="8"
        />
        <circle
          cx="70" cy="70" r={radius}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 70 70)"
          style={{ transition: 'stroke-dashoffset 1s ease-out' }}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <span style={{ fontSize: 36, fontWeight: 'var(--fw-bold)', color }}>{score}</span>
        <span style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>/ 100</span>
      </div>
    </div>
  )
}

/* ─── Types ─── */
type Feedback = {
  id: string
  interview_id: string
  score: number | null
  summary: string | null
  strengths: string[] | null
  weaknesses: string[] | null
  weak_tags: string[]
  suggestions: string[] | null
  model: string | null
  created_at: string
}

type Interview = {
  id: string
  type: 'technical_screen' | 'coding'
  role: string
  started_at: string
  ended_at: string | null
}

export default function FeedbackPage() {
  const params = useParams()
  const router = useRouter()
  const interviewId = params.interviewId as string

  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [interview, setInterview] = useState<Interview | null>(null)
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!interviewId) return

    async function load() {
      try {
        // Fetch interview details
        const intRes = await fetch(`/api/interviews/${interviewId}`)
        if (intRes.ok) {
          const intData = await intRes.json()
          setInterview(intData.interview)
        }

        // Try to fetch existing feedback
        const fbRes = await fetch(`/api/interviews/${interviewId}/feedback`)
        if (fbRes.ok) {
          const fbData = await fbRes.json()
          setFeedback(fbData.feedback)
        } else if (fbRes.status === 404) {
          // No feedback yet — trigger generation
          setGenerating(true)
          const genRes = await fetch(`/api/interviews/${interviewId}/feedback`, {
            method: 'POST',
          })
          if (genRes.ok) {
            const genData = await genRes.json()
            setFeedback(genData.feedback)
          } else {
            const errData = await genRes.json().catch(() => ({ error: 'Generation failed' }))
            setError(errData.error)
          }
          setGenerating(false)
        } else {
          setError('Failed to load feedback')
        }
      } catch {
        setError('Something went wrong')
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [interviewId])

  const scoreTone = feedback?.score != null
    ? feedback.score >= 75 ? 'success' : feedback.score >= 50 ? 'warning' : 'danger'
    : 'neutral'

  const typeLabel = interview?.type === 'coding' ? 'Coding interview' : 'Technical screen'

  if (loading || generating) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)', position: 'relative' }}>
        <div aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none', background: 'var(--page-glow)' }} />
        <div style={{ position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', gap: 16 }}>
          <div style={{
            width: 48, height: 48, borderRadius: '50%',
            border: '3px solid var(--stroke-soft)',
            borderTopColor: 'var(--info)',
            animation: 'spin 0.8s linear infinite',
          }} />
          <p style={{ fontSize: 15, color: 'var(--muted-foreground)', fontWeight: 'var(--fw-medium)' }}>
            {generating ? 'Generating your feedback report…' : 'Loading…'}
          </p>
          {generating && (
            <p style={{ fontSize: 13, color: 'var(--muted-foreground)', maxWidth: 300, textAlign: 'center', lineHeight: 1.5 }}>
              Our AI is analyzing your entire interview transcript to produce detailed, actionable feedback.
            </p>
          )}
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      </div>
    )
  }

  if (error || !feedback) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)', position: 'relative' }}>
        <div aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none', background: 'var(--page-glow)' }} />
        <div style={{ position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', gap: 16 }}>
          <p style={{ fontSize: 15, color: 'var(--danger)', fontWeight: 'var(--fw-medium)' }}>
            {error || 'Feedback not available'}
          </p>
          <Button variant="glass" size="sm" onClick={() => router.push('/dashboard')}>
            Back to dashboard
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', position: 'relative' }}>
      <div aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none', background: 'var(--page-glow)' }} />

      {/* ─── Top Nav ─── */}
      <nav style={{
        position: 'relative', zIndex: 10,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '14px 24px', borderBottom: '1px solid var(--stroke-soft)',
      }}>
        <Logo size={28} />
        <Button variant="ghost" size="sm" onClick={() => router.push('/dashboard')}
          icon={<ArrowLeftIcon />}>
          Dashboard
        </Button>
      </nav>

      {/* ─── Main Content ─── */}
      <main style={{
        position: 'relative', zIndex: 2,
        maxWidth: 780, margin: '0 auto', padding: '32px 24px',
      }}>
        {/* Header */}
        <div style={{ marginBottom: 28 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <h1 style={{
              fontSize: 'var(--fs-h1)', fontWeight: 'var(--fw-bold)',
              letterSpacing: 'var(--tracking-snug)', color: 'var(--foreground)',
            }}>
              Interview feedback
            </h1>
            <Badge tone={scoreTone}>{feedback.score}/100</Badge>
          </div>
          <p style={{ fontSize: 'var(--fs-body)', color: 'var(--muted-foreground)' }}>
            {typeLabel} · {interview?.role || 'Unknown role'} · {
              interview?.started_at
                ? new Date(interview.started_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                : ''
            }
          </p>
        </div>

        {/* Score + Summary */}
        <Card padding={24} style={{ marginBottom: 'var(--space-4)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
            <ScoreRing score={feedback.score ?? 0} />
            <div style={{ flex: 1 }}>
              <h2 style={{
                fontSize: 'var(--fs-h3)', fontWeight: 'var(--fw-semibold)',
                color: 'var(--foreground)', marginBottom: 8,
              }}>
                Overall assessment
              </h2>
              <p style={{
                fontSize: 'var(--fs-body)', color: 'var(--muted-foreground)',
                lineHeight: 'var(--lh-normal)',
              }}>
                {feedback.summary}
              </p>
            </div>
          </div>
        </Card>

        {/* Strengths & Weaknesses */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)', marginBottom: 'var(--space-4)' }}>
          {/* Strengths */}
          <Card padding={22}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <div style={{
                width: 28, height: 28, borderRadius: 7,
                background: 'var(--success-bg)', border: '1px solid var(--success-stroke)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--success)',
              }}>
                <CheckIcon />
              </div>
              <h3 style={{ fontSize: 'var(--fs-h3)', fontWeight: 'var(--fw-semibold)', color: 'var(--foreground)' }}>
                Strengths
              </h3>
            </div>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {feedback.strengths?.map((s, i) => (
                <li key={i} style={{
                  fontSize: 'var(--fs-sm)', color: 'var(--muted-foreground)',
                  lineHeight: 'var(--lh-normal)',
                  paddingLeft: 12, borderLeft: '2px solid var(--success-stroke)',
                }}>
                  {s}
                </li>
              ))}
            </ul>
          </Card>

          {/* Weaknesses */}
          <Card padding={22}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <div style={{
                width: 28, height: 28, borderRadius: 7,
                background: 'var(--danger-bg)', border: '1px solid var(--danger-stroke)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--danger)',
              }}>
                <XIcon />
              </div>
              <h3 style={{ fontSize: 'var(--fs-h3)', fontWeight: 'var(--fw-semibold)', color: 'var(--foreground)' }}>
                Areas to improve
              </h3>
            </div>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {feedback.weaknesses?.map((w, i) => (
                <li key={i} style={{
                  fontSize: 'var(--fs-sm)', color: 'var(--muted-foreground)',
                  lineHeight: 'var(--lh-normal)',
                  paddingLeft: 12, borderLeft: '2px solid var(--danger-stroke)',
                }}>
                  {w}
                </li>
              ))}
            </ul>
          </Card>
        </div>

        {/* Weak Area Tags */}
        {feedback.weak_tags.length > 0 && (
          <Card padding={22} style={{ marginBottom: 'var(--space-4)' }}>
            <h3 style={{
              fontSize: 'var(--fs-h3)', fontWeight: 'var(--fw-semibold)',
              color: 'var(--foreground)', marginBottom: 12,
            }}>
              Focus areas
            </h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {feedback.weak_tags.map((tag) => (
                <Pill key={tag}>{tag.replace(/-/g, ' ')}</Pill>
              ))}
            </div>
          </Card>
        )}

        {/* Suggestions */}
        {feedback.suggestions && feedback.suggestions.length > 0 && (
          <Card padding={22} style={{ marginBottom: 'var(--space-5)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <div style={{
                width: 28, height: 28, borderRadius: 7,
                background: 'var(--info-bg)', border: '1px solid var(--info-stroke)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--info)',
              }}>
                <LightbulbIcon />
              </div>
              <h3 style={{ fontSize: 'var(--fs-h3)', fontWeight: 'var(--fw-semibold)', color: 'var(--foreground)' }}>
                Suggestions
              </h3>
            </div>
            <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {feedback.suggestions.map((s, i) => (
                <li key={i} style={{
                  fontSize: 'var(--fs-sm)', color: 'var(--muted-foreground)',
                  lineHeight: 'var(--lh-normal)',
                }}>
                  {s}
                </li>
              ))}
            </ol>
          </Card>
        )}

        {/* Actions */}
        <div style={{ display: 'flex', gap: 12 }}>
          <Button variant="primary" size="md" onClick={() => router.push('/dashboard')}>
            Back to dashboard
          </Button>
          <Button variant="glass" size="md" onClick={() => router.push('/interview')}>
            Practice again
          </Button>
        </div>
      </main>

      {/* Responsive */}
      <style>{`
        @media (max-width: 640px) {
          main > div:nth-child(3) { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  )
}
