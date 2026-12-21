'use client';
// Voice interview room v2 (T12) on the LiveKit client. The worker (agent/)
// does turn-taking, barge-in and idle handling; this page shows what is
// happening and gives the candidate a way out of every stuck spot: repeat
// the question, type instead, mute, reconnect, end.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowClockwise,
  ArrowRight,
  ChatText,
  CircleNotch,
  ClosedCaptioning,
  Headphones,
  Keyboard,
  Microphone,
  MicrophoneSlash,
  PaperPlaneRight,
  PhoneDisconnect,
  SpeakerHigh,
  WarningCircle,
  WifiLow,
  X,
} from '@phosphor-icons/react';
import { toast } from 'sonner';

import { BrandName, Logo } from '@/app/src/components/app/app-shell';
import { LiveDot } from '@/app/src/components/app/bits';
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
import { GREETING_USER_MESSAGE } from '@/lib/interview/prompt';
import { latestLine, type CaptionLine } from '@/lib/voice/captions';
import { percentile } from '@/lib/voice/timing';
import { roleLabel } from '../../_parts/roles';
import { useInterviewRoom, type Levels, type Quality } from './use-interview-room';

type Turn = { key: string; speaker: 'ai' | 'you'; text: string; live?: boolean; typed?: boolean };

type Display =
  | 'connecting'
  | 'reconnecting'
  | 'speaking'
  | 'thinking'
  | 'you'
  | 'listening'
  | 'ended';

const ORB: Record<Display, OrbState> = {
  connecting: 'idle',
  reconnecting: 'idle',
  speaking: 'talking',
  thinking: 'thinking',
  you: 'listening',
  listening: 'listening',
  ended: 'idle',
};

const STATUS: Record<Display, { text: string; tone: string; dot: string }> = {
  connecting: { text: 'Connecting…', tone: 'bg-card text-ink-2', dot: 'bg-ink-3' },
  reconnecting: { text: 'Reconnecting…', tone: 'bg-card text-ink-2', dot: 'bg-ink-3' },
  speaking: { text: 'Interviewer is speaking', tone: 'bg-brand-blue text-white', dot: 'bg-white' },
  thinking: { text: 'Thinking…', tone: 'bg-brand-violet text-white', dot: 'bg-white' },
  you: { text: "You're speaking", tone: 'bg-brand-lime text-ink', dot: 'bg-ink' },
  listening: { text: 'Listening…', tone: 'bg-brand-yellow text-ink', dot: 'bg-ink' },
  ended: { text: 'Interview ended', tone: 'bg-ink text-white', dot: 'bg-brand-lime' },
};

const EARPHONES_KEY = 'interviewai.earphones-tip-dismissed';
const noop = () => {};
const noopSubscribe = () => noop;
const earTipDismissed = () => {
  try {
    return localStorage.getItem(EARPHONES_KEY) === '1';
  } catch {
    return false;
  }
};

