'use client';
// The first voice flow (before T12): browser speech recognition, browser
// TTS and the streaming conversation route, with a "Done speaking" button.
// Kept behind ?legacy=1, and used when voice is off on the server (no
// LiveKit keys).

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  ChatText,
  CircleNotch,
  ClosedCaptioning,
  Microphone,
  MicrophoneSlash,
  PaperPlaneRight,
  PhoneDisconnect,
} from '@phosphor-icons/react';

import { BrandName, Logo } from '@/app/src/components/app/app-shell';
import { Kbd, LiveDot } from '@/app/src/components/app/bits';
import { ease } from '@/app/src/components/app/motion';
import { VoiceOrb, type OrbState } from '@/app/src/components/app/voice-orb';
import { Button } from '@/app/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/src/components/ui/dialog';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/app/src/components/ui/drawer';
import { cn } from '@/app/src/lib/utils';
import { roleLabel } from '../../_parts/roles';
import {
  fetchConversationStream,
  postIdle,
  useSpeechRecognition,
  useTimer,
  useTTS,
  type ConversationReply,
} from './voice';

/* ─── Types ─── */
type TranscriptTurn = {
  speaker: 'ai' | 'you';
  text: string;
  live?: boolean;
};

type SessionPhase = 'connecting' | 'greeting' | 'listening' | 'thinking' | 'speaking' | 'ended';

/** The page's real phase → the orb's look. */
const ORB_STATE: Record<SessionPhase, OrbState> = {
  connecting: 'idle',
  greeting: 'thinking',
  thinking: 'thinking',
  speaking: 'talking',
  listening: 'listening',
  ended: 'idle',
};

const STATUS_TONE: Record<SessionPhase, { tone: string; dot: string }> = {
  connecting: { tone: 'bg-card text-ink-2', dot: 'bg-ink-3' },
  greeting: { tone: 'bg-brand-violet text-white', dot: 'bg-white' },
  thinking: { tone: 'bg-brand-violet text-white', dot: 'bg-white' },
  speaking: { tone: 'bg-brand-blue text-white', dot: 'bg-white' },
  listening: { tone: 'bg-brand-yellow text-ink', dot: 'bg-ink' },
  ended: { tone: 'bg-ink text-white', dot: 'bg-brand-lime' },
};

// Browser speech-to-text support never changes during a visit.
const noopSubscribe = () => () => {};
const hasSpeechRecognition = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);

// Silence while waiting for an answer: ask the server at 20 s, 60 s and 3 min
// (lib/interview/round.ts IDLE_RULES). The server's clock decides.
const IDLE_FIRST_CHECK_MS = 20_000;
const IDLE_NEXT_CHECK_MS = { nudge: 60_000, check_in: 180_000 } as const;
const newSilenceClock = () => {
  const now = Date.now();
  return { since: now, nextAt: now + IDLE_FIRST_CHECK_MS };
};

