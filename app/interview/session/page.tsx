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

const MicOffIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="2" y1="2" x2="22" y2="22" />
    <path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2" />
    <path d="M5 10v1a7 7 0 0 0 11.25 5.53" />
    <path d="M15 9.34V5a3 3 0 0 0-5.68-1.33" />
    <path d="M9 9v3a3 3 0 0 0 5.12 2.12" />
    <path d="M12 19v4" />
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

/* ─── Types ─── */
type TranscriptTurn = {
  speaker: 'ai' | 'you'
  text: string
  live?: boolean
}

type SessionPhase = 'connecting' | 'greeting' | 'listening' | 'thinking' | 'speaking' | 'ended'

/* ─── Timer Hook ─── */
function useTimer(running: boolean) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (!running) return
    const interval = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(interval)
  }, [running])
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

/* ─── Speech Recognition Hook ─── */
function useSpeechRecognition(onResult: (text: string) => void, enabled: boolean) {
  const recognitionRef = useRef<SpeechRecognition | null>(null)
  const [isListening, setIsListening] = useState(false)
  const onResultRef = useRef(onResult)
  onResultRef.current = onResult

  const start = useCallback(() => {
    if (!enabled) return
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) return

    if (recognitionRef.current) {
      try { recognitionRef.current.abort() } catch {}
    }

    const recognition = new SpeechRecognition()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = 'en-US'

    let finalTranscript = ''

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        if (result.isFinal) {
          finalTranscript += result[0].transcript + ' '
        } else {
          interim += result[0].transcript
        }
      }
      // Show interim results for live feel — final text sent on stop
      if (interim) {
        onResultRef.current(finalTranscript + interim)
      }
    }

    recognition.onend = () => {
      setIsListening(false)
      if (finalTranscript.trim()) {
        onResultRef.current(finalTranscript.trim())
      }
    }

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (event.error !== 'aborted') {
        console.error('Speech recognition error:', event.error)
      }
      setIsListening(false)
    }

    recognitionRef.current = recognition
    recognition.start()
    setIsListening(true)
    finalTranscript = ''
  }, [enabled])

  const stop = useCallback((): Promise<string> => {
    return new Promise((resolve) => {
      const recognition = recognitionRef.current
      if (!recognition) {
        resolve('')
        return
      }

      // Capture final transcript from the recognition's last results
      const handleEnd = () => {
        recognition.removeEventListener('end', handleEnd)
        // Small delay to ensure onresult fires
        setTimeout(() => resolve(''), 50)
      }
      recognition.addEventListener('end', handleEnd)

      try {
        recognition.stop()
      } catch {
        resolve('')
      }
    })
  }, [])

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try { recognitionRef.current.abort() } catch {}
      }
    }
  }, [])

  return { start, stop, isListening }
}

/* ─── TTS Hook ─── */
function useTTS() {
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null)
  const [isSpeaking, setIsSpeaking] = useState(false)

  const speak = useCallback((text: string): Promise<void> => {
    return new Promise((resolve) => {
      if (!window.speechSynthesis) {
        resolve()
        return
      }

      window.speechSynthesis.cancel()

      const utterance = new SpeechSynthesisUtterance(text)
      utterance.rate = 1.0
      utterance.pitch = 1.0
      utterance.volume = 1.0

      // Pick a natural-sounding English voice if available
      const voices = window.speechSynthesis.getVoices()
      const preferred = voices.find(
        (v) => v.lang.startsWith('en') && v.name.toLowerCase().includes('samantha'),
      ) || voices.find(
        (v) => v.lang.startsWith('en') && v.localService,
      ) || voices.find(
        (v) => v.lang.startsWith('en'),
      )
      if (preferred) utterance.voice = preferred

      utterance.onstart = () => setIsSpeaking(true)
      utterance.onend = () => {
        setIsSpeaking(false)
        resolve()
      }
      utterance.onerror = () => {
        setIsSpeaking(false)
        resolve()
      }

      utteranceRef.current = utterance
      window.speechSynthesis.speak(utterance)
    })
  }, [])

  const cancel = useCallback(() => {
    window.speechSynthesis?.cancel()
    setIsSpeaking(false)
  }, [])

  useEffect(() => {
    return () => {
      window.speechSynthesis?.cancel()
    }
  }, [])

  return { speak, cancel, isSpeaking }
}

