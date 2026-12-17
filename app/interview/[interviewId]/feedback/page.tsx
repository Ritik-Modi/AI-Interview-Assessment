'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarBlank,
  Check,
  CheckCircle,
  Code,
  Lightbulb,
  Microphone,
  Target,
  WarningCircle,
} from '@phosphor-icons/react';
import { toast } from 'sonner';

import { AppShell } from '@/app/src/components/app/app-shell';
import { EmptyState, IconTile, ScoreRing } from '@/app/src/components/app/bits';
import { celebrate } from '@/app/src/components/app/celebrate';
import { Reveal, Stagger, StaggerItem, spring } from '@/app/src/components/app/motion';
import { VoiceOrb } from '@/app/src/components/app/voice-orb';
import { Badge } from '@/app/src/components/ui/badge';
import { Button } from '@/app/src/components/ui/button';
import { Skeleton } from '@/app/src/components/ui/skeleton';
import { cn } from '@/app/src/lib/utils';
import { roleLabel } from '../../_parts/roles';

/* ─── Types (shape of GET/POST /api/interviews/[id]/feedback and GET /api/interviews/[id]) ─── */
type Feedback = {
  id: string;
  interview_id: string;
  score: number | null;
  summary: string | null;
  strengths: string[] | null;
  weaknesses: string[] | null;
  weak_tags: string[];
  suggestions: string[] | null;
  model: string | null;
  created_at: string;
};

type Interview = {
  id: string;
  type: 'technical_screen' | 'coding';
  role: string;
  started_at: string;
  ended_at: string | null;
};

const ACRONYMS = new Set([
  'db',
  'api',
  'sql',
  'os',
  'oop',
  'dsa',
  'js',
  'llm',
  'rag',
  'css',
  'html',
]);
/** 'db-indexing' → 'DB indexing'; mid-sentence: 'time-complexity' → 'time complexity' */
function tagLabel(tag: string, capitalise = true) {
  return tag
    .split('-')
    .filter(Boolean)
    .map((w, i) =>
      ACRONYMS.has(w)
        ? w.toUpperCase()
        : i === 0 && capitalise
          ? w[0].toUpperCase() + w.slice(1)
          : w,
    )
    .join(' ');
}

const TAG_TINT = ['teal', 'pink', 'violet', 'orange', 'blue'] as const;

function verdict(score: number) {
  if (score >= 75) return { label: 'Strong', cls: 'bg-brand-lime' };
  if (score >= 50) return { label: 'Getting there', cls: 'bg-brand-yellow' };
  return { label: 'Needs work', cls: 'bg-brand-pink' };
}

function dateLine(interview: Interview | null) {
  if (!interview?.started_at) return null;
  const start = new Date(interview.started_at);
  const date = start.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  if (!interview.ended_at) return date;
  const mins = Math.round((new Date(interview.ended_at).getTime() - start.getTime()) / 60000);
  return mins > 0 ? `${date} · ${mins} min` : date;
}

export default function FeedbackPage() {
  const params = useParams();
  const interviewId = params.interviewId as string;

  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [interview, setInterview] = useState<Interview | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!interviewId) return;

    async function load() {
      try {
        // Fetch interview details
        const intRes = await fetch(`/api/interviews/${interviewId}`);
        if (intRes.ok) {
          const intData = await intRes.json();
          setInterview(intData.interview);
        }

        // Try to fetch existing feedback
        const fbRes = await fetch(`/api/interviews/${interviewId}/feedback`);
        if (fbRes.ok) {
          const fbData = await fbRes.json();
          setFeedback(fbData.feedback);
        } else if (fbRes.status === 404) {
          // No feedback yet — trigger generation
          setGenerating(true);
          const genRes = await fetch(`/api/interviews/${interviewId}/feedback`, {
            method: 'POST',
          });
          if (genRes.ok) {
            const genData = await genRes.json();
            setFeedback(genData.feedback);
          } else {
            const errData = await genRes.json().catch(() => ({ error: 'Generation failed' }));
            setError(errData.error);
          }
          setGenerating(false);
        } else {
          setError('Failed to load feedback');
        }
      } catch {
        setError('Something went wrong');
      } finally {
        setLoading(false);
      }
    }

    load();
  }, [interviewId]);

  return (
    <AppShell crumb="Feedback report">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link href="/dashboard">
          <ArrowLeft weight="bold" /> Back to dashboard
        </Link>
      </Button>

      {loading || generating ? (
        <PendingState generating={generating} />
      ) : error || !feedback ? (
        <div className="mt-6">
          <EmptyState
            icon={WarningCircle}
            title={error ? 'No report for this interview' : 'Feedback not available'}
            body={error || 'Feedback not available'}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button asChild variant="pop">
                  <Link href="/interview">Start another interview</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/dashboard">Back to dashboard</Link>
                </Button>
              </div>
            }
          />
        </div>
      ) : (
        <Report feedback={feedback} interview={interview} />
      )}
    </AppShell>
  );
}

