'use client';
// Results panel under the editor: real Run output (visible tests or raw stdout), real
// Submit results (all tests, hidden ones as pass/fail only) and the AI review.
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle,
  CircleNotch,
  LockSimple,
  PaperPlaneTilt,
  Play,
  Sparkle,
  WarningOctagon,
  WifiSlash,
  XCircle,
} from '@phosphor-icons/react';

import { cn } from '@/app/src/lib/utils';
import { IconTile, Kbd } from '@/app/src/components/app/bits';
import { ease } from '@/app/src/components/app/motion';
import { Badge } from '@/app/src/components/ui/badge';
import { Button } from '@/app/src/components/ui/button';
import { ScrollArea } from '@/app/src/components/ui/scroll-area';
import type { Evaluation, PublicTestResult } from '@/lib/coding/tests';
import type { TestResult } from '@/lib/executor/judge';
import { IoBlock } from './problem-body';

/** What POST /api/problems/execute returned (JudgeResult with tests, RunResult without). */
export type RunOutput = {
  stdout: string;
  stderr: string;
  exitCode?: number | null;
  compileError?: boolean;
  limitExceeded?: boolean;
  testResults?: TestResult[];
  testsPassed?: number;
  testsTotal?: number;
  allPassed?: boolean;
  /** Set when the request itself failed. */
  failed?: 'network' | 'server';
};

export type ResultsView = 'idle' | 'run' | 'submit';

const STATUS_LABEL: Record<TestResult['status'], string> = {
  passed: 'Passed',
  wrong_answer: 'Wrong answer',
  runtime_error: 'Runtime error',
  limit_exceeded: 'Time or memory limit',
  compile_error: 'Compile error',
};

/** How long the chips take to pop in, so the celebration can wait for them. */
export const chipsSettleMs = (n: number) => n * 180 + 200;

export function ResultsPanel({
  view,
  running,
  evaluating,
  runOutput,
  evaluation,
  evalError,
  onRun,
  onSubmit,
}: {
  view: ResultsView;
  running: boolean;
  evaluating: boolean;
  runOutput: RunOutput | null;
  evaluation: Evaluation | null;
  evalError: string | null;
  onRun: () => void;
  onSubmit: () => void;
}) {
  const busy = running || evaluating;
  const key =
    view === 'run'
      ? running
        ? 'running'
        : 'ran'
      : view === 'submit'
        ? evaluating
          ? 'evaluating'
          : 'submitted'
        : 'idle';

  return (
    <div className="flex h-[42%] min-h-64 shrink-0 flex-col border-t bg-card">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
        <h3 className="font-display text-base font-bold">Results</h3>
        {!busy && (
          <PanelTag
            view={view}
            runOutput={runOutput}
            evaluation={evaluation}
            evalError={evalError}
          />
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={onRun} disabled={busy} aria-label="Run">
            {running ? (
              <>
                <CircleNotch weight="bold" className="animate-spin" /> Running...
              </>
            ) : (
              <>
                <Play weight="fill" /> Run
                <span className="ml-1 flex gap-0.5" aria-hidden>
                  <Kbd>⌘</Kbd>
                  <Kbd>↵</Kbd>
                </span>
              </>
            )}
          </Button>
          <Button
            variant="pop"
            size="sm"
            onClick={onSubmit}
            disabled={busy}
            className="disabled:opacity-100"
            aria-label="Submit"
          >
            {evaluating ? (
              <>
                <CircleNotch weight="bold" className="animate-spin" /> Evaluating...
              </>
            ) : (
              <>
                <PaperPlaneTilt weight="fill" /> Submit
              </>
            )}
          </Button>
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="p-4">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={key}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease }}
            >
              {key === 'idle' && (
                <div className="flex items-center gap-3 rounded-2xl border border-dashed border-input bg-paper/60 p-4 text-sm text-ink-2">
                  <IconTile icon={Play} tint="bg-brand-lime-soft" size="sm" />
                  <span>
                    <b className="text-ink">Run</b> checks your code on the examples.{' '}
                    <b className="text-ink">Submit</b> runs hidden tests and gives you a review.
                  </span>
                </div>
              )}

              {(key === 'running' || key === 'evaluating') && (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <motion.div
                      key={i}
                      className="h-10 rounded-xl bg-secondary"
                      animate={{ opacity: [0.5, 1, 0.5] }}
                      transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.15 }}
                    />
                  ))}
                  <p className="pt-1 text-sm text-ink-3">
                    {running
                      ? 'Running your code on the examples…'
                      : 'Running all tests and writing your review…'}
                  </p>
                </div>
              )}

              {key === 'ran' && runOutput && <RunResults out={runOutput} onRetry={onRun} />}

              {key === 'submitted' && evalError && (
                <ErrorCard
                  network={evalError.startsWith('Network error')}
                  title={
                    evalError.startsWith('Network error')
                      ? 'Could not reach the server'
                      : 'Evaluation failed'
                  }
                  body={evalError}
                  action={
                    <Button variant="outline" size="sm" onClick={onSubmit}>
                      Try again
                    </Button>
                  }
                />
              )}
              {key === 'submitted' && !evalError && evaluation && (
                <Submission evaluation={evaluation} />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </ScrollArea>
    </div>
  );
}

