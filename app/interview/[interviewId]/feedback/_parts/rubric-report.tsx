'use client';

// Report v2 (T8): the rubric, a score per item with the claims behind it,
// each claim showing the quote and the turn it came from, and a way to flag
// a claim as wrong.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  ArrowRight,
  CalendarBlank,
  CaretDown,
  CheckCircle,
  Code,
  Flag,
  Info,
  Lightbulb,
  ListChecks,
  Microphone,
  Quotes,
  Target,
  WarningCircle,
} from '@phosphor-icons/react';
import { toast } from 'sonner';

import { IconTile, ScoreRing } from '@/app/src/components/app/bits';
import { celebrate } from '@/app/src/components/app/celebrate';
import { Reveal, spring } from '@/app/src/components/app/motion';
import { Badge } from '@/app/src/components/ui/badge';
import { Button } from '@/app/src/components/ui/button';
import { Textarea } from '@/app/src/components/ui/textarea';
import { cn } from '@/app/src/lib/utils';
import { roleLabel } from '../../../_parts/roles';
import {
  dateLine,
  refLabel,
  sourceLabel,
  TAG_TINT,
  tagLabel,
  verdict,
  type Feedback,
  type Interview,
  type ReportView,
} from './report-bits';
import { ReportChat } from './report-chat';
import { ReportRating } from './report-rating';

type Item = ReportView['items'][number];
type ClaimView = Item['claims'][number];

