'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  ArrowLeft,
  BookOpenText,
  CaretLeft,
  CaretRight,
  CircleNotch,
  Desktop,
  Lightbulb,
  Microphone,
  MicrophoneSlash,
  NotePencil,
  Sparkle,
  Timer,
  WarningOctagon,
} from '@phosphor-icons/react';
import { toast } from 'sonner';

import { cn } from '@/app/src/lib/utils';
import { BrandName, Logo } from '@/app/src/components/app/app-shell';
import { IconTile } from '@/app/src/components/app/bits';
import { celebrate } from '@/app/src/components/app/celebrate';
import { ease } from '@/app/src/components/app/motion';
import { VoiceOrb, type OrbState } from '@/app/src/components/app/voice-orb';
import { Button } from '@/app/src/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/src/components/ui/dialog';
import { ScrollArea } from '@/app/src/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/app/src/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/app/src/components/ui/tabs';
import { Textarea } from '@/app/src/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/app/src/components/ui/tooltip';
import type { Evaluation } from '@/lib/coding/tests';
import { isLangId, LANGS, type LangId } from '../_parts/code-tint';
import { EditorSkeleton } from '../_parts/editor-skeleton';
import { ProblemBody, type CodingProblem } from '../_parts/problem-body';
import {
  chipsSettleMs,
  ResultsPanel,
  type ResultsView,
  type RunOutput,
} from '../_parts/results-panel';

const CodeEditor = dynamic(() => import('@/app/src/components/CodeEditor'), {
  ssr: false,
  loading: () => <EditorSkeleton />,
});

/* ─── Small hooks ─── */
const DESKTOP_MQ = '(min-width: 768px)';
function subscribeMq(cb: () => void) {
  const m = window.matchMedia(DESKTOP_MQ);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
}
function useIsDesktop() {
  return useSyncExternalStore(
    subscribeMq,
    () => window.matchMedia(DESKTOP_MQ).matches,
    () => true,
  );
}