function PanelTag({
  view,
  runOutput,
  evaluation,
  evalError,
}: {
  view: ResultsView;
  runOutput: RunOutput | null;
  evaluation: Evaluation | null;
  evalError: string | null;
}) {
  if (view === 'run' && runOutput) {
    if (runOutput.failed) return <FailBadge>Not run</FailBadge>;
    if (runOutput.compileError) return <FailBadge>Compile error</FailBadge>;
    if (runOutput.testResults?.length)
      return runOutput.allPassed ? (
        <Badge variant="lime">Examples passed</Badge>
      ) : (
        <Badge variant="pink">
          {(runOutput.testsTotal ?? 0) - (runOutput.testsPassed ?? 0)} failing
        </Badge>
      );
    return null;
  }
  if (view === 'submit') {
    if (evalError) return <FailBadge>Not graded</FailBadge>;
    const j = evaluation?.judge;
    if (!j) return null;
    if (j.compileError) return <FailBadge>Compile error</FailBadge>;
    if (j.allPassed) return <Badge variant="lime">Accepted</Badge>;
    const first = j.testResults.find((r) => !r.passed);
    return <Badge variant="pink">{first ? STATUS_LABEL[first.status] : 'Not accepted'}</Badge>;
  }
  return null;
}

function FailBadge({ children }: { children: React.ReactNode }) {
  return <Badge className="border-fail/30 bg-[#fdf0f0] text-fail">{children}</Badge>;
}

function PassChip({ pass }: { pass: boolean }) {
  return pass ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#bfe5c9] bg-[#e9f8ee] px-2 py-0.5 text-xs font-semibold text-pass">
      <CheckCircle weight="fill" className="size-3.5" /> Passed
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full border border-fail/30 bg-[#fdf0f0] px-2 py-0.5 text-xs font-semibold text-fail">
      <XCircle weight="fill" className="size-3.5" /> Failed
    </span>
  );
}