export function RubricReport({
  interviewId,
  feedback,
  report,
  interview,
}: {
  interviewId: string;
  feedback: Feedback;
  report: ReportView;
  interview: Interview | null;
}) {
  const score = report.total;
  const v = verdict(score);
  const tags = feedback.weak_tags ?? [];
  const suggestions = feedback.suggestions ?? [];
  const typeLabel = interview?.type === 'coding' ? 'Coding interview' : 'Technical screen';
  const when = dateLine(interview);
  const anchorsByKey = new Map(report.rubric.items.map((i) => [i.key, i]));

  const fired = useRef(false);
  useEffect(() => {
    if (fired.current || report.insufficientEvidence || score < 75) return;
    fired.current = true;
    const id = window.setTimeout(celebrate, 900);
    return () => window.clearTimeout(id);
  }, [score, report.insufficientEvidence]);

  return (
    <>
      {/* ─── Hero ─── */}
      <Reveal className="relative mt-3 overflow-hidden rounded-3xl border bg-card p-5 shadow-soft sm:p-8">
        <div
          className="absolute -top-16 -right-16 size-56 rounded-full bg-brand-blue-soft"
          aria-hidden
        />
        <div className="relative flex flex-col items-center gap-6 text-center sm:flex-row sm:items-center sm:gap-8 sm:text-left">
          <ScoreRing score={score} size={156} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <motion.span
                initial={{ scale: 0.6, rotate: -8, opacity: 0 }}
                animate={{ scale: 1, rotate: -3, opacity: 1 }}
                transition={{ ...spring, delay: 1 }}
                className={cn(
                  'inline-block rounded-lg border-2 border-ink px-2.5 py-0.5 font-display text-sm font-bold shadow-pop-sm',
                  report.insufficientEvidence ? 'bg-secondary' : v.cls,
                )}
              >
                {report.insufficientEvidence ? 'Insufficient evidence' : v.label}
              </motion.span>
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
            <p className="mt-3 max-w-2xl text-left text-xs text-ink-3">
              The total is worked out from the rubric scores below (weighted, each 1–4). Every claim
              quotes what you said; claims whose quotes we could not find in your transcript were
              removed.
            </p>
          </div>
        </div>
      </Reveal>

      {report.injectionSuspected && (
        <Reveal
          delay={0.1}
          className="mt-4 flex gap-3 rounded-2xl border bg-brand-yellow-soft p-4 text-sm"
          role="note"
        >
          <Info weight="fill" className="mt-0.5 size-4 shrink-0" />
          <span>
            Part of an answer or the code read like instructions to the grader. Those parts were
            ignored and not used as evidence.
          </span>
        </Reveal>
      )}

      {(report.problems?.length ?? 0) > 0 && <CodeResults problems={report.problems} />}

      {/* ─── Rubric items ─── */}
      <Reveal delay={0.15} className="mt-6 rounded-3xl border bg-card p-5 shadow-soft sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <IconTile icon={ListChecks} tint="bg-brand-violet-soft" size="sm" />
            <div>
              <h2 className="font-display text-lg font-bold">{report.rubric.title} rubric</h2>
              <p className="text-sm text-ink-2">Each item is scored 1–4 against written anchors.</p>
            </div>
          </div>
        </div>
        <ul className="mt-5 space-y-4">
          {report.items.map((item) => (
            <RubricItemCard
              key={item.key}
              interviewId={interviewId}
              item={item}
              anchors={anchorsByKey.get(item.key)?.anchors}
              description={anchorsByKey.get(item.key)?.description}
              excerpts={report.excerpts}
            />
          ))}
        </ul>
      </Reveal>

      {(tags.length > 0 || suggestions.length > 0) && (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          {tags.length > 0 && (
            <Reveal
              delay={0.25}
              className="h-fit rounded-3xl border bg-card p-5 shadow-soft sm:p-6"
            >
              <div className="flex items-center gap-3">
                <IconTile icon={Target} tint="bg-brand-pink-soft" size="sm" />
                <h2 className="font-display text-lg font-bold">Topics to work on</h2>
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
          {suggestions.length > 0 && (
            <Reveal
              delay={0.3}
              className={cn(
                'rounded-3xl border bg-card p-5 shadow-soft sm:p-6',
                tags.length === 0 && 'lg:col-span-2',
              )}
            >
              <div className="flex items-center gap-3">
                <IconTile icon={Lightbulb} tint="bg-brand-yellow-soft" size="sm" />
                <h2 className="font-display text-lg font-bold">Your next steps</h2>
              </div>
              <ul className="mt-4 list-disc space-y-2 pl-5 text-sm">
                {suggestions.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </Reveal>
          )}
        </div>
      )}

      <Reveal delay={0.3} className="mt-6">
        <ReportRating interviewId={interviewId} />
      </Reveal>

      <Reveal delay={0.35} className="mt-6">
        <ReportChat interviewId={interviewId} />
      </Reveal>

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

/** Per-problem judge results of a coding round, straight from the submissions. */
function CodeResults({ problems }: { problems: ReportView['problems'] }) {
  return (
    <Reveal delay={0.12} className="mt-6 rounded-3xl border bg-card p-5 shadow-soft sm:p-6">
      <div className="flex items-center gap-3">
        <IconTile icon={Code} tint="bg-brand-pink-soft" size="sm" />
        <div>
          <h2 className="font-display text-lg font-bold">Your code</h2>
          <p className="text-sm text-ink-2">
            Test results per problem. Only Submit runs the hidden tests.
          </p>
        </div>
      </div>
      <ul className="mt-5 space-y-3">
        {problems.map((p) => {
          const hasTests = p.testsTotal != null && p.testsPassed != null && p.testsTotal > 0;
          const allPassed = hasTests && p.testsPassed === p.testsTotal;
          const attempts = p.runs + p.submits;
          return (
            <li key={p.ref} className="rounded-2xl border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display font-bold">{p.title}</h3>
                <Badge variant={allPassed ? 'lime' : p.submitted ? 'orange' : 'secondary'}>
                  {allPassed ? <CheckCircle weight="fill" /> : <WarningCircle weight="fill" />}{' '}
                  {hasTests
                    ? `${p.testsPassed} of ${p.testsTotal} ${p.submitted ? 'tests' : 'visible tests'}`
                    : 'No test result'}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-ink-3">
                {p.language} · {p.submitted ? 'Submitted' : 'Run only, never submitted'} ·{' '}
                {attempts} {attempts === 1 ? 'attempt' : 'attempts'} ({p.runs}{' '}
                {p.runs === 1 ? 'run' : 'runs'}, {p.submits}{' '}
                {p.submits === 1 ? 'submit' : 'submits'})
              </p>
              {p.reviewNotes && (
                <p className="mt-2 text-sm leading-relaxed text-ink-2">
                  <span className="font-medium text-ink">Review notes: </span>
                  {p.reviewNotes}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </Reveal>
  );
}

function ItemScore({ score }: { score: number | null }) {
  if (score == null) {
    return (
      <span
        aria-label="Score: insufficient evidence"
        className="inline-flex shrink-0 rounded-lg border border-dashed px-2 py-0.5 text-xs font-medium text-ink-3"
      >
        Insufficient evidence
      </span>
    );
  }
  const tone =
    score >= 4
      ? 'bg-brand-lime-soft border-[#cdeb94] text-[#3f6212]'
      : score === 3
        ? 'bg-brand-blue-soft border-[#b9c7ff] text-[#2f45b5]'
        : score === 2
          ? 'bg-brand-yellow-soft border-[#f5d76e] text-[#7a5b00]'
          : 'bg-brand-pink-soft border-[#f9b4dc] text-[#9d174d]';
  return (
    <span
      aria-label={`Score ${score} of 4`}
      className={cn(
        'inline-flex shrink-0 rounded-lg border px-2 py-0.5 font-display text-sm font-bold',
        tone,
      )}
    >
      {score}/4
    </span>
  );
}

function RubricItemCard({
  interviewId,
  item,
  anchors,
  description,
  excerpts,
}: {
  interviewId: string;
  item: Item;
  anchors?: Record<'1' | '2' | '3' | '4', string>;
  description?: string;
  excerpts: ReportView['excerpts'];
}) {
  const anchor = item.score != null ? anchors?.[String(item.score) as '1'] : null;
  return (
    <li className="rounded-2xl border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display font-bold">{item.label}</h3>
          {description && <p className="mt-0.5 text-xs text-ink-3">{description}</p>}
        </div>
        <ItemScore score={item.score} />
      </div>
      {anchor ? (
        <p className="mt-2 text-sm text-ink-2">{anchor}</p>
      ) : (
        <p className="mt-2 text-sm text-ink-2">
          {item.scoredBy === 'judge'
            ? 'Nothing was submitted, so there are no test results to score.'
            : 'The interview had nothing we could quote for this item, so it scores zero.'}
        </p>
      )}

      {item.claims.length > 0 && (
        <ul className="mt-3 space-y-3">
          {item.claims.map((c) => (
            <ClaimRow
              key={c.index}
              interviewId={interviewId}
              rubricScoreId={item.rubricScoreId}
              claim={c}
              excerpts={excerpts}
            />
          ))}
        </ul>
      )}

      {anchors && (
        <details className="group mt-3 text-sm">
          <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-ink-3 hover:text-ink">
            <CaretDown className="size-3 transition-transform group-open:rotate-180" />
            What each score means
          </summary>
          <ol className="mt-2 space-y-1 text-xs text-ink-2">
            {(['1', '2', '3', '4'] as const).map((s) => (
              <li
                key={s}
                className={cn('flex gap-2', String(item.score) === s && 'font-semibold text-ink')}
              >
                <span className="w-6 shrink-0">{s}/4</span>
                <span>{anchors[s]}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </li>
  );
}

function ClaimRow({
  interviewId,
  rubricScoreId,
  claim,
  excerpts,
}: {
  interviewId: string;
  rubricScoreId: string | null;
  claim: ClaimView;
  excerpts: ReportView['excerpts'];
}) {
  const [flagged, setFlagged] = useState(claim.flagged);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  const strong = claim.kind === 'strength';

  async function sendFlag() {
    if (!rubricScoreId) return;
    setSending(true);
    try {
      const res = await fetch(`/api/interviews/${interviewId}/feedback/flags`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rubricScoreId,
          claimIndex: claim.index,
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        }),
      });
      if (!res.ok) throw new Error();
      setFlagged(true);
      setOpen(false);
      toast.success('Thanks, we will review this claim', {
        description: 'Flags help us check the grader. They do not change your score.',
      });
    } catch {
      toast.error('Could not save the flag. Try again.');
    } finally {
      setSending(false);
    }
  }

  return (
    <li
      className={cn(
        'rounded-xl p-3 text-sm',
        strong ? 'bg-brand-lime-soft/60' : 'bg-brand-orange-soft/60',
      )}
    >
      <div className="flex gap-2">
        {strong ? (
          <CheckCircle weight="fill" className="mt-0.5 size-4 shrink-0 text-pass" />
        ) : (
          <WarningCircle weight="fill" className="mt-0.5 size-4 shrink-0 text-warn" />
        )}
        <span className="min-w-0 flex-1">{claim.text}</span>
      </div>

      <ul className="mt-2 space-y-2 pl-6">
        {claim.evidence.map((e, i) => (
          <Citation key={i} refId={e.ref} quote={e.quote} excerpt={excerpts[e.ref]} />
        ))}
      </ul>

      <div className="mt-2 pl-6">
        {flagged ? (
          <span className="inline-flex items-center gap-1 text-xs text-ink-3">
            <Flag weight="fill" className="size-3" /> Flagged for review
          </span>
        ) : open ? (
          <div className="space-y-2">
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              placeholder="What is wrong with this claim? (optional)"
              className="bg-card text-sm"
              aria-label="Why this claim is wrong"
            />
            <div className="flex gap-2">
              <Button size="sm" variant="pop" onClick={sendFlag} disabled={sending}>
                {sending ? 'Sending…' : 'Flag claim'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          rubricScoreId && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex items-center gap-1 rounded text-xs text-ink-3 underline-offset-2 outline-none hover:text-ink hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              <Flag className="size-3" /> This is wrong
            </button>
          )
        )}
      </div>
    </li>
  );
}

function Citation({
  refId,
  quote,
  excerpt,
}: {
  refId: string;
  quote: string;
  excerpt?: ReportView['excerpts'][string];
}) {
  return (
    <li>
      {quote && (
        <blockquote className="flex gap-1.5 text-ink-2 italic">
          <Quotes weight="fill" className="mt-0.5 size-3 shrink-0 text-ink-3" />
          <span className="min-w-0 break-words">{quote}</span>
        </blockquote>
      )}
      <details className="group mt-0.5">
        <summary className="cursor-pointer list-none text-xs text-ink-3 hover:text-ink">
          {refLabel(refId)} · {sourceLabel(excerpt?.source)}
          <CaretDown className="ml-1 inline size-3 transition-transform group-open:rotate-180" />
        </summary>
        {excerpt && (
          <div className="mt-1 rounded-lg border bg-card p-2 text-xs text-ink-2">
            {excerpt.meta && <p className="mb-1 font-medium text-ink">{excerpt.meta}</p>}
            {excerpt.source === 'submission' ? (
              <pre className="max-h-64 overflow-auto font-mono text-[11px] whitespace-pre-wrap">
                {excerpt.text}
              </pre>
            ) : (
              <p className="whitespace-pre-wrap">{excerpt.text}</p>
            )}
          </div>
        )}
      </details>
    </li>
  );
}
