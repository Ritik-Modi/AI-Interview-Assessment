'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import {
  ArrowRight,
  ChatsCircle,
  Check,
  CircleNotch,
  Clock,
  ClockCounterClockwise,
  Lightning,
  Microphone,
  MicrophoneSlash,
  Robot,
  Target,
  UserFocus,
  type Icon,
} from '@phosphor-icons/react';
import { toast } from 'sonner';

import { AppShell } from '@/app/src/components/app/app-shell';
import { IconTile, PageHeader } from '@/app/src/components/app/bits';
import { Reveal, Stagger, StaggerItem, spring } from '@/app/src/components/app/motion';
import { ResumeUpload } from '@/app/src/components/resume/ResumeUpload';
import { Badge } from '@/app/src/components/ui/badge';
import { Button } from '@/app/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/app/src/components/ui/dialog';
import { Skeleton } from '@/app/src/components/ui/skeleton';
import { cn } from '@/app/src/lib/utils';
import { Switch } from '@/app/src/components/ui/switch';
import { DEFAULT_VOICE, voiceFor, type VoiceKey } from '@/lib/voice/voices';
import { MicCheck, type MicResult } from './_parts/mic-check';
import { ROLES } from './_parts/roles';
import { VoicePicker } from './_parts/voice-picker';

type ResumeJson = NonNullable<React.ComponentProps<typeof ResumeUpload>['existingResume']>;

const FEATURES: { icon: Icon; tint: string; title: string; desc: string }[] = [
  {
    icon: UserFocus,
    tint: 'bg-brand-blue-soft',
    title: 'Personalized interviews for your job hunt',
    desc: 'Practice with pre-built interviewers for popular roles or create a custom interview by sharing a job description.',
  },
  {
    icon: Microphone,
    tint: 'bg-brand-violet-soft',
    title: 'A realistic, voice-based interview',
    desc: 'Build confidence by speaking naturally with an AI recruiter as you would in a real recruiter call.',
  },
  {
    icon: ChatsCircle,
    tint: 'bg-brand-pink-soft',
    title: 'Work on behavioral & technical questions that matter',
    desc: 'Refine how you tell stories about your experiences and demonstrate technical thinking in a way interviewers expect.',
  },
  {
    icon: Target,
    tint: 'bg-brand-lime-soft',
    title: 'Improve with clear, actionable feedback',
    desc: 'Build an action plan to improve with specific feedback on your clarity, confidence, and technical skills.',
  },
];