/* ─── Main Page ─── */
export function LegacySession({ notice }: { notice?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const interviewId = searchParams.get('interviewId');
  const roleName = roleLabel(searchParams.get('role'));
  const typeName = searchParams.get('type') === 'coding' ? 'Coding' : 'Tech screen';
  const [phase, setPhase] = useState<SessionPhase>('connecting');
  const [micEnabled, setMicEnabled] = useState(true);
  const [captionsVisible, setCaptionsVisible] = useState(true);
  const [transcript, setTranscript] = useState<TranscriptTurn[]>([]);
  const [liveText, setLiveText] = useState(''); // interim speech text
  const [aiStreamText, setAiStreamText] = useState(''); // AI response as it streams
  const [endOpen, setEndOpen] = useState(false);
  const hasStartedRef = useRef(false);
  const userTextRef = useRef(''); // accumulates final STT text for current turn
  // Silence clock: started when the interviewer finishes a question, kept
  // through idle nudges, cleared when the candidate answers.
  const silenceRef = useRef<{ since: number; nextAt: number } | null>(null);
  const idleBusyRef = useRef(false);
  // Lets the turn callbacks end the session when the server closes the round.
  const endSessionRef = useRef(endSession);
  useEffect(() => {
    endSessionRef.current = endSession;
  });
  const sttSupported = useSyncExternalStore(noopSubscribe, hasSpeechRecognition, () => true);

  const time = useTimer(phase !== 'connecting' && phase !== 'ended');

  // ─── Core conversation loop ───

  const sendToAI = useCallback(
    async (
      action: 'start' | 'message',
      userText?: string,
    ): Promise<ConversationReply | undefined> => {
      if (!interviewId) return;
      silenceRef.current = null;

      if (action === 'message' && userText) {
        setTranscript((prev) => [...prev, { speaker: 'you', text: userText }]);
      }

      setPhase('thinking');
      setAiStreamText('');

      try {
        let streamed = '';
        const reply = await fetchConversationStream(interviewId, action, userText, (chunk) => {
          streamed += chunk;
          setAiStreamText(streamed);
          setPhase('speaking');
        });

        setAiStreamText('');
        setTranscript((prev) => [...prev, { speaker: 'ai', text: reply.text }]);

        return reply;
      } catch (err) {
        console.error('AI conversation error:', err);
        setTranscript((prev) => [
          ...prev,
          { speaker: 'ai', text: '[Connection error — please try again]' },
        ]);
        return undefined;
      }
    },
    [interviewId],
  );

  const tts = useTTS();

  const handleSpeechResult = useCallback((text: string) => {
    userTextRef.current = text;
    setLiveText(text);
  }, []);

  const speechRecognition = useSpeechRecognition(handleSpeechResult, micEnabled);

  const startListening = useCallback(() => {
    setPhase('listening');
    setLiveText('');
    userTextRef.current = '';
    speechRecognition.start();
  }, [speechRecognition]);

  const finishUserTurn = useCallback(async () => {
    await speechRecognition.stop();
    const text = userTextRef.current.trim();
    setLiveText('');

    if (!text) {
      // Nothing captured — go back to listening
      startListening();
      return;
    }

    const reply = await sendToAI('message', text);

    if (reply && phase !== 'ended') {
      await tts.speak(reply.text);
      if (reply.ended) {
        await endSessionRef.current();
        return;
      }
      silenceRef.current = newSilenceClock();
      if (micEnabled) {
        startListening();
      }
    }
  }, [speechRecognition, sendToAI, tts, micEnabled, startListening, phase]);

  // ─── Session lifecycle ───

  // Start the interview on mount
  useEffect(() => {
    if (!interviewId || hasStartedRef.current) return;
    hasStartedRef.current = true;

    async function init() {
      setPhase('greeting');
      const greeting = await sendToAI('start');

      if (greeting) {
        await tts.speak(greeting.text);
        silenceRef.current = newSilenceClock();
        startListening();
      } else {
        setPhase('listening');
        startListening();
      }
    }

    // Small delay to let voices load
    const timer = setTimeout(init, 500);
    return () => clearTimeout(timer);
  }, [interviewId, sendToAI, tts, startListening]);

  // Ask the server about silence; it answers with a nudge, a check-in, the end, or nothing yet.
  const handleIdle = useCallback(async () => {
    if (!interviewId || idleBusyRef.current) return;
    idleBusyRef.current = true;
    try {
      const reply = await postIdle(interviewId).catch(() => null);
      const clock = silenceRef.current;
      if (!clock) return;
      if (!reply || reply.action === 'none' || !reply.text) {
        // Not due yet by the server's clock (or the call failed): check again later.
        clock.nextAt = Date.now() + Math.max(1, reply?.nextIdleInSec ?? 5) * 1000;
        return;
      }
      await speechRecognition.stop();
      setLiveText('');
      setTranscript((prev) => [...prev, { speaker: 'ai', text: reply.text! }]);
      setPhase('speaking');
      await tts.speak(reply.text);
      if (reply.ended || reply.action === 'end') {
        silenceRef.current = null;
        await endSessionRef.current();
        return;
      }
      clock.nextAt = clock.since + IDLE_NEXT_CHECK_MS[reply.action];
      startListening();
    } finally {
      idleBusyRef.current = false;
    }
  }, [interviewId, speechRecognition, tts, startListening]);

  useEffect(() => {
    if (phase !== 'listening' || liveText) return;
    const id = setInterval(() => {
      const clock = silenceRef.current;
      if (clock && Date.now() >= clock.nextAt) void handleIdle();
    }, 1000);
    return () => clearInterval(id);
  }, [phase, liveText, handleIdle]);

  async function endSession() {
    setEndOpen(false);
    setPhase('ended');
    tts.cancel();
    speechRecognition.stop();

    if (interviewId) {
      await fetch(`/api/interviews/${interviewId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' }),
      }).catch(() => {});
      router.push(`/interview/${interviewId}/feedback`);
    } else {
      router.push('/dashboard');
    }
  }

  function toggleMic() {
    if (micEnabled) {
      speechRecognition.stop();
      setMicEnabled(false);
      setLiveText('');
    } else {
      setMicEnabled(true);
      if (phase === 'listening') {
        speechRecognition.start();
      }
    }
  }

  const canSend = phase === 'listening' && micEnabled;

  // Space = done speaking (ignored while typing or while the end dialog is open).
  const finishRef = useRef(finishUserTurn);
  useEffect(() => {
    finishRef.current = finishUserTurn;
  }, [finishUserTurn]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || endOpen || !canSend) return;
      const el = document.activeElement as HTMLElement | null;
      if (
        el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'BUTTON' ||
          el.isContentEditable)
      )
        return;
      e.preventDefault();
      void finishRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [endOpen, canSend]);

  // ─── Derived UI state ───
  const statusText =
    phase === 'connecting'
      ? 'Connecting…'
      : phase === 'greeting' || phase === 'thinking'
        ? 'Thinking…'
        : phase === 'speaking'
          ? 'Interviewer is speaking…'
          : phase === 'listening'
            ? 'Listening to you…'
            : 'Session ended';

  const currentAiText =
    aiStreamText || transcript.filter((t) => t.speaker === 'ai').at(-1)?.text || '';

  // The turn being produced right now, shown faded at the end of the transcript.
  const live: TranscriptTurn | null = aiStreamText
    ? { speaker: 'ai', text: aiStreamText, live: true }
    : phase === 'listening' && liveText
      ? { speaker: 'you', text: liveText, live: true }
      : null;

  const answers = transcript.filter((t) => t.speaker === 'you').length;
  const ended = phase === 'ended';
  const feedbackHref = interviewId ? `/interview/${interviewId}/feedback` : '/dashboard';

  const hint = !interviewId
    ? 'This link has no interview attached.'
    : phase === 'listening'
      ? !micEnabled
        ? 'Your mic is muted. Unmute to answer.'
        : !sttSupported
          ? "This browser can't turn speech into text. Use Chrome or Edge."
          : 'Answer out loud, then press Done speaking.'
      : phase === 'connecting' || phase === 'greeting'
        ? 'Getting your interviewer ready…'
        : 'Wait for the interviewer to finish.';

  return (
    <div className="flex min-h-dvh flex-col">
      {/* ─── Top bar ─── */}
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-card/85 px-3 backdrop-blur sm:px-5">
        <Link href="/dashboard" className="flex items-center gap-2" aria-label="InterviewAI home">
          <Logo />
          <BrandName className="max-md:hidden" />
        </Link>
        <span className="h-6 w-px bg-border max-md:hidden" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">
            {roleName}
            <span className="max-sm:hidden"> · {typeName}</span>
          </div>
        </div>
        <div
          className="flex items-center gap-2 rounded-full border bg-card px-2.5 py-1 font-mono text-sm tabular-nums"
          aria-label={`Time ${time}`}
        >
          {ended || phase === 'connecting' ? (
            <span className="size-2 rounded-full bg-ink-3" />
          ) : (
            <LiveDot />
          )}
          {time}
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          title="Toggle captions"
          aria-label="Toggle captions"
          aria-pressed={captionsVisible}
          onClick={() => setCaptionsVisible((c) => !c)}
          className={cn('max-sm:hidden', captionsVisible && 'bg-secondary text-ink')}
        >
          <ClosedCaptioning weight={captionsVisible ? 'fill' : 'duotone'} className="size-5" />
        </Button>
        <Button variant="destructive" size="sm" onClick={() => setEndOpen(true)} disabled={ended}>
          End
        </Button>
      </header>
      {notice && (
        <div className="border-b bg-brand-yellow-soft px-4 py-2 text-center text-xs font-medium text-ink">
          {notice}
        </div>
      )}

      {/* ─── Stage + transcript ─── */}
      <main className="mx-auto grid w-full max-w-[1320px] flex-1 gap-6 p-3 sm:p-6 lg:h-[calc(100dvh-3.5rem)] lg:grid-cols-[minmax(0,1fr)_380px]">
        <section
          aria-label="Interview stage"
          className="relative flex min-h-[calc(100dvh-5.5rem)] flex-col overflow-hidden rounded-3xl border bg-gradient-to-br from-brand-blue-soft via-brand-violet-soft to-brand-pink-soft shadow-soft lg:min-h-0"
        >
          {/* top row: transcript button on phones */}
          <div className="flex items-center justify-between gap-2 p-3 sm:p-4 lg:hidden">
            <span className="rounded-full bg-card/70 px-2.5 py-1 text-xs font-medium text-ink-2">
              {typeName}
            </span>
            <Drawer>
              <DrawerTrigger asChild>
                <Button variant="outline" size="sm" className="bg-card/80">
                  <ChatText weight="duotone" /> Transcript
                  <span className="rounded-md bg-secondary px-1.5 font-mono text-[11px]">
                    {transcript.length}
                  </span>
                </Button>
              </DrawerTrigger>
              <DrawerContent className="max-h-[85dvh] rounded-t-3xl">
                <DrawerHeader className="text-left">
                  <DrawerTitle className="font-display text-lg">Live transcript</DrawerTitle>
                  <DrawerDescription>Everything said so far in this interview.</DrawerDescription>
                </DrawerHeader>
                <TranscriptList
                  items={transcript}
                  live={live}
                  phase={phase}
                  className="h-[60dvh] px-4 pb-6"
                />
              </DrawerContent>
            </Drawer>
          </div>

          {/* centre */}
          <div className="flex flex-1 flex-col items-center justify-center px-4 py-6 sm:py-10">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={statusText}
                initial={{ opacity: 0, y: 6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.96 }}
                transition={{ duration: 0.25, ease }}
                className={cn(
                  'inline-flex items-center gap-2 rounded-full border-2 border-ink px-3.5 py-1.5 text-sm font-semibold shadow-pop-sm',
                  STATUS_TONE[phase].tone,
                )}
                role="status"
                aria-live="polite"
              >
                {phase === 'connecting' || ended ? (
                  <CircleNotch weight="bold" className="size-4 animate-spin" />
                ) : (
                  <span className={cn('size-2 rounded-full', STATUS_TONE[phase].dot)} />
                )}
                {statusText}
              </motion.div>
            </AnimatePresence>

            <motion.div
              animate={{ scale: ended ? 0.7 : 1 }}
              transition={{ duration: 0.5, ease }}
              className="my-6 w-[min(64vw,300px)] sm:my-8 lg:w-[min(30vh,320px)] xl:w-[min(36vh,340px)]"
            >
              {/* No mic stream or audio analyser exists here (speech goes through the
                  browser's SpeechRecognition / speechSynthesis), so the orb runs in auto mode. */}
              <VoiceOrb state={ORB_STATE[phase]} />
            </motion.div>

            {ended ? (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease }}
                className="w-full max-w-sm rounded-3xl border bg-card p-5 text-center shadow-soft"
              >
                <div className="font-display text-lg font-bold">Interview ended</div>
                <p className="mt-1 text-sm text-ink-2">
                  {answers} {answers === 1 ? 'answer' : 'answers'} in {time}. Taking you to your
                  feedback report…
                </p>
                <Button asChild variant="pop" size="lg" className="mt-4 w-full">
                  <Link href={feedbackHref}>
                    See my feedback <ArrowRight weight="bold" />
                  </Link>
                </Button>
              </motion.div>
            ) : (
              <div className="flex min-h-[6.5rem] max-w-xl items-start justify-center text-center">
                {!interviewId ? (
                  <span className="text-sm text-ink-2">
                    Start an interview from the{' '}
                    <Link href="/interview" className="font-semibold text-ink underline">
                      setup page
                    </Link>
                    .
                  </span>
                ) : !captionsVisible ? (
                  <span className="text-sm text-ink-3">Captions are off</span>
                ) : phase === 'speaking' ? (
                  <p className="font-display text-lg leading-snug font-semibold text-ink sm:text-xl">
                    {currentAiText}
                  </p>
                ) : phase === 'listening' ? (
                  !micEnabled ? (
                    <span className="text-sm font-medium text-[#9d174d]">Your mic is muted.</span>
                  ) : liveText ? (
                    <p className="text-base leading-relaxed text-ink-2 italic">
                      &ldquo;{liveText}&rdquo;
                    </p>
                  ) : (
                    <span className="text-base text-ink-2">Speak your answer…</span>
                  )
                ) : phase === 'thinking' ? (
                  <span className="text-sm text-ink-2">
                    The interviewer is thinking about your answer…
                  </span>
                ) : (
                  <span className="text-sm text-ink-2">Connecting to interviewer…</span>
                )}
              </div>
            )}
          </div>

          {/* controls */}
          {!ended && (
            <div className="p-3 sm:p-4">
              <div className="mx-auto flex w-fit max-w-full items-center gap-2 rounded-2xl border bg-card/85 p-2 shadow-soft backdrop-blur">
                <Button
                  variant="outline"
                  title={micEnabled ? 'Mute mic' : 'Unmute mic'}
                  aria-label={micEnabled ? 'Mute mic' : 'Unmute mic'}
                  aria-pressed={!micEnabled}
                  onClick={toggleMic}
                  className={cn(
                    'size-11 shrink-0 rounded-full p-0 sm:size-12',
                    !micEnabled &&
                      'border-[#f9b4dc] bg-brand-pink-soft text-[#9d174d] hover:bg-brand-pink-soft',
                  )}
                >
                  {micEnabled ? (
                    <Microphone weight="bold" className="size-5" />
                  ) : (
                    <MicrophoneSlash weight="bold" className="size-5" />
                  )}
                </Button>
                <Button
                  variant="pop"
                  onClick={finishUserTurn}
                  disabled={!canSend}
                  title="Done speaking — send to interviewer"
                  aria-label="Done speaking — send to interviewer"
                  className="h-11 min-w-0 px-4 sm:h-12 sm:px-5 sm:text-base"
                >
                  <PaperPlaneRight weight="bold" className="max-sm:hidden" />
                  <span className="sm:hidden">Done speaking</span>
                  <span className="max-sm:hidden">Done speaking — send to interviewer</span>
                  <Kbd className="max-md:hidden">Space</Kbd>
                </Button>
                <Button
                  variant="outline"
                  title="Toggle captions"
                  aria-label="Toggle captions"
                  aria-pressed={captionsVisible}
                  onClick={() => setCaptionsVisible((c) => !c)}
                  className={cn(
                    'size-11 shrink-0 rounded-full p-0 sm:size-12',
                    captionsVisible && 'border-ink/40 bg-secondary',
                  )}
                >
                  <ClosedCaptioning weight={captionsVisible ? 'fill' : 'bold'} className="size-5" />
                </Button>
                <Button
                  variant="destructive"
                  title="End interview"
                  aria-label="End interview"
                  onClick={() => setEndOpen(true)}
                  className="size-11 shrink-0 rounded-full p-0 sm:size-12"
                >
                  <PhoneDisconnect weight="fill" className="size-5" />
                </Button>
              </div>
              <p className="mt-2 text-center text-xs text-ink-2" aria-live="polite">
                {hint}
              </p>
            </div>
          )}
        </section>

        {/* ─── Transcript (desktop) ─── */}
        <aside
          className="flex min-h-0 flex-col rounded-3xl border bg-card shadow-soft max-lg:hidden"
          aria-label="Live transcript"
        >
          <div className="flex items-center justify-between border-b px-5 py-4">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold">
              Live transcript {!ended && phase !== 'connecting' && <LiveDot />}
            </h2>
            <span className="text-xs text-ink-3">
              {transcript.length} {transcript.length === 1 ? 'turn' : 'turns'}
            </span>
          </div>
          <TranscriptList
            items={transcript}
            live={live}
            phase={phase}
            className="flex-1 px-5 py-4"
          />
        </aside>
      </main>

      <Dialog open={endOpen} onOpenChange={setEndOpen}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">End the interview?</DialogTitle>
            <DialogDescription>
              We&apos;ll build your feedback report from what you&apos;ve said so far.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-6 rounded-2xl bg-secondary/70 p-3 text-sm">
            <div>
              <div className="text-xs text-ink-3">Time</div>
              <div className="font-mono font-semibold">{time}</div>
            </div>
            <div>
              <div className="text-xs text-ink-3">Answers</div>
              <div className="font-semibold">{answers}</div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setEndOpen(false)}>
              Keep going
            </Button>
            <Button variant="destructive" onClick={endSession}>
              <PhoneDisconnect weight="fill" /> End interview
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TranscriptList({
  items,
  live,
  phase,
  className,
}: {
  items: TranscriptTurn[];
  live: TranscriptTurn | null;
  phase: SessionPhase;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const liveLen = live?.text.length ?? 0;

  // Keep the newest line in view without scrolling the whole page.
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [items.length, liveLen]);

  const all = live ? [...items, live] : items;
  return (
    <div ref={ref} className={cn('overflow-y-auto', className)}>
      {all.length === 0 && (
        <p className="text-sm text-ink-3">
          {phase === 'connecting' || phase === 'greeting'
            ? 'Connecting to interviewer…'
            : 'The transcript will appear here.'}
        </p>
      )}
      <div className="flex flex-col gap-3">
        <AnimatePresence initial={false}>
          {all.map((t, i) => {
            const ai = t.speaker === 'ai';
            return (
              <motion.div
                key={i}
                layout="position"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease }}
                className={cn(
                  'flex max-w-[88%] flex-col',
                  ai ? 'self-start' : 'items-end self-end',
                )}
              >
                <span className="mb-1 px-1 text-[11px] font-semibold text-ink-3">
                  {ai ? 'Interviewer' : t.live ? 'You (speaking…)' : 'You'}
                </span>
                <div
                  className={cn(
                    'rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap',
                    ai
                      ? 'rounded-tl-md bg-secondary text-ink'
                      : 'rounded-tr-md border border-[#f5d76e] bg-brand-yellow-soft text-ink',
                    t.live && 'opacity-70',
                  )}
                >
                  {t.text}
                  {t.live && (
                    <span
                      className="ml-0.5 inline-block h-3.5 w-0.5 translate-y-0.5 animate-pulse bg-ink-2"
                      aria-hidden
                    />
                  )}
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}