function useTimer() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, []);
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export default function CodingSessionPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const desktop = useIsDesktop();
  const time = useTimer();
  const [micActive, setMicActive] = useState(true);
  const [endOpen, setEndOpen] = useState(false);
  const interviewId = searchParams.get('interviewId');

  const difficulty = (searchParams.get('difficulty') || 'medium') as 'easy' | 'medium' | 'hard';
  const useResume = searchParams.get('useResume') === '1';
  const langParam = searchParams.get('language');

  async function endSession() {
    if (interviewId) {
      await fetch(`/api/interviews/${interviewId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' }),
      }).catch(() => {});
    }
    router.push('/dashboard');
  }

  const [problems, setProblems] = useState<CodingProblem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [language, setLanguage] = useState<LangId>(isLangId(langParam) ? langParam : 'python');
  const [runOutput, setRunOutput] = useState<RunOutput | null>(null);
  const [running, setRunning] = useState(false);
  const [hints, setHints] = useState<string[]>([]);
  const [hintLoading, setHintLoading] = useState(false);
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [evalLoading, setEvalLoading] = useState(false);
  const [view, setView] = useState<ResultsView>('idle');
  const [tab, setTab] = useState('problem');
  const [notes, setNotes] = useState('');

  const currentProblem = problems[currentIndex] ?? null;
  const hint = hints.at(-1) ?? null;

  useEffect(() => {
    // The round never started, so remove its interview row; otherwise it shows
    // in history as an empty "in progress" session. The server only deletes a
    // session with no turns, submissions or feedback.
    function discardEmptySession() {
      if (!interviewId) return;
      fetch(`/api/interviews/${interviewId}`, { method: 'DELETE', keepalive: true }).catch(() => {});
    }

    async function fetchProblems() {
      try {
        const res = await fetch('/api/problems/select', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ difficulty, count: 2, useResume }),
        });
        // Only problems from our bank: the server grades by problemId.
        if (!res.ok) throw new Error('Failed to load problems');
        const data = await res.json();
        setProblems(data.problems);
        if (data.problems.length === 0) discardEmptySession();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load problems');
        discardEmptySession();
      } finally {
        setLoading(false);
      }
    }
    fetchProblems();
  }, [difficulty, useResume, interviewId]);

  // Switching problems clears the editor and the previous results.
  function goToProblem(index: number) {
    if (index === currentIndex) return;
    setCurrentIndex(index);
    setCode('');
    setHints([]);
    setEvaluation(null);
    setEvalError(null);
    setRunOutput(null);
    setView('idle');
    setTab('problem');
  }

  const requestHint = useCallback(async () => {
    if (!currentProblem || hintLoading) return;
    setHintLoading(true);
    try {
      const res = await fetch('/api/problems/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problemId: currentProblem.id,
          userCode: code,
          hintLevel: hint ? 'medium' : 'gentle',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.hint === 'string') setHints((h) => [...h, data.hint]);
      }
    } catch {
      // silent failure for hints
    } finally {
      setHintLoading(false);
    }
  }, [currentProblem, code, hint, hintLoading]);

  const runCode = useCallback(async () => {
    if (!currentProblem || running || evalLoading) return;
    setRunning(true);
    setRunOutput(null);
    setView('run');
    try {
      const res = await fetch('/api/problems/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          language,
          problemId: currentProblem.id,
          interviewId,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setRunOutput(data);
      } else {
        const err = await res.json().catch(() => ({ error: 'Execution failed' }));
        setRunOutput({ stdout: '', stderr: err.error || 'Execution failed', failed: 'server' });
      }
    } catch {
      setRunOutput({
        stdout: '',
        stderr: 'Network error — could not reach execution server',
        failed: 'network',
      });
    } finally {
      setRunning(false);
    }
  }, [currentProblem, code, language, interviewId, running, evalLoading]);

  const submitCode = useCallback(async () => {
    if (!currentProblem || evalLoading || running) return;
    setEvalLoading(true);
    setEvalError(null);
    setView('submit');
    try {
      const res = await fetch('/api/problems/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problemId: currentProblem.id,
          code,
          language,
          interviewId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const ev: Evaluation = data.evaluation;
        setEvaluation(ev);
        const j = ev?.judge;
        // Celebrate real wins only: every test, hidden ones included, passed.
        if (j && j.allPassed && !j.compileError && j.testsTotal > 0) {
          window.setTimeout(() => {
            celebrate();
            toast.success(`All ${j.testsTotal} tests passed`, {
              description: 'Nice work. Your review is ready below.',
            });
          }, chipsSettleMs(j.testResults.length));
        }
      } else {
        setEvaluation(null);
        setEvalError(data.error || 'Evaluation failed');
      }
    } catch {
      setEvalError('Network error — could not reach the server');
    } finally {
      setEvalLoading(false);
    }
  }, [currentProblem, code, language, interviewId, evalLoading, running]);

  // Cmd/Ctrl + Enter outside the editor too.
  useEffect(() => {
    if (!desktop) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        runCode();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [desktop, runCode]);

  if (!desktop) {
    return (
      <MotionConfig reducedMotion="user">
        <SmallScreenNotice problem={currentProblem} loading={loading} />
      </MotionConfig>
    );
  }

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center px-4">
        <div className="flex flex-col items-center text-center">
          <VoiceOrb state="thinking" className="size-20" />
          <div className="mt-5 font-display text-lg font-bold">Loading problems...</div>
          <div className="mt-1 text-sm text-ink-3">Selecting problems based on your profile</div>
        </div>
      </main>
    );
  }

  if (error || problems.length === 0 || !currentProblem) {
    return (
      <main className="grid min-h-screen place-items-center px-4">
        <div className="flex max-w-sm flex-col items-center rounded-3xl border bg-card p-8 text-center shadow-soft">
          <IconTile icon={WarningOctagon} tint="bg-brand-pink-soft" size="lg" />
          <h1 className="mt-4 font-display text-xl font-bold">
            {error || 'No problems available'}
          </h1>
          <p className="mt-1 text-sm text-ink-2">Go back and try starting the round again.</p>
          <Button variant="outline" className="mt-5" onClick={() => router.push('/coding')}>
            <ArrowLeft weight="bold" /> Go back
          </Button>
        </div>
      </main>
    );
  }

  const orb: OrbState = !micActive
    ? 'idle'
    : running || evalLoading || hintLoading
      ? 'thinking'
      : 'listening';
  const orbLabel = !micActive ? 'Mic off' : orb === 'thinking' ? 'Thinking' : 'Mic on';
  const file = LANGS.find((l) => l.id === language)?.file ?? 'solution.py';
  const tabs = [
    { v: 'problem', label: 'Problem', icon: BookOpenText },
    { v: 'hints', label: 'Hints', icon: Lightbulb },
    { v: 'notes', label: 'Notes', icon: NotePencil },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-screen flex-col overflow-hidden">
        {/* ─── Top bar ─── */}
        <header className="z-20 flex h-14 shrink-0 items-center gap-3 border-b bg-card/90 px-4 backdrop-blur">
          <Link href="/dashboard" className="flex items-center gap-2" aria-label="InterviewAI home">
            <Logo />
            <BrandName className="hidden xl:inline-flex" />
          </Link>
          <span className="h-6 w-px bg-line" />
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              title="Previous problem"
              aria-label="Previous problem"
              disabled={currentIndex === 0}
              onClick={() => goToProblem(Math.max(0, currentIndex - 1))}
            >
              <CaretLeft weight="bold" />
            </Button>
            <span className="min-w-28 text-center text-sm font-semibold">
              Problem {currentIndex + 1}{' '}
              <span className="font-normal text-ink-3">of {problems.length}</span>
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              title="Next problem"
              aria-label="Next problem"
              disabled={currentIndex === problems.length - 1}
              onClick={() => goToProblem(Math.min(problems.length - 1, currentIndex + 1))}
            >
              <CaretRight weight="bold" />
            </Button>
          </div>

          <span
            className="flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 font-mono text-sm font-semibold tabular-nums"
            aria-label="Time elapsed"
          >
            <Timer weight="duotone" className="size-4 text-brand-pink" />
            {time}
          </span>

          <div className="ml-auto flex items-center gap-2">
            <Select value={language} onValueChange={(v) => isLangId(v) && setLanguage(v)}>
              <SelectTrigger size="sm" className="w-32 bg-card" aria-label="Language">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LANGS.map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    {l.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex items-center gap-2 rounded-full border bg-card py-1 pr-3 pl-1">
              <VoiceOrb state={orb} className="size-9" />
              <div className="leading-tight">
                <div className="text-xs font-semibold">AI Interviewer</div>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={orbLabel}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className={cn('text-[11px]', micActive ? 'text-ink-3' : 'text-fail')}
                  >
                    {orbLabel}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-pressed={!micActive}
                  aria-label={micActive ? 'Mute mic' : 'Unmute mic'}
                  onClick={() => {
                    setMicActive((m) => !m);
                    toast(micActive ? 'Mic muted' : 'Mic on');
                  }}
                  className={cn(
                    !micActive && 'border-fail/40 bg-[#fde8e8] text-fail hover:bg-[#fbdada]',
                  )}
                >
                  {micActive ? <Microphone weight="duotone" /> : <MicrophoneSlash weight="bold" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{micActive ? 'Mute mic' : 'Unmute mic'}</TooltipContent>
            </Tooltip>

            <Button variant="destructive" size="sm" onClick={() => setEndOpen(true)}>
              End interview
            </Button>
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-[38%_1fr]">
          {/* ─── Left: problem / hints / notes ─── */}
          <section className="flex min-h-0 flex-col border-r bg-card">
            <Tabs value={tab} onValueChange={setTab} className="min-h-0 flex-1 gap-0">
              <TabsList
                variant="line"
                className="h-12 w-full justify-start gap-1 rounded-none border-b px-3"
              >
                {tabs.map((t) => (
                  <TabsTrigger
                    key={t.v}
                    value={t.v}
                    className="relative h-full flex-none px-3 after:hidden data-[state=active]:text-ink"
                  >
                    <t.icon weight={tab === t.v ? 'fill' : 'duotone'} />
                    {t.label}
                    {t.v === 'hints' && hints.length > 0 && (
                      <span className="rounded-full bg-brand-yellow px-1.5 text-[10px] font-bold text-ink">
                        {hints.length}
                      </span>
                    )}
                    {tab === t.v && (
                      <motion.span
                        layoutId="ide-tab"
                        className="absolute inset-x-2 -bottom-px h-[3px] rounded-full bg-ink"
                        transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                      />
                    )}
                  </TabsTrigger>
                ))}
              </TabsList>

              <TabsContent value="problem" className="min-h-0 flex-1">
                <ScrollArea className="h-full">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={currentProblem.id}
                      initial={{ opacity: 0, x: 12 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -12 }}
                      transition={{ duration: 0.25, ease }}
                      className="p-6"
                    >
                      <ProblemBody problem={currentProblem} />
                    </motion.div>
                  </AnimatePresence>
                </ScrollArea>
              </TabsContent>

              <TabsContent value="hints" className="min-h-0 flex-1">
                <ScrollArea className="h-full">
                  <div className="p-6">
                    <h3 className="font-display text-lg font-bold">Stuck? Ask for a nudge.</h3>
                    <p className="mt-1 text-sm text-ink-2">
                      The AI reads your current code and gives a hint. Each one gets more specific.
                    </p>
                    <div className="mt-5 space-y-3">
                      <AnimatePresence initial={false}>
                        {hints.map((h, i) => (
                          <motion.div
                            key={`${currentProblem.id}-${i}`}
                            initial={{ opacity: 0, y: 10, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            transition={{ duration: 0.35, ease }}
                            className="rounded-2xl border border-[#f5d76e] bg-brand-yellow-soft p-4"
                          >
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#7a5b00]">
                              <Lightbulb weight="fill" className="size-4" /> Hint {i + 1}
                            </div>
                            <p className="mt-1.5 text-sm whitespace-pre-wrap text-ink">{h}</p>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>
                    <Button
                      variant={hints.length === 0 ? 'default' : 'outline'}
                      className="mt-4"
                      onClick={requestHint}
                      disabled={hintLoading}
                    >
                      {hintLoading ? (
                        <>
                          <CircleNotch weight="bold" className="animate-spin" /> Thinking...
                        </>
                      ) : hints.length === 0 ? (
                        <>
                          <Lightbulb weight="duotone" /> Get hint
                        </>
                      ) : (
                        <>
                          <Sparkle weight="duotone" /> More help
                        </>
                      )}
                    </Button>
                  </div>
                </ScrollArea>
              </TabsContent>

              <TabsContent value="notes" className="flex min-h-0 flex-1 flex-col p-6">
                <h3 className="font-display text-lg font-bold">Scratch notes</h3>
                <p className="mt-1 text-sm text-ink-2">
                  Only you see these, and they are not saved. Jot edge cases before you code.
                </p>
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={'e.g. empty input\nnegative numbers\nduplicates'}
                  className="mt-4 min-h-0 flex-1 resize-none bg-paper/60 font-mono text-sm"
                  aria-label="Scratch notes"
                />
              </TabsContent>
            </Tabs>
          </section>

          {/* ─── Right: editor + results ─── */}
          <section className="flex min-h-0 flex-col bg-paper">
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex h-10 shrink-0 items-end gap-2 border-b bg-secondary/70 px-3">
                <span className="-mb-px rounded-t-lg border border-b-[#FFFDF7] bg-[#FFFDF7] px-3 py-1.5 font-mono text-xs font-medium">
                  {file}
                </span>
                <span className="mb-2.5 ml-auto text-xs text-ink-3">stdin → stdout</span>
              </div>
              <div className="min-h-0 flex-1">
                <CodeEditor
                  value={code}
                  onChange={setCode}
                  language={language}
                  onRun={runCode}
                  loading={<EditorSkeleton />}
                />
              </div>
            </div>

            <ResultsPanel
              view={view}
              running={running}
              evaluating={evalLoading}
              runOutput={runOutput}
              evaluation={evaluation}
              evalError={evalError}
              onRun={runCode}
              onSubmit={submitCode}
            />
          </section>
        </div>

        <Dialog open={endOpen} onOpenChange={setEndOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="font-display text-xl">End the round now?</DialogTitle>
              <DialogDescription>
                We will mark this round as completed and take you back to the dashboard. You cannot
                come back to it.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">Keep going</Button>
              </DialogClose>
              <Button variant="destructive" onClick={endSession}>
                End interview
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MotionConfig>
  );
}

/* ─── Below md: friendly notice ─── */
function SmallScreenNotice({
  problem,
  loading,
}: {
  problem: CodingProblem | null;
  loading: boolean;
}) {
  const [reading, setReading] = useState(false);
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-4 py-6">
      <Link href="/dashboard" className="flex items-center gap-2">
        <Logo />
        <BrandName />
      </Link>
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease }}
        className="mt-10 rounded-3xl border bg-card p-6 text-center shadow-soft"
      >
        <motion.div
          className="mx-auto w-fit"
          animate={{ y: [0, -6, 0] }}
          transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
        >
          <IconTile icon={Desktop} tint="bg-brand-pink-soft" size="lg" />
        </motion.div>
        <h1 className="mt-4 font-display text-2xl font-bold">Grab a bigger screen</h1>
        <p className="mt-2 text-ink-2">
          The coding round needs a bigger screen. Open it on a laptop or desktop.
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <Button asChild variant="pop" size="lg">
            <Link href="/dashboard">
              <ArrowLeft weight="bold" /> Back to dashboard
            </Link>
          </Button>
          <Button
            variant="outline"
            size="lg"
            onClick={() => setReading((r) => !r)}
            aria-expanded={reading}
            disabled={!problem}
          >
            {loading ? (
              <CircleNotch weight="bold" className="animate-spin" />
            ) : (
              <BookOpenText weight="duotone" />
            )}{' '}
            {reading ? 'Hide the problem' : 'Read the problem first'}
          </Button>
        </div>
      </motion.div>

      <AnimatePresence initial={false}>
        {reading && problem && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.35, ease }}
            className="overflow-hidden"
          >
            <div className="mt-4 rounded-3xl border bg-card p-5 shadow-soft">
              <ProblemBody problem={problem} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