/* ─── Streaming fetch helper ─── */
async function fetchConversationStream(
  interviewId: string,
  action: 'start' | 'message',
  text?: string,
  onChunk?: (chunk: string) => void,
): Promise<string> {
  const res = await fetch(`/api/interviews/${interviewId}/conversation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, text }),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Unknown error' }))
    throw new Error(err.error || 'Failed to get AI response')
  }

  const reader = res.body?.getReader()
  if (!reader) throw new Error('No response body')

  const decoder = new TextDecoder()
  let full = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    const chunk = decoder.decode(value, { stream: true })
    full += chunk
    onChunk?.(chunk)
  }

  return full
}

/* ─── Main Page ─── */
export default function InterviewSessionPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [interviewId, setInterviewId] = useState<string | null>(null)
  const [phase, setPhase] = useState<SessionPhase>('connecting')
  const [micEnabled, setMicEnabled] = useState(true)
  const [captionsVisible, setCaptionsVisible] = useState(true)
  const [transcript, setTranscript] = useState<TranscriptTurn[]>([])
  const [liveText, setLiveText] = useState('') // interim speech text
  const [aiStreamText, setAiStreamText] = useState('') // AI response as it streams
  const transcriptEndRef = useRef<HTMLDivElement>(null)
  const hasStartedRef = useRef(false)
  const userTextRef = useRef('') // accumulates final STT text for current turn

  const time = useTimer(phase !== 'connecting' && phase !== 'ended')

  useEffect(() => {
    const id = searchParams.get('interviewId')
    if (id) setInterviewId(id)
  }, [searchParams])

  // Auto-scroll transcript
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [transcript, liveText, aiStreamText])

  // ─── Core conversation loop ───

  const sendToAI = useCallback(
    async (action: 'start' | 'message', userText?: string) => {
      if (!interviewId) return

      if (action === 'message' && userText) {
        setTranscript((prev) => [...prev, { speaker: 'you', text: userText }])
      }

      setPhase('thinking')
      setAiStreamText('')

      try {
        let streamed = ''
        const fullResponse = await fetchConversationStream(
          interviewId,
          action,
          userText,
          (chunk) => {
            streamed += chunk
            setAiStreamText(streamed)
            setPhase('speaking')
          },
        )

        setAiStreamText('')
        setTranscript((prev) => [...prev, { speaker: 'ai', text: fullResponse }])

        return fullResponse
      } catch (err) {
        console.error('AI conversation error:', err)
        setTranscript((prev) => [
          ...prev,
          { speaker: 'ai', text: '[Connection error — please try again]' },
        ])
        return undefined
      }
    },
    [interviewId],
  )

  const tts = useTTS()

  const beginListening = useCallback(() => {
    setPhase('listening')
    setLiveText('')
    userTextRef.current = ''
    speechRecognition.start()
  }, []) // speechRecognition.start added below

  const handleSpeechResult = useCallback((text: string) => {
    userTextRef.current = text
    setLiveText(text)
  }, [])

  const speechRecognition = useSpeechRecognition(handleSpeechResult, micEnabled)

  // Fix the beginListening to use the actual start
  const startListening = useCallback(() => {
    setPhase('listening')
    setLiveText('')
    userTextRef.current = ''
    speechRecognition.start()
  }, [speechRecognition])

  const finishUserTurn = useCallback(async () => {
    await speechRecognition.stop()
    const text = userTextRef.current.trim()
    setLiveText('')

    if (!text) {
      // Nothing captured — go back to listening
      startListening()
      return
    }

    const aiResponse = await sendToAI('message', text)

    if (aiResponse && phase !== 'ended') {
      await tts.speak(aiResponse)
      if (micEnabled) {
        startListening()
      }
    }
  }, [speechRecognition, sendToAI, tts, micEnabled, startListening, phase])

  // ─── Session lifecycle ───

  // Start the interview on mount
  useEffect(() => {
    if (!interviewId || hasStartedRef.current) return
    hasStartedRef.current = true

    async function init() {
      setPhase('greeting')
      const greeting = await sendToAI('start')

      if (greeting) {
        await tts.speak(greeting)
        startListening()
      } else {
        setPhase('listening')
        startListening()
      }
    }

    // Small delay to let voices load
    const timer = setTimeout(init, 500)
    return () => clearTimeout(timer)
  }, [interviewId, sendToAI, tts, startListening])

  async function endSession() {
    setPhase('ended')
    tts.cancel()
    speechRecognition.stop()

    if (interviewId) {
      await fetch(`/api/interviews/${interviewId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' }),
      }).catch(() => {})
      router.push(`/interview/${interviewId}/feedback`)
    } else {
      router.push('/dashboard')
    }
  }

  function toggleMic() {
    if (micEnabled) {
      speechRecognition.stop()
      setMicEnabled(false)
      setLiveText('')
    } else {
      setMicEnabled(true)
      if (phase === 'listening') {
        speechRecognition.start()
      }
    }
  }

  // ─── Derived UI state ───
  const orbActive = phase === 'speaking' || phase === 'thinking' || phase === 'greeting'
  const statusText =
    phase === 'connecting'
      ? 'Connecting…'
      : phase === 'greeting' || phase === 'thinking'
        ? 'Thinking…'
        : phase === 'speaking'
          ? 'Interviewer is speaking…'
          : phase === 'listening'
            ? 'Listening to you…'
            : 'Session ended'

  const currentAiText = aiStreamText || transcript.filter((t) => t.speaker === 'ai').at(-1)?.text || ''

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
            <Orb size={130} active={orbActive} />

            <div
              style={{
                marginTop: 28,
                fontSize: 15,
                fontWeight: 'var(--fw-medium)',
                color: 'var(--foreground)',
              }}
            >
              <span style={{ color: 'var(--info)' }}>{statusText}</span>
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
              {phase === 'speaking' || phase === 'thinking'
                ? `“${currentAiText}”`
                : phase === 'listening' && liveText
                  ? `“${liveText}”`
                  : phase === 'listening'
                    ? 'Speak your answer…'
                    : ''}
            </p>

            {/* Room Controls */}
            <div style={{ display: 'flex', gap: 10, marginTop: 30 }}>
              <IconButton
                shape="circle"
                size={46}
                active={micEnabled}
                title={micEnabled ? 'Mute mic' : 'Unmute mic'}
                onClick={toggleMic}
              >
                {micEnabled ? <MicIcon /> : <MicOffIcon />}
              </IconButton>
              <IconButton
                shape="circle"
                size={46}
                active={captionsVisible}
                title="Toggle captions"
                onClick={() => setCaptionsVisible((v) => !v)}
              >
                <CaptionsIcon />
              </IconButton>
              {phase === 'listening' && (
                <IconButton
                  shape="circle"
                  size={46}
                  title="Done speaking — send to interviewer"
                  onClick={finishUserTurn}
                  style={{ background: 'var(--success)', color: '#fff' }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                </IconButton>
              )}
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
              display: captionsVisible ? 'block' : 'none',
            }}
          >
            {transcript.length === 0 && phase === 'connecting' && (
              <p style={{ fontSize: 13, color: 'var(--muted-foreground)', marginTop: 8 }}>
                Connecting to interviewer…
              </p>
            )}

            {transcript.map((turn, i) => (
              <div key={i} style={{ marginTop: i === 0 ? 6 : 14 }}>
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

            {/* Streaming AI response */}
            {aiStreamText && (
              <div style={{ marginTop: 14, opacity: 0.7 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 'var(--fw-semibold)',
                    color: 'var(--info)',
                    marginBottom: 3,
                  }}
                >
                  Interviewer
                </div>
                <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--foreground)' }}>
                  {aiStreamText}
                </p>
              </div>
            )}

            {/* Live user speech */}
            {phase === 'listening' && liveText && (
              <div style={{ marginTop: 14, opacity: 0.5 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 'var(--fw-semibold)',
                    color: 'var(--muted-foreground)',
                    marginBottom: 3,
                  }}
                >
                  You (speaking…)
                </div>
                <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--foreground)' }}>
                  {liveText}
                </p>
              </div>
            )}

            <div ref={transcriptEndRef} />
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