export default function TechnicalScreenPage() {
  const router = useRouter();
  const [roleValue, setRoleValue] = useState(ROLES[0].value);
  const [mic, setMic] = useState<MicResult>('idle');
  const [helpOpen, setHelpOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [voice, setVoice] = useState<VoiceKey>(DEFAULT_VOICE);
  const [warmUp, setWarmUp] = useState(false);
  // undefined = still loading, null = no resume uploaded yet.
  const [resume, setResume] = useState<ResumeJson | null | undefined>(undefined);
  const role = ROLES.find((r) => r.value === roleValue) ?? ROLES[0];

  // Load the latest resume once, then hand it to ResumeUpload so it doesn't fetch again.
  useEffect(() => {
    let cancelled = false;
    fetch('/api/resumes')
      .then((res) => (res.ok ? res.json() : { resumes: [] }))
      .then((data: { resumes?: ResumeJson[] }) => {
        if (!cancelled) setResume(data.resumes?.[0] ?? null);
      })
      .catch(() => {
        if (!cancelled) setResume(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleStart() {
    if (starting) return;
    setStarting(true);
    try {
      const res = await fetch('/api/interviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'technical_screen', role: role.value, voice, warmUp }),
      });
      if (!res.ok) throw new Error('Failed to create interview');
      const { interview } = await res.json();
      router.push(
        `/interview/session?type=technical_screen&role=${encodeURIComponent(role.value)}&interviewId=${interview.id}`,
      );
    } catch {
      setStarting(false);
      toast.error('Could not start the interview', {
        description: 'Please try again in a moment.',
      });
    }
  }

  const resumeReady = resume?.status === 'ready';
  const checklist = [
    { label: role.label, done: true },
    {
      label:
        resume === undefined
          ? 'Checking your resume…'
          : resumeReady
            ? 'Resume attached'
            : resume
              ? 'Resume is still being analysed'
              : 'No resume (questions stay general)',
      done: resumeReady,
    },
    {
      label: mic === 'ok' ? 'Mic works' : mic === 'testing' ? 'Testing mic…' : 'Mic not tested yet',
      done: mic === 'ok',
    },
    { label: `Interviewer voice: ${voiceFor(voice).name}`, done: true },
    ...(warmUp ? [{ label: '3-minute warm-up first', done: true }] : []),
  ];

  return (
    <AppShell crumb="Voice interview">
      <PageHeader
        eyebrow={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Badge variant="blue">
              <Microphone weight="fill" /> Voice interview
            </Badge>
            <span>≈ 30 min · no coding</span>
          </span>
        }
        title={
          <>
            Set up your <span className="hl">mock interview</span>
          </>
        }
        sub="Four quick steps. Pick a role, check your resume, make sure we can hear you, and choose your interviewer."
      />

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* ─── Steps ─── */}
        <Stagger className="grid min-w-0 gap-4" delay={0.05} gap={0.08}>
          {/* 1. Role */}
          <StaggerItem>
            <StepCard
              n={1}
              title="Pick a role"
              sub="The interviewer asks questions for this role."
              done
            >
              <div role="radiogroup" aria-label="Role" className="mt-4 grid gap-3 sm:grid-cols-2">
                {ROLES.map((r) => {
                  const selected = r.value === roleValue;
                  return (
                    <motion.button
                      key={r.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setRoleValue(r.value)}
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.98 }}
                      transition={spring}
                      className={cn(
                        'relative flex items-center gap-3 rounded-2xl border bg-card p-3.5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
                        !selected && 'hover:border-ink/30',
                      )}
                    >
                      {selected && (
                        <motion.span
                          layoutId="role-selected"
                          aria-hidden
                          className="absolute -inset-px rounded-2xl border-2 border-ink shadow-pop-sm"
                          transition={spring}
                        />
                      )}
                      <IconTile icon={r.icon} tint={r.tint} className="relative" />
                      <span className="relative min-w-0 flex-1">
                        <span className="block font-semibold">{r.label}</span>
                        <span className="block truncate text-xs text-ink-3">{r.note}</span>
                      </span>
                      <span
                        className={cn(
                          'relative grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors',
                          selected ? 'border-ink bg-brand-yellow' : 'border-input bg-card',
                        )}
                        aria-hidden
                      >
                        {selected && (
                          <motion.span
                            initial={{ scale: 0 }}
                            animate={{ scale: 1 }}
                            transition={spring}
                          >
                            <Check weight="bold" className="size-3.5" />
                          </motion.span>
                        )}
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            </StepCard>
          </StaggerItem>

          {/* 2. Resume */}
          <StaggerItem>
            <StepCard
              n={2}
              title="Your resume"
              sub="Questions are based on your projects and skills from this file. Optional."
              done={resumeReady}
            >
              <div className="mt-4 min-w-0">
                {resume === undefined ? (
                  <Skeleton className="h-20 w-full rounded-2xl" />
                ) : (
                  <ResumeUpload existingResume={resume} onComplete={(r) => setResume(r)} />
                )}
              </div>
            </StepCard>
          </StaggerItem>

          {/* 3. Mic */}
          <StaggerItem>
            <StepCard
              n={3}
              title="Mic check"
              sub="Say a few words. We only listen during the test."
              done={mic === 'ok'}
            >
              <MicCheck result={mic} onResult={setMic} onHelp={() => setHelpOpen(true)} />
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-ink-3 underline-offset-4 hover:text-ink hover:underline"
              >
                <MicrophoneSlash className="size-3.5" /> Mic blocked? How to allow it
              </button>
            </StepCard>
          </StaggerItem>

          {/* 4. Interviewer */}
          <StaggerItem>
            <StepCard
              n={4}
              title="Your interviewer"
              sub="Pick the voice you'd like to hear. Press play for a short sample."
              done
            >
              <VoicePicker value={voice} onChange={setVoice} />
              <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border bg-secondary/60 p-4">
                <Switch
                  checked={warmUp}
                  onCheckedChange={setWarmUp}
                  aria-label="Start with a 3-minute warm-up"
                  className="mt-0.5"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">Start with a 3-minute warm-up</span>
                  <span className="block text-xs text-ink-2">
                    A couple of easy questions to settle in. They don&apos;t count toward your
                    score.
                  </span>
                </span>
              </label>
            </StepCard>
          </StaggerItem>
        </Stagger>

        {/* ─── Side panel ─── */}
        <div className="grid min-w-0 gap-4 lg:sticky lg:top-20">
          <Reveal delay={0.2} className="rounded-3xl border bg-card p-5 shadow-soft sm:p-6">
            <h2 className="font-display text-xl font-bold">Ready when you are</h2>
            <ul className="mt-4 space-y-2">
              {checklist.map((c, i) => (
                <li key={i} className="flex items-center gap-2.5 text-sm">
                  <span
                    className={cn(
                      'grid size-5 shrink-0 place-items-center rounded-full border-2 transition-colors',
                      c.done ? 'border-ink bg-brand-lime' : 'border-input',
                    )}
                    aria-hidden
                  >
                    {c.done && <Check weight="bold" className="size-3" />}
                  </span>
                  <span className={c.done ? 'font-medium' : 'text-ink-3'}>{c.label}</span>
                </li>
              ))}
            </ul>

            <div className="mt-5 grid gap-2.5 rounded-2xl bg-secondary/70 p-3.5 text-sm">
              <div className="flex items-center gap-2.5">
                <Clock weight="duotone" className="size-4 shrink-0 text-ink-2" /> About 30 minutes
              </div>
              <div className="flex items-start gap-2.5">
                <Robot weight="duotone" className="mt-0.5 size-4 shrink-0 text-ink-2" />
                <span>The interviewer is an AI and will tell you so. You can end any time.</span>
              </div>
            </div>

            <Button
              variant="pop"
              size="lg"
              className="mt-5 w-full"
              disabled={starting}
              onClick={handleStart}
              aria-describedby="start-hint"
            >
              {starting ? (
                <>
                  <CircleNotch className="animate-spin" weight="bold" /> Starting…
                </>
              ) : (
                <>
                  Start session <ArrowRight weight="bold" />
                </>
              )}
            </Button>
            <p id="start-hint" className="mt-2 text-center text-xs text-ink-3" aria-live="polite">
              {mic !== 'ok'
                ? 'Tip: test your mic first so the interviewer can hear you.'
                : `${role.label} · about 30 min.`}
            </p>
            <Button asChild variant="ghost" size="sm" className="mt-2 w-full">
              <Link href="/history">
                <ClockCounterClockwise weight="bold" /> View previous interviews
              </Link>
            </Button>
          </Reveal>

          <Reveal delay={0.28} className="rounded-3xl border bg-card p-5 shadow-soft sm:p-6">
            <h2 className="font-display text-lg font-bold">What to expect</h2>
            <ul className="mt-4 space-y-4">
              {FEATURES.map((f) => (
                <li key={f.title} className="flex gap-3">
                  <IconTile icon={f.icon} tint={f.tint} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm leading-snug font-semibold">{f.title}</div>
                    <p className="mt-0.5 text-xs leading-relaxed text-ink-2">{f.desc}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex flex-wrap items-center gap-2 border-t pt-4 text-xs text-ink-3">
              <Lightning weight="duotone" className="size-4" />
              Want a coding round instead?
              <Link
                href="/coding"
                className="font-semibold text-ink underline-offset-4 hover:underline"
              >
                Coding setup
              </Link>
            </div>
          </Reveal>
        </div>
      </div>

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">Allow your microphone</DialogTitle>
            <DialogDescription>
              Your browser asks once. If you said no, turn it back on like this:
            </DialogDescription>
          </DialogHeader>
          <ol className="space-y-2.5 text-sm text-ink-2">
            {[
              'Click the lock or settings icon left of the address bar.',
              'Set Microphone to "Allow".',
              'Reload this page and press "Test my mic" again.',
            ].map((s, i) => (
              <li key={s} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-ink bg-brand-yellow-soft text-xs font-bold text-ink">
                  {i + 1}
                </span>
                <span className="pt-0.5">{s}</span>
              </li>
            ))}
          </ol>
          <p className="text-xs text-ink-3">
            On a phone, check Settings → your browser → Microphone. On a Mac, also check System
            Settings → Privacy &amp; Security → Microphone.
          </p>
          <Button onClick={() => setHelpOpen(false)}>Got it</Button>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function StepCard({
  n,
  title,
  sub,
  done,
  children,
}: {
  n: number;
  title: string;
  sub: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      className="min-w-0 rounded-3xl border bg-card p-5 shadow-soft sm:p-6"
      aria-labelledby={`step-${n}`}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'grid size-8 shrink-0 place-items-center rounded-full border-2 border-ink font-display text-sm font-bold transition-colors',
            done ? 'bg-brand-lime' : 'bg-brand-yellow-soft',
          )}
          aria-hidden
        >
          {done ? <Check weight="bold" className="size-4" /> : n}
        </span>
        <div className="min-w-0">
          <h2 id={`step-${n}`} className="font-display text-lg leading-tight font-bold">
            <span className="sr-only">Step {n}: </span>
            {title}
          </h2>
          <p className="text-sm text-ink-2">{sub}</p>
        </div>
      </div>
      {children}
    </section>
  );
}