export function VoiceSession({ onUnavailable }: { onUnavailable: () => void }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const interviewId = searchParams.get('interviewId');
  const debug = searchParams.get('debug') === '1';
  const roleName = roleLabel(searchParams.get('role'));
  const typeName = searchParams.get('type') === 'coding' ? 'Coding' : 'Tech screen';

  const [gaps, setGaps] = useState<number[]>([]);
  const onHeardGap = useCallback(
    (ms: number, quality: Quality) => {
      setGaps((g) => [...g, ms]);
      if (!interviewId) return;
      void fetch('/api/voice/heard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ interviewId, heardMs: ms, quality }),
        keepalive: true,
      }).catch(noop);
    },
    [interviewId],
  );
  const room = useInterviewRoom(interviewId, { onHeardGap });

  const [captionsOn, setCaptionsOn] = useState(true);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const [endOpen, setEndOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [repeatBusy, setRepeatBusy] = useState(false);
  const earTipSeen = useSyncExternalStore(noopSubscribe, earTipDismissed, () => true);
  const [earTipClosed, setEarTipClosed] = useState(false);
  const earTip = !earTipSeen && !earTipClosed;
  const [history, setHistory] = useState<Turn[]>([]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [plannedMin, setPlannedMin] = useState<number | null>(null);

  useEffect(() => {
    if (room.status === 'unavailable') onUnavailable();
  }, [room.status, onUnavailable]);

  const dismissEarTip = () => {
    setEarTipClosed(true);
    try {
      localStorage.setItem(EARPHONES_KEY, '1');
    } catch {}
  };

  // Saved turns (a reload or a rejoin carries on from the last saved turn),
  // and the clock from when the round started.
  useEffect(() => {
    if (!interviewId || room.joinCount === 0) return;
    let cancelled = false;
    void fetch(`/api/interviews/${interviewId}/transcripts`)
      .then((r) => (r.ok ? r.json() : { transcript: [] }))
      .then((d: { transcript: { turn_index: number; speaker: string; text: string }[] }) => {
        if (cancelled) return;
        setHistory(
          d.transcript
            .filter((t) => t.speaker !== 'system')
            .filter((t) => !(t.speaker === 'user' && t.text === GREETING_USER_MESSAGE))
            .map((t) => ({
              key: `db-${t.turn_index}`,
              speaker: t.speaker === 'ai' ? 'ai' : 'you',
              text: t.text,
            })),
        );
      })
      .catch(noop);
    void fetch(`/api/interviews/${interviewId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d?.interview) return;
        const i = d.interview;
        setStartedAt(i.round_state?.startedAt ?? Date.now());
        const total = i.context_pack?.plan?.totalBudgetSec;
        if (typeof total === 'number') setPlannedMin(Math.round(total / 60));
      })
      .catch(noop);
    return () => {
      cancelled = true;
    };
  }, [interviewId, room.joinCount]);

  const ended = room.status === 'ended';
  const time = useClock(startedAt, !ended && room.status !== 'error');

  // The worker said goodbye (or the interview was already over): go to feedback.
  useEffect(() => {
    if (!ended || !interviewId) return;
    void room.leave();
    const id = window.setTimeout(() => router.push(`/interview/${interviewId}/feedback`), 2500);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended, interviewId]);

  async function endSession() {
    setEnding(true);
    setEndOpen(false);
    if (interviewId) {
      await fetch(`/api/interviews/${interviewId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' }),
      }).catch(noop);
    }
    await room.leave();
    router.push(interviewId ? `/interview/${interviewId}/feedback` : '/dashboard');
  }

  async function repeatQuestion() {
    setRepeatBusy(true);
    const r = await room.repeat();
    setRepeatBusy(false);
    if (r === 'busy') toast('One moment', { description: 'Wait for the interviewer to finish.' });
    else if (r === 'nothing') toast('Nothing to repeat yet');
    else if (r === 'error')
      toast.error('Could not reach the interviewer', { description: 'Try again in a moment.' });
  }

  async function sendDraft(e?: React.FormEvent) {
    e?.preventDefault();
    const text = draft.trim();
    if (!text) return;
    if (await room.sendText(text)) setDraft('');
    else toast.error('Not sent', { description: 'Check your connection and try again.' });
  }

  // ─── derived ───
  const display: Display = ended
    ? 'ended'
    : room.status === 'reconnecting'
      ? 'reconnecting'
      : room.status !== 'live' ||
          !room.agentPresent ||
          room.agentState === 'initializing' ||
          !room.agentState
        ? 'connecting'
        : room.agentState === 'speaking'
          ? 'speaking'
          : room.agentState === 'thinking'
            ? 'thinking'
            : room.userSpeaking && room.micEnabled
              ? 'you'
              : 'listening';

  const turns: Turn[] = useMemo(() => {
    // "Repeat question" and a rejoin's replay say the last line again: show it once.
    const out: Turn[] = [];
    for (const t of [...history, ...room.lines.map(lineToTurn)]) {
      const prev = out.at(-1);
      if (t.speaker === 'ai' && prev?.speaker === 'ai' && norm(prev.text) === norm(t.text))
        continue;
      out.push(t);
    }
    return out;
  }, [history, room.lines]);
  const aiLine = latestLine(room.lines, 'ai');
  const youLine = latestLine(room.lines, 'you');
  const lastAiText =
    aiLine?.text ?? [...history].reverse().find((t) => t.speaker === 'ai')?.text ?? '';
  const answers = turns.filter((t) => t.speaker === 'you').length;
  const feedbackHref = interviewId ? `/interview/${interviewId}/feedback` : '/dashboard';
  const canAct = room.status === 'live' && room.agentPresent && !ended;
  const warmUp = room.phase === 'warm_up';
  const weak = room.quality === 'poor' || room.quality === 'lost';

  const hint = !interviewId
    ? 'This link has no interview attached.'
    : room.micIssue
      ? 'Your mic is not working. You can still answer with "Type".'
      : !room.micEnabled
        ? 'Your mic is muted. Unmute to answer out loud, or type.'
        : display === 'speaking'
          ? 'You can cut in any time, just start talking.'
          : display === 'listening' || display === 'you'
            ? 'Answer out loud. Take your time; pauses are fine.'
            : display === 'thinking'
              ? 'The interviewer is thinking about your answer…'
              : 'Getting your interviewer ready…';

  if (room.status === 'error') {
    return (
      <CenteredCard>
        <WarningCircle weight="duotone" className="mx-auto size-10 text-[#9d174d]" />
        <div className="mt-3 font-display text-lg font-bold">
          {room.error === 'not_found'
            ? 'Interview not found'
            : room.error === 'unauthorized'
              ? 'Please sign in again'
              : "We couldn't connect"}
        </div>
        <p className="mt-1 text-sm text-ink-2">
          {room.error === 'connect_failed'
            ? 'Check your internet connection. Your interview so far is saved.'
            : 'Start a new interview from the setup page.'}
        </p>
        <div className="mt-4 grid gap-2">
          {room.error === 'connect_failed' && (
            <Button variant="pop" onClick={room.retry}>
              <ArrowClockwise weight="bold" /> Try again
            </Button>
          )}
          <Button asChild variant="outline">
            <Link href="/interview">Back to setup</Link>
          </Button>
        </div>
      </CenteredCard>
    );
  }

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
        {weak && !ended && (
          <span
            className="flex items-center gap-1 rounded-full border border-[#f9b4dc] bg-brand-pink-soft px-2 py-1 text-xs font-semibold text-[#9d174d]"
            title="Weak connection"
          >
            <WifiLow weight="bold" className="size-4" />
            <span className="max-sm:hidden">Weak connection</span>
          </span>
        )}
        <div
          className="flex items-center gap-2 rounded-full border bg-card px-2.5 py-1 font-mono text-sm tabular-nums"
          aria-label={`Time ${time}`}
        >
          {display === 'connecting' || ended ? (
            <span className="size-2 rounded-full bg-ink-3" />
          ) : (
            <LiveDot />
          )}
          {time}
          {plannedMin && <span className="text-ink-3 max-sm:hidden">/ {plannedMin}:00</span>}
        </div>
        <Button
          variant="destructive"
          size="sm"
          onClick={() => setEndOpen(true)}
          disabled={ended || ending}
        >
          End
        </Button>
      </header>

      {/* ─── Banners ─── */}
      <AnimatePresence initial={false}>
        {room.status === 'reconnecting' && (
          <Banner
            key="reconnecting"
            tone="warn"
            icon={<CircleNotch className="size-4 animate-spin" weight="bold" />}
          >
            Connection dropped. Reconnecting… Your answers so far are saved.
          </Banner>
        )}
        {weak && room.status === 'live' && (
          <Banner key="weak" tone="warn" icon={<WifiLow weight="bold" className="size-4" />}>
            Your connection is weak, so the interviewer may lag or cut out. Move closer to your
            Wi-Fi or switch networks.
          </Banner>
        )}
        {room.agentSlow && (
          <Banner
            key="slow"
            tone="warn"
            icon={<CircleNotch className="size-4 animate-spin" weight="bold" />}
          >
            The interviewer is taking longer than usual to join.{' '}
            <Link
              href={`/interview/session?${legacyQuery(searchParams)}`}
              className="font-semibold underline"
            >
              Use the basic mode instead
            </Link>
          </Banner>
        )}
        {room.micIssue && (
          <Banner
            key="mic"
            tone="error"
            icon={<MicrophoneSlash weight="bold" className="size-4" />}
          >
            {room.micIssue === 'blocked'
              ? 'Mic access is blocked. Allow it from the lock icon in the address bar, then reload. You can type your answers meanwhile.'
              : room.micIssue === 'missing'
                ? 'No microphone found. Plug in a headset, or type your answers.'
                : "We couldn't open your mic. You can type your answers."}
          </Banner>
        )}
      </AnimatePresence>

      {/* ─── Stage + transcript ─── */}
      {/* lg: a fixed-height row. As a flex-1 item its height would be ignored and
          the row would grow with the transcript; flex-none keeps the height, and
          the minmax(0,1fr) row lets the transcript scroll inside it. */}
      <main className="mx-auto grid w-full max-w-[1320px] flex-1 gap-6 p-3 sm:p-6 lg:h-[calc(100dvh-3.5rem)] lg:flex-none lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[minmax(0,1fr)]">
        <section
          aria-label="Interview stage"
          className="relative flex min-h-[calc(100dvh-5.5rem)] flex-col overflow-hidden rounded-3xl border bg-gradient-to-br from-brand-blue-soft via-brand-violet-soft to-brand-pink-soft shadow-soft lg:min-h-0"
        >
          <div className="flex items-center justify-between gap-2 p-3 sm:p-4">
            <span className="flex items-center gap-2">
              <span className="rounded-full bg-card/70 px-2.5 py-1 text-xs font-medium text-ink-2">
                {typeName}
              </span>
              {warmUp && (
                <span className="rounded-full border-2 border-ink bg-brand-yellow px-2.5 py-0.5 text-xs font-bold">
                  Warm-up · not scored
                </span>
              )}
            </span>
            <Drawer>
              <DrawerTrigger asChild>
                <Button variant="outline" size="sm" className="bg-card/80 lg:hidden">
                  <ChatText weight="duotone" /> Transcript
                  <span className="rounded-md bg-secondary px-1.5 font-mono text-[11px]">
                    {turns.length}
                  </span>
                </Button>
              </DrawerTrigger>
              <DrawerContent className="max-h-[85dvh] rounded-t-3xl">
                <DrawerHeader className="text-left">
                  <DrawerTitle className="font-display text-lg">Live transcript</DrawerTitle>
                  <DrawerDescription>Everything said so far in this interview.</DrawerDescription>
                </DrawerHeader>
                <TranscriptList items={turns} className="h-[60dvh] min-h-0 px-4 pb-6" />
              </DrawerContent>
            </Drawer>
          </div>

          {earTip && !ended && (
            <div className="mx-3 flex items-start gap-3 rounded-2xl border bg-card/90 p-3 text-sm shadow-soft sm:mx-4">
              <Headphones weight="duotone" className="mt-0.5 size-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">Use earphones if you can</div>
                <div className="text-xs text-ink-2">
                  On laptop speakers the interviewer can hear itself and stop mid-sentence.
                </div>
              </div>
              <button
                type="button"
                onClick={dismissEarTip}
                aria-label="Dismiss"
                className="rounded-full p-1 text-ink-3 hover:bg-secondary hover:text-ink"
              >
                <X weight="bold" className="size-4" />
              </button>
            </div>
          )}

          {/* centre */}
          <div className="flex flex-1 flex-col items-center justify-center px-4 py-6 sm:py-8">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={display}
                initial={{ opacity: 0, y: 6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.96 }}
                transition={{ duration: 0.2, ease }}
                className={cn(
                  'inline-flex items-center gap-2 rounded-full border-2 border-ink px-3.5 py-1.5 text-sm font-semibold shadow-pop-sm',
                  STATUS[display].tone,
                )}
                role="status"
                aria-live="polite"
              >
                {display === 'connecting' || display === 'reconnecting' ? (
                  <CircleNotch weight="bold" className="size-4 animate-spin" />
                ) : (
                  <span className={cn('size-2 rounded-full', STATUS[display].dot)} />
                )}
                {STATUS[display].text}
              </motion.div>
            </AnimatePresence>

            <motion.div
              animate={{ scale: ended ? 0.7 : 1 }}
              transition={{ duration: 0.5, ease }}
              className="relative my-6 w-[min(64vw,300px)] sm:my-8 lg:w-[min(30vh,320px)] xl:w-[min(36vh,340px)]"
            >
              <LiveOrb state={ORB[display]} levelsRef={room.levelsRef} />
              {room.audioBlocked && !ended && (
                <div className="absolute inset-0 grid place-items-center">
                  <Button variant="pop" size="lg" onClick={room.startAudio}>
                    <SpeakerHigh weight="fill" /> Tap to turn on sound
                  </Button>
                </div>
              )}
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
                  {room.endedReason === 'idle'
                    ? 'The interview ended after a long silence. '
                    : room.endedReason === 'time_cap'
                      ? 'The interview reached its time limit. '
                      : ''}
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
              <div className="flex min-h-[6.5rem] max-w-xl flex-col items-center justify-start gap-2 text-center">
                {!interviewId ? (
                  <span className="text-sm text-ink-2">
                    Start an interview from the{' '}
                    <Link href="/interview" className="font-semibold text-ink underline">
                      setup page
                    </Link>
                    .
                  </span>
                ) : !captionsOn ? (
                  <span className="text-sm text-ink-3">Captions are off</span>
                ) : display === 'you' && youLine && !youLine.final ? (
                  <p className="text-base leading-relaxed text-ink-2 italic">
                    &ldquo;{youLine.text}&rdquo;
                  </p>
                ) : lastAiText ? (
                  <p className="font-display text-lg leading-snug font-semibold text-ink sm:text-xl">
                    {lastAiText}
                  </p>
                ) : (
                  <span className="text-sm text-ink-2">
                    {display === 'connecting'
                      ? 'Connecting to your interviewer…'
                      : 'Speak your answer…'}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* controls */}
          {!ended && (
            <div className="p-3 sm:p-4">
              {typing && (
                <form
                  onSubmit={sendDraft}
                  className="mx-auto mb-2 flex w-full max-w-xl items-end gap-2 rounded-2xl border bg-card/90 p-2 shadow-soft"
                >
                  <textarea
                    autoFocus
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void sendDraft();
                      }
                    }}
                    rows={2}
                    maxLength={4000}
                    placeholder="Type your answer, then press Enter"
                    aria-label="Type your answer"
                    className="min-h-11 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none"
                  />
                  <Button
                    type="submit"
                    variant="pop"
                    disabled={!draft.trim() || !canAct}
                    aria-label="Send answer"
                  >
                    <PaperPlaneRight weight="bold" />
                  </Button>
                </form>
              )}
              <div className="mx-auto flex w-fit max-w-full items-center gap-2 rounded-2xl border bg-card/85 p-2 shadow-soft backdrop-blur">
                <RoundButton
                  label={room.micEnabled ? 'Mute mic' : 'Unmute mic'}
                  pressed={!room.micEnabled}
                  onClick={() => void room.setMicEnabled(!room.micEnabled)}
                  danger={!room.micEnabled || !!room.micIssue}
                >
                  {room.micEnabled && !room.micIssue ? (
                    <Microphone weight="bold" className="size-5" />
                  ) : (
                    <MicrophoneSlash weight="bold" className="size-5" />
                  )}
                </RoundButton>
                <Button
                  variant="outline"
                  onClick={repeatQuestion}
                  disabled={
                    !canAct || repeatBusy || display === 'speaking' || display === 'thinking'
                  }
                  className="h-11 rounded-full px-4 sm:h-12"
                  title="Hear the last question again"
                >
                  <ArrowClockwise weight="bold" />
                  <span className="max-sm:hidden">Repeat question</span>
                  <span className="sm:hidden">Repeat</span>
                </Button>
                <RoundButton
                  label={typing ? 'Hide typing' : 'Type instead'}
                  pressed={typing}
                  onClick={() => setTyping((t) => !t)}
                >
                  <Keyboard weight={typing ? 'fill' : 'bold'} className="size-5" />
                </RoundButton>
                <RoundButton
                  label="Toggle captions"
                  pressed={captionsOn}
                  onClick={() => setCaptionsOn((c) => !c)}
                >
                  <ClosedCaptioning weight={captionsOn ? 'fill' : 'bold'} className="size-5" />
                </RoundButton>
                <Button
                  variant="destructive"
                  title="End interview"
                  aria-label="End interview"
                  onClick={() => setEndOpen(true)}
                  disabled={ending}
                  className="size-11 shrink-0 rounded-full p-0 sm:size-12"
                >
                  <PhoneDisconnect weight="fill" className="size-5" />
                </Button>
              </div>
              <p className="mt-2 text-center text-xs text-ink-2" aria-live="polite">
                {hint}
              </p>
              {debug && (
                <p className="mt-1 text-center font-mono text-[11px] text-ink-3">
                  heard v2v: n={gaps.length} last={gaps.at(-1) ?? '–'} p50=
                  {percentile(gaps, 50) ?? '–'} p95={percentile(gaps, 95) ?? '–'} ms · net{' '}
                  {room.quality}
                </p>
              )}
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
              Live transcript {!ended && display !== 'connecting' && <LiveDot />}
            </h2>
            <span className="text-xs text-ink-3">
              {turns.length} {turns.length === 1 ? 'turn' : 'turns'}
            </span>
          </div>
          <TranscriptList items={turns} className="min-h-0 flex-1 px-5 py-4" />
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

const norm = (t: string) => t.replace(/\s+/g, ' ').trim().toLowerCase();

function lineToTurn(l: CaptionLine): Turn {
  return { key: l.id, speaker: l.speaker, text: l.text, live: !l.final, typed: l.typed };
}

function legacyQuery(params: URLSearchParams): string {
  const q = new URLSearchParams(params);
  q.set('legacy', '1');
  return q.toString();
}

/** mm:ss since `startedAt` (the round's start), ticking while `running`. */
function useClock(startedAt: number | null, running: boolean): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);
  const sec = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

/** The orb, driven by the real mic and interviewer levels. Re-renders itself, not the page. */
function LiveOrb({ state, levelsRef }: { state: OrbState; levelsRef: React.RefObject<Levels> }) {
  const [levels, setLevels] = useState<Levels>({ mic: 0, agent: 0 });
  useEffect(() => {
    const id = window.setInterval(() => setLevels({ ...levelsRef.current }), 60);
    return () => window.clearInterval(id);
  }, [levelsRef]);
  return <VoiceOrb state={state} inputVolume={levels.mic} outputVolume={levels.agent} />;
}

function RoundButton({
  label,
  pressed,
  danger,
  onClick,
  children,
}: {
  label: string;
  pressed: boolean;
  danger?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      variant="outline"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'size-11 shrink-0 rounded-full p-0 sm:size-12',
        pressed && !danger && 'border-ink/40 bg-secondary',
        danger && 'border-[#f9b4dc] bg-brand-pink-soft text-[#9d174d] hover:bg-brand-pink-soft',
      )}
    >
      {children}
    </Button>
  );
}