function ErrorCard({
  title,
  body,
  detail,
  network,
  action,
}: {
  title: string;
  body: string;
  detail?: string;
  network?: boolean;
  action?: React.ReactNode;
}) {
  const Icon = network ? WifiSlash : WarningOctagon;
  return (
    <div className="rounded-2xl border border-fail/30 bg-[#fdf0f0] p-4">
      <div className="flex items-center gap-2 font-semibold text-fail">
        <Icon weight="fill" className="size-5" /> {title}
      </div>
      <p className="mt-1 text-sm text-ink-2">{body}</p>
      {detail && (
        <pre className="mt-3 overflow-x-auto rounded-xl border border-fail/20 bg-card p-3 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-[#9b1c1c]">
          {detail}
        </pre>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/* ─── Run ─── */
function RunResults({ out, onRetry }: { out: RunOutput; onRetry: () => void }) {
  if (out.failed) {
    return (
      <ErrorCard
        network={out.failed === 'network'}
        title={out.failed === 'network' ? 'Could not reach the execution server' : 'Run failed'}
        body={out.stderr || 'Execution failed'}
        action={
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        }
      />
    );
  }

  if (out.compileError) {
    const detail = out.stderr || out.testResults?.find((t) => t.stderr)?.stderr || '';
    return (
      <ErrorCard
        title="Compile error"
        body="Your code did not build, so no tests ran. Fix the error below and run again."
        detail={detail || undefined}
      />
    );
  }

  if (out.testResults && out.testResults.length > 0) {
    return (
      <div>
        <div
          className={cn('mb-3 text-sm font-semibold', out.allPassed ? 'text-pass' : 'text-fail')}
        >
          Tests: {out.testsPassed}/{out.testsTotal} passed
        </div>
        <div className="grid gap-3 xl:grid-cols-2">
          {out.testResults.map((t, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease, delay: i * 0.12 }}
              className="rounded-2xl border bg-paper/60 p-3"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">
                  Example {i + 1}
                  {!t.passed && (
                    <span className="font-normal text-ink-3"> · {STATUS_LABEL[t.status]}</span>
                  )}
                </span>
                <PassChip pass={t.passed} />
              </div>
              <div className="grid grid-cols-3 gap-3 font-mono text-[12.5px]">
                <IoBlock label="Input:" value={t.input} />
                <IoBlock label="Expected:" value={t.expected} />
                <IoBlock
                  label="Output:"
                  value={t.actual || '(no output)'}
                  tone={t.passed ? 'pass' : 'fail'}
                />
              </div>
              {!t.passed && t.stderr && (
                <pre className="mt-2 overflow-x-auto rounded-xl border border-fail/20 bg-card p-2 font-mono text-[12px] whitespace-pre-wrap text-[#9b1c1c]">
                  {t.stderr}
                </pre>
              )}
            </motion.div>
          ))}
        </div>
      </div>
    );
  }

  // No tests for this problem: plain stdout / stderr.
  return (
    <div className="space-y-3">
      {out.limitExceeded && (
        <p className="text-sm font-semibold text-fail">Stopped: time or memory limit reached.</p>
      )}
      <div className="rounded-2xl border bg-paper/60 p-3 font-mono text-[12.5px]">
        <IoBlock label="Output:" value={out.stdout || '(no output)'} />
      </div>
      {out.stderr && (
        <div className="rounded-2xl border border-fail/25 bg-[#fdf0f0] p-3 font-mono text-[12.5px]">
          <IoBlock label="Errors:" value={out.stderr} tone="fail" />
        </div>
      )}
    </div>
  );
}

/* ─── Submit ─── */
function Submission({ evaluation }: { evaluation: Evaluation }) {
  const { score, judge, notes } = evaluation;
  const results: PublicTestResult[] = judge?.testResults ?? [];
  const settle = chipsSettleMs(results.length) / 1000;
  const failedVisible = results
    .map((r, i) => ({ r, i }))
    .filter(
      (x): x is { r: Extract<PublicTestResult, { hidden: false }>; i: number } =>
        !x.r.passed && !x.r.hidden,
    );
  const failedHidden = results.map((r, i) => ({ r, i })).filter((x) => !x.r.passed && x.r.hidden);

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_1.1fr]">
      <div className="min-w-0">
        {!judge && <p className="text-sm text-ink-2">This problem has no automated tests.</p>}

        {judge?.compileError ? (
          <ErrorCard
            title="Compile error"
            body="Your code did not build, so no tests ran. Press Run to see the compiler message."
          />
        ) : (
          judge && (
            <>
              <div className="flex flex-wrap gap-2">
                {results.map((r, i) => (
                  <motion.span
                    key={i}
                    initial={{ opacity: 0, scale: 0.6, y: 6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 26, delay: i * 0.18 }}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-sm font-semibold',
                      r.passed
                        ? 'border-[#bfe5c9] bg-[#e9f8ee] text-pass'
                        : 'border-fail/40 bg-[#fdf0f0] text-fail',
                    )}
                  >
                    {r.passed ? <CheckCircle weight="fill" /> : <XCircle weight="fill" />}
                    {r.hidden && <LockSimple weight="bold" className="size-3.5 opacity-70" />}
                    <span>{`${r.hidden ? 'Hidden test' : 'Test'} ${i + 1}`}</span>
                  </motion.span>
                ))}
              </div>

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: settle }}
                className={cn(
                  'mt-3 text-sm font-semibold',
                  judge.allPassed ? 'text-pass' : 'text-fail',
                )}
              >
                {`All tests: ${judge.testsPassed}/${judge.testsTotal} passed (${judge.hiddenTotal} hidden)`}
              </motion.div>

              {(failedVisible.length > 0 || failedHidden.length > 0) && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: settle + 0.1, duration: 0.3, ease }}
                  className="mt-3 space-y-2"
                >
                  {failedVisible.map(({ r, i }) => (
                    <div
                      key={i}
                      className="rounded-2xl border border-fail/25 bg-[#fdf0f0] p-3 text-sm"
                    >
                      <div className="font-semibold text-fail">
                        Test {i + 1}: {STATUS_LABEL[r.status].toLowerCase()}
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-3 font-mono text-[12.5px]">
                        <IoBlock label="Input:" value={r.input} />
                        <IoBlock label="Expected:" value={r.expected} />
                        <IoBlock label="Output:" value={r.actual || '(no output)'} tone="fail" />
                      </div>
                    </div>
                  ))}
                  {failedHidden.length > 0 && (
                    <div className="rounded-2xl border border-fail/25 bg-[#fdf0f0] p-3 text-sm">
                      <div className="font-semibold text-fail">
                        {failedHidden.length} hidden {failedHidden.length === 1 ? 'test' : 'tests'}{' '}
                        failed (
                        {[
                          ...new Set(
                            failedHidden.map((x) => STATUS_LABEL[x.r.status].toLowerCase()),
                          ),
                        ].join(', ')}
                        )
                      </div>
                      <p className="mt-0.5 text-ink-2">
                        Hidden inputs stay hidden. Think about edge cases the examples do not cover,
                        then submit again.
                      </p>
                    </div>
                  )}
                </motion.div>
              )}
            </>
          )
        )}
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: settle + 0.2, duration: 0.4, ease }}
        className="min-w-0 rounded-2xl border bg-paper/60 p-4"
      >
        <div className="flex items-center gap-2">
          <IconTile icon={Sparkle} tint="bg-brand-violet-soft" size="sm" />
          <h4 className="font-display text-base font-bold">
            {score === null ? 'Evaluation' : `Evaluation — Score: ${score}/100`}
          </h4>
        </div>
        {notes ? (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-xl border bg-card px-3 py-2">
                <div className="text-xs text-ink-3">Time</div>
                <div className="font-mono text-sm font-semibold">{notes.timeComplexity}</div>
              </div>
              <div className="rounded-xl border bg-card px-3 py-2">
                <div className="text-xs text-ink-3">Space</div>
                <div className="font-mono text-sm font-semibold">{notes.spaceComplexity}</div>
              </div>
            </div>
            <p className="mt-3 text-sm">
              <b>Code Quality:</b> <span className="text-ink-2">{notes.codeQuality}</span>
            </p>
            {notes.suggestions.length > 0 && (
              <>
                <div className="mt-2 text-sm font-semibold">Suggestions:</div>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink-2">
                  {notes.suggestions.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </>
            )}
          </>
        ) : (
          <p className="mt-3 text-sm text-ink-3">AI review notes are unavailable right now.</p>
        )}
      </motion.div>
    </div>
  );
}
