'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Card } from '@/app/src/components/ds/core/Card'
import { Button } from '@/app/src/components/ds/core/Button'
import { IconButton } from '@/app/src/components/ds/core/IconButton'
import { Orb } from '@/app/src/components/ds/feedback/Orb'
import { VoiceChip } from '@/app/src/components/ds/feedback/VoiceChip'

/* ─── Icons ─── */
const MicIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
    <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
    <path d="M12 18v4" />
  </svg>
)

const CaptionsIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="5" width="20" height="14" rx="2" />
    <path d="M6 12h2M12 12h2M18 12h2" />
    <path d="M6 16h12" />
  </svg>
)

const StopIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="6" y="6" width="12" height="12" rx="2" />
  </svg>
)

const ClockIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="13" r="8" />
    <path d="M12 9v4l2 2" />
    <path d="M9 2h6" />
  </svg>
)

/* ─── Mock transcript data ─── */
const TRANSCRIPT: { speaker: string; text: string; live?: boolean }[] = [
  { speaker: 'ai', text: "Great. Let's start with your background. Walk me through a project you're proud of." },
  { speaker: 'you', text: 'Sure — I built an analytics dashboard with live-updating charts for a fintech team…' },
  { speaker: 'ai', text: 'Nice. How did you keep the charts in sync without re-fetching everything?' },
  { speaker: 'you', text: 'I used a shared cache and subscribed components to it, so one fetch fanned out…' },
  { speaker: 'ai', text: 'You mentioned you built a real-time dashboard at your last role — how did you handle state updates when many widgets needed the same data?', live: true },
]

/* ─── Timer Hook ─── */
function useTimer() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const interval = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(interval)
  }, [])
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

export default function InterviewSessionPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const time = useTimer()
  const [micActive, setMicActive] = useState(true)
  const [interviewId, setInterviewId] = useState<string | null>(null)
  const turnCounter = useRef(0)

  const type = searchParams.get('type') || 'technical_screen'
  const role = searchParams.get('role') || 'swe'

  useEffect(() => {
    let cancelled = false
    async function startSession() {
      try {
        const res = await fetch('/api/interviews', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type, role }),
        })
        if (!cancelled && res.ok) {
          const { interview } = await res.json()
          setInterviewId(interview.id)
        }
      } catch {
        // session persists best-effort; the UI still works without it
      }
    }
    startSession()
    return () => { cancelled = true }
  }, [type, role])

  const saveTranscriptTurn = useCallback(
    async (speaker: 'ai' | 'user' | 'system', text: string) => {
      if (!interviewId) return
      const turnIndex = turnCounter.current++
      try {
        await fetch(`/api/interviews/${interviewId}/transcripts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ speaker, turnIndex, text }),
        })
      } catch {
        // best-effort persistence
      }
    },
    [interviewId],
  )

  async function endSession() {
    if (interviewId) {
      await fetch(`/api/interviews/${interviewId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' }),
      }).catch(() => {})
    }
    router.push('/dashboard')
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

      {/* ─── Top Bar ─── */}
      <nav
        style={{
          position: 'relative',
          zIndex: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 24px',
          borderBottom: '1px solid var(--stroke-soft)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <VoiceChip kind="speaking" />
          <VoiceChip kind="mic" />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 13,
              fontWeight: 'var(--fw-medium)',
              color: 'var(--muted-foreground)',
            }}
          >
            <ClockIcon />
            {time}
          </span>
          <Button variant="danger" size="sm" onClick={endSession}>
            End
          </Button>
        </div>
      </nav>

      {/* ─── Main Stage ─── */}
      <main
        style={{
          position: 'relative',
          zIndex: 2,
          maxWidth: 1040,
          margin: '0 auto',
          padding: '24px 24px',
          display: 'grid',
          gridTemplateColumns: '1fr 360px',
          gap: 16,
        }}
      >
        {/* Orb Card */}
        <Card padding={0} style={{ minHeight: 420 }}>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '48px 20px',
              height: '100%',
            }}
          >
            <Orb size={130} active={true} />

            <div
              style={{
                marginTop: 28,
                fontSize: 15,
                fontWeight: 'var(--fw-medium)',
                color: 'var(--foreground)',
              }}
            >
              <span style={{ color: 'var(--info)' }}>Interviewer</span> is speaking…
            </div>

            <p
              style={{
                marginTop: 10,
                fontSize: 13,
                color: 'var(--muted-foreground)',
                textAlign: 'center',
                maxWidth: 380,
                lineHeight: 1.6,
              }}
            >
              &ldquo;You mentioned you built a real-time dashboard at your last role — how did you handle state updates when many widgets needed the same data?&rdquo;
            </p>

            {/* Room Controls */}
            <div style={{ display: 'flex', gap: 10, marginTop: 30 }}>
              <IconButton
                shape="circle"
                size={46}
                active={micActive}
                title="Mic"
                onClick={() => setMicActive((v) => !v)}
              >
                <MicIcon />
              </IconButton>
              <IconButton shape="circle" size={46} title="Captions">
                <CaptionsIcon />
              </IconButton>
              <IconButton
                shape="circle"
                size={46}
                variant="danger"
                title="End interview"
                onClick={endSession}
              >
                <StopIcon />
              </IconButton>
            </div>
          </div>
        </Card>

        {/* Transcript Card */}
        <Card padding={0}>
          <div
            style={{
              padding: '14px 16px',
              borderBottom: '1px solid var(--stroke-soft)',
              fontSize: 11,
              fontWeight: 'var(--fw-semibold)',
              color: 'var(--muted-foreground)',
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
            }}
          >
            Live transcript
          </div>
          <div
            style={{
              padding: '8px 16px 16px',
              maxHeight: 360,
              overflowY: 'auto',
            }}
          >
            {TRANSCRIPT.map((turn, i) => (
              <div key={i} style={{ marginTop: i === 0 ? 6 : 14, opacity: turn.live ? 0.65 : 1 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 'var(--fw-semibold)',
                    color: turn.speaker === 'ai' ? 'var(--info)' : 'var(--muted-foreground)',
                    marginBottom: 3,
                  }}
                >
                  {turn.speaker === 'ai' ? 'Interviewer' : 'You'}
                </div>
                <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--foreground)' }}>
                  {turn.text}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </main>

      {/* Responsive override */}
      <style>{`
        @media (max-width: 820px) {
          main { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  )
}