function PendingState({ generating }: { generating: boolean }) {
  return (
    <div className="mt-3" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-6 rounded-3xl border bg-card p-6 text-center shadow-soft sm:flex-row sm:p-8 sm:text-left">
        <div className="w-28 shrink-0 sm:w-32">
          <VoiceOrb state="thinking" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-bold tracking-tight md:text-3xl">
            {generating ? 'Generating your feedback report…' : 'Loading…'}
          </h1>
          {generating && (
            <p className="mt-2 max-w-xl text-ink-2">
              Our AI is analyzing your entire interview transcript to produce detailed, actionable
              feedback. This usually takes under a minute.
            </p>
          )}
        </div>
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Skeleton className="h-44 rounded-3xl" />
        <Skeleton className="h-44 rounded-3xl" />
      </div>
    </div>
  );
}

function Report({ feedback, interview }: { feedback: Feedback; interview: Interview | null }) {
  const score = feedback.score ?? 0;
  const v = verdict(score);
  const strengths = feedback.strengths ?? [];
  const weaknesses = feedback.weaknesses ?? [];
  const suggestions = feedback.suggestions ?? [];
  const tags = feedback.weak_tags ?? [];
  const typeLabel = interview?.type === 'coding' ? 'Coding interview' : 'Technical screen';
  const when = dateLine(interview);

  // Confetti once, only for a strong score.
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current || feedback.score == null || feedback.score < 75) return;
    fired.current = true;
    const id = window.setTimeout(celebrate, 900);
    return () => window.clearTimeout(id);
  }, [feedback.score]);

  // Local-only checklist: ticks live in this tab and are not saved anywhere.
  const [done, setDone] = useState<boolean[]>(() => suggestions.map(() => false));
  function toggle(i: number) {
    const next = !done[i];
    setDone((d) => d.map((x, j) => (j === i ? next : x)));
    if (next) toast.success('Nice, one step done', { description: suggestions[i] });
  }
  const doneCount = done.filter(Boolean).length;

  return (
    <>
      {/* ─── Hero ─── */}
      <Reveal className="relative mt-3 overflow-hidden rounded-3xl border bg-card p-5 shadow-soft sm:p-8">
        <div
          className="absolute -top-16 -right-16 size-56 rounded-full bg-brand-blue-soft"
          aria-hidden
        />
        <div
          className="absolute right-24 -bottom-20 size-40 rounded-full bg-brand-lime-soft max-sm:hidden"
          aria-hidden
        />
        <div className="relative flex flex-col items-center gap-6 text-center sm:flex-row sm:items-center sm:gap-8 sm:text-left">
          {feedback.score != null && <ScoreRing score={score} size={156} />}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              {feedback.score != null && (
                <motion.span
                  initial={{ scale: 0.6, rotate: -8, opacity: 0 }}
                  animate={{ scale: 1, rotate: -3, opacity: 1 }}
                  transition={{ ...spring, delay: 1 }}
                  className={cn(
                    'inline-block rounded-lg border-2 border-ink px-2.5 py-0.5 font-display text-sm font-bold shadow-pop-sm',
                    v.cls,
                  )}
                >
                  {v.label}
                </motion.span>
              )}
              <Badge variant={interview?.type === 'coding' ? 'pink' : 'blue'}>
                {interview?.type === 'coding' ? (
                  <Code weight="fill" />
                ) : (
                  <Microphone weight="fill" />
                )}{' '}
                {typeLabel}
              </Badge>
            </div>
            <h1 className="mt-3 font-display text-3xl font-bold tracking-tight md:text-4xl">
              {interview ? roleLabel(interview.role) : 'Interview feedback'}
            </h1>
            {when && (
              <div className="mt-1 flex items-center justify-center gap-1.5 text-sm text-ink-3 sm:justify-start">
                <CalendarBlank weight="duotone" className="size-4" /> {when}
              </div>
            )}
            {feedback.summary && (
              <p className="mt-4 max-w-2xl text-left leading-relaxed text-ink-2">
                {feedback.summary}
              </p>
            )}
          </div>
        </div>
      </Reveal>

      {/* ─── Strengths / weaknesses ─── */}
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Reveal delay={0.15} className="rounded-3xl border bg-card p-5 shadow-soft sm:p-6">
          <div className="flex items-center gap-3">
            <IconTile icon={CheckCircle} tint="bg-brand-lime-soft" size="sm" />
            <h2 className="font-display text-lg font-bold">What went well</h2>
          </div>
          {strengths.length === 0 ? (
            <p className="mt-4 text-sm text-ink-3">No strengths were listed for this interview.</p>
          ) : (
            <Stagger className="mt-4 space-y-3" delay={0.3} gap={0.08}>
              {strengths.map((s, i) => (
                <StaggerItem
                  key={i}
                  className="flex gap-3 rounded-2xl bg-brand-lime-soft/70 p-3 text-sm"
                >
                  <CheckCircle weight="fill" className="mt-0.5 size-4 shrink-0 text-pass" />
                  <span>{s}</span>
                </StaggerItem>
              ))}
            </Stagger>
          )}
        </Reveal>
        <Reveal delay={0.2} className="rounded-3xl border bg-card p-5 shadow-soft sm:p-6">
          <div className="flex items-center gap-3">
            <IconTile icon={WarningCircle} tint="bg-brand-orange-soft" size="sm" />
            <h2 className="font-display text-lg font-bold">What to improve</h2>
          </div>
          {weaknesses.length === 0 ? (
            <p className="mt-4 text-sm text-ink-3">Nothing major to fix this time.</p>
          ) : (
            <Stagger className="mt-4 space-y-3" delay={0.4} gap={0.08}>
              {weaknesses.map((w, i) => (
                <StaggerItem
                  key={i}
                  className="flex gap-3 rounded-2xl bg-brand-orange-soft/70 p-3 text-sm"
                >
                  <WarningCircle weight="fill" className="mt-0.5 size-4 shrink-0 text-warn" />
                  <span>{w}</span>
                </StaggerItem>
              ))}
            </Stagger>
          )}
        </Reveal>
      </div>

      {(tags.length > 0 || suggestions.length > 0) && (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          {/* ─── Topics ─── */}
          {tags.length > 0 && (
            <Reveal
              delay={0.25}
              className="h-fit rounded-3xl border bg-card p-5 shadow-soft sm:p-6"
            >
              <div className="flex items-center gap-3">
                <IconTile icon={Target} tint="bg-brand-pink-soft" size="sm" />
                <div>
                  <h2 className="font-display text-lg font-bold">Topics to work on</h2>
                  <p className="text-sm text-ink-2">The areas where your answers were weakest.</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {tags.map((t, i) => (
                  <Badge
                    key={t}
                    variant={TAG_TINT[i % TAG_TINT.length]}
                    className="px-3 py-1 text-sm"
                  >
                    {tagLabel(t)}
                  </Badge>
                ))}
              </div>
            </Reveal>
          )}

          {/* ─── Suggestions ─── */}
          {suggestions.length > 0 && (
            <Reveal
              delay={0.3}
              className={cn(
                'rounded-3xl border bg-card p-5 shadow-soft sm:p-6',
                tags.length === 0 && 'lg:col-span-2',
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <IconTile icon={Lightbulb} tint="bg-brand-yellow-soft" size="sm" />
                  <h2 className="font-display text-lg font-bold">Your next steps</h2>
                </div>
                <span className="shrink-0 pt-1 text-xs font-medium text-ink-3" aria-live="polite">
                  {doneCount} of {done.length} done
                </span>
              </div>
              <ul className="mt-4 space-y-2">
                {suggestions.map((s, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={done[i]}
                      onClick={() => toggle(i)}
                      className={cn(
                        'flex w-full items-start gap-3 rounded-2xl border p-3 text-left text-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
                        done[i]
                          ? 'border-[#cdeb94] bg-brand-lime-soft'
                          : 'hover:border-ink/30 hover:bg-secondary/50',
                      )}
                    >
                      <span
                        className={cn(
                          'mt-px grid size-5 shrink-0 place-items-center rounded-md border-2 transition-colors',
                          done[i] ? 'border-ink bg-brand-lime' : 'border-input bg-card',
                        )}
                        aria-hidden
                      >
                        {done[i] && (
                          <motion.span
                            initial={{ scale: 0, rotate: -20 }}
                            animate={{ scale: 1, rotate: 0 }}
                            transition={spring}
                          >
                            <Check weight="bold" className="size-3" />
                          </motion.span>
                        )}
                      </span>
                      <span className={cn('transition-colors', done[i] && 'text-ink-2')}>{s}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-ink-3">Ticks stay in this tab only.</p>
            </Reveal>
          )}
        </div>
      )}

      {/* ─── Actions ─── */}
      <Reveal
        delay={0.4}
        className="mt-6 flex flex-col gap-4 rounded-3xl border-2 border-ink bg-brand-yellow-soft p-5 sm:flex-row sm:items-center sm:p-6"
      >
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-bold">Turn this into practice</h2>
          <p className="text-sm text-ink-2">
            {tags.length > 0
              ? `Work on ${tags
                  .slice(0, 2)
                  .map((t) => tagLabel(t, false))
                  .join(' and ')} in a coding round, then try another interview.`
              : 'Try a coding round or another interview while this is fresh.'}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <Button asChild variant="pop" size="lg">
            <Link href="/coding">
              Practise in a coding round <ArrowRight weight="bold" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href="/interview">Practice again</Link>
          </Button>
        </div>
      </Reveal>
    </>
  );
}