function Banner({
  tone,
  icon,
  children,
}: {
  tone: 'warn' | 'error';
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      className={cn(
        'overflow-hidden border-b text-xs font-medium',
        tone === 'warn' ? 'bg-brand-yellow-soft text-ink' : 'bg-brand-pink-soft text-[#9d174d]',
      )}
      role="alert"
    >
      <div className="mx-auto flex max-w-[1320px] items-center justify-center gap-2 px-4 py-2 text-center">
        {icon}
        <span>{children}</span>
      </div>
    </motion.div>
  );
}

function CenteredCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-sm rounded-3xl border bg-card p-6 text-center shadow-soft">
        {children}
      </div>
    </div>
  );
}

function TranscriptList({ items, className }: { items: Turn[]; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const tail = items.at(-1);
  const tailLen = tail?.text.length ?? 0;

  // Keep the newest line in view without scrolling the whole page.
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [items.length, tailLen]);

  return (
    <div ref={ref} className={cn('overflow-y-auto', className)}>
      {items.length === 0 && <p className="text-sm text-ink-3">The transcript will appear here.</p>}
      <div className="flex flex-col gap-3">
        <AnimatePresence initial={false}>
          {items.map((t) => {
            const ai = t.speaker === 'ai';
            return (
              <motion.div
                key={t.key}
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
                  {ai
                    ? 'Interviewer'
                    : t.live
                      ? 'You (speaking…)'
                      : t.typed
                        ? 'You (typed)'
                        : 'You'}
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
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}
