'use client';

import { memo, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  ArrowClockwise,
  ArrowRight,
  ChartLineUp,
  CheckCircle,
  ClockCounterClockwise,
  Code,
  FunnelSimple,
  MagnifyingGlass,
  Microphone,
  Target,
  Trophy,
  WarningOctagon,
  X,
  type Icon,
} from '@phosphor-icons/react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, XAxis, YAxis } from 'recharts';

import { cn } from '@/app/src/lib/utils';
import { AppShell } from '@/app/src/components/app/app-shell';
import {
  EmptyState,
  IconTile,
  PageHeader,
  ScorePill,
  StatCard,
  scoreColor,
} from '@/app/src/components/app/bits';
import { ease, Reveal, Stagger, StaggerItem } from '@/app/src/components/app/motion';
import { Badge } from '@/app/src/components/ui/badge';
import { Button } from '@/app/src/components/ui/button';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/app/src/components/ui/chart';
import { Input } from '@/app/src/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/app/src/components/ui/select';
import { Skeleton } from '@/app/src/components/ui/skeleton';

/* ─── Types ─── */
interface InterviewRow {
  id: string;
  type: 'technical_screen' | 'coding';
  role: string;
  status: 'in_progress' | 'completed' | 'abandoned';
  score: number | null;
  started_at: string;
  ended_at: string | null;
  created_at: string;
}

type TypeFilter = 'all' | InterviewRow['type'];
type StatusFilter = 'all' | InterviewRow['status'];
type Sort = 'newest' | 'best';

const TYPE_LABEL: Record<InterviewRow['type'], string> = {
  technical_screen: 'Tech screen',
  coding: 'Coding',
};
const STATUS: Record<
  InterviewRow['status'],
  { label: string; variant: 'lime' | 'yellow' | 'outline' }
> = {
  completed: { label: 'Completed', variant: 'lime' },
  in_progress: { label: 'In progress', variant: 'yellow' },
  abandoned: { label: 'Abandoned', variant: 'outline' },
};

const chartConfig = { score: { label: 'Score', color: 'var(--pl-violet)' } } satisfies ChartConfig;

/* ─── Helpers ─── */
function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function roleLabel(role: string): string {
  return role === 'swe' ? 'Software Engineer' : role;
}

/** Whole minutes between start and end, or null while the round has no end time. */
function minutes(r: InterviewRow): number | null {
  if (!r.ended_at) return null;
  const ms = new Date(r.ended_at).getTime() - new Date(r.started_at).getTime();
  return Number.isFinite(ms) && ms >= 0 ? Math.max(1, Math.round(ms / 60000)) : null;
}

export default function HistoryPage() {
  const [interviews, setInterviews] = useState<InterviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<Sort>('newest');

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch('/api/interviews');
        if (!res.ok) throw new Error('Failed to load interviews');
        const data = await res.json();
        setInterviews(data.interviews ?? []);
      } catch {
        setError(true);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  // Type and status filters drive the stats and the chart; search and sort only the list.
  const filtered = useMemo(
    () =>
      interviews.filter(
        (i) =>
          (typeFilter === 'all' || i.type === typeFilter) &&
          (statusFilter === 'all' || i.status === statusFilter),
      ),
    [interviews, typeFilter, statusFilter],
  );

  const analytics = useMemo(() => {
    const completed = filtered.filter((i) => i.status === 'completed');
    const scored = completed.filter((i) => i.score !== null);
    const scores = scored.map((i) => i.score as number);
    const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
    const bestRow = scored.reduce<InterviewRow | null>(
      (b, r) => (b === null || (r.score as number) > (b.score as number) ? r : b),
      null,
    );
    const trend = scored
      .slice()
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .map((i) => ({
        label: shortDate(i.created_at),
        score: i.score as number,
        kind: TYPE_LABEL[i.type],
      }));
    return {
      total: filtered.length,
      completed: completed.length,
      scored: scores.length,
      avg,
      best: bestRow,
      rate: filtered.length ? Math.round((completed.length / filtered.length) * 100) : null,
      trend,
    };
  }, [filtered]);

  const listed = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = filtered.filter(
      (r) =>
        !needle ||
        `${roleLabel(r.role)} ${TYPE_LABEL[r.type]} ${formatDate(r.created_at)}`
          .toLowerCase()
          .includes(needle),
    );
    return sort === 'best'
      ? list.slice().sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
      : list
          .slice()
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [filtered, q, sort]);

  const filtering = q !== '' || typeFilter !== 'all' || statusFilter !== 'all';
  const clear = () => {
    setQ('');
    setTypeFilter('all');
    setStatusFilter('all');
  };

  return (
    <MotionConfig reducedMotion="user">
      <AppShell crumb="History">
        <PageHeader
          title="Interviews"
          sub="Every voice and coding round you have done, with scores and feedback."
          actions={
            <Button asChild>
              <Link href="/interview">
                Start a new round <ArrowRight weight="bold" />
              </Link>
            </Button>
          }
        />

        {error ? (
          <Reveal className="mt-8">
            <EmptyState
              icon={WarningOctagon}
              title="We couldn't load your interview history."
              body="Check your connection and try again."
              action={
                <Button variant="outline" onClick={() => window.location.reload()}>
                  <ArrowClockwise /> Try again
                </Button>
              }
            />
          </Reveal>
        ) : (
          <>
            {/* Stats */}
            <Stagger className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4" delay={0.05}>
              <StaggerItem className="h-full">
                <Stat
                  loading={loading}
                  label="Interviews"
                  value={analytics.total}
                  icon={ChartLineUp}
                  tint="bg-brand-violet-soft"
                  hint={`${analytics.completed} completed`}
                />
              </StaggerItem>
              <StaggerItem className="h-full">
                <Stat
                  loading={loading}
                  label="Average score"
                  value={analytics.avg}
                  decimals={1}
                  suffix="/100"
                  icon={Target}
                  tint="bg-brand-blue-soft"
                  hint={`${analytics.scored} scored`}
                />
              </StaggerItem>
              <StaggerItem className="h-full">
                <Stat
                  loading={loading}
                  label="Best score"
                  value={analytics.best?.score ?? null}
                  suffix="/100"
                  icon={Trophy}
                  tint="bg-brand-lime-soft"
                  hint={
                    analytics.best
                      ? `${roleLabel(analytics.best.role)} ${TYPE_LABEL[analytics.best.type].toLowerCase()}`
                      : 'No scored rounds yet'
                  }
                />
              </StaggerItem>
              <StaggerItem className="h-full">
                <Stat
                  loading={loading}
                  label="Completion rate"
                  value={analytics.rate}
                  suffix="%"
                  icon={CheckCircle}
                  tint="bg-brand-yellow-soft"
                  hint="Rounds you finished"
                />
              </StaggerItem>
            </Stagger>

            {/* Score over time */}
            <Reveal delay={0.2} className="mt-6 rounded-3xl border bg-card p-5 shadow-soft">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold">Score over time</h2>
                  <p className="text-sm text-ink-3">
                    Completed rounds, oldest to newest
                    {typeFilter !== 'all' || statusFilter !== 'all' ? ' (filtered)' : ''}.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs text-ink-3">
                  <span className="flex items-center gap-1">
                    <span className="size-2.5 rounded-sm bg-pass" /> 75+
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="size-2.5 rounded-sm bg-warn" /> 50–74
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="size-2.5 rounded-sm bg-fail" /> under 50
                  </span>
                </div>
              </div>
              {loading ? (
                <Skeleton className="mt-4 h-48 w-full rounded-2xl bg-line/60" />
              ) : analytics.trend.length === 0 ? (
                <div className="mt-4 grid h-48 place-items-center rounded-2xl border border-dashed border-input bg-paper/60 px-6 text-center text-sm text-ink-3">
                  No scored interviews yet. Complete an interview to see your trend.
                </div>
              ) : (
                <ScoreChart data={analytics.trend} />
              )}
            </Reveal>

            {/* Filters + list */}
            <Reveal delay={0.28} className="mt-6 rounded-3xl border bg-card shadow-soft">
              <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center">
                <div className="relative flex-1">
                  <MagnifyingGlass className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
                  <Input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Search by role, type or date"
                    className="h-10 rounded-xl bg-paper/60 pr-9 pl-9"
                    aria-label="Search interviews"
                  />
                  {q && (
                    <button
                      onClick={() => setQ('')}
                      className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-ink-3 hover:bg-secondary hover:text-ink"
                      aria-label="Clear search"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                  <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as TypeFilter)}>
                    <SelectTrigger
                      className="h-10 w-full rounded-xl bg-card sm:w-36"
                      aria-label="Type"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All types</SelectItem>
                      <SelectItem value="technical_screen">Tech screen</SelectItem>
                      <SelectItem value="coding">Coding</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select
                    value={statusFilter}
                    onValueChange={(v) => setStatusFilter(v as StatusFilter)}
                  >
                    <SelectTrigger
                      className="h-10 w-full rounded-xl bg-card sm:w-40"
                      aria-label="Status"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All statuses</SelectItem>
                      <SelectItem value="completed">Completed</SelectItem>
                      <SelectItem value="in_progress">In progress</SelectItem>
                      <SelectItem value="abandoned">Abandoned</SelectItem>
                    </SelectContent>
                  </Select>
                  <div
                    role="radiogroup"
                    aria-label="Sort"
                    className="col-span-2 flex rounded-xl bg-secondary p-1 sm:col-span-1"
                  >
                    {(['newest', 'best'] as const).map((s) => (
                      <button
                        key={s}
                        role="radio"
                        aria-checked={sort === s}
                        onClick={() => setSort(s)}
                        className={cn(
                          'relative flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                          sort === s ? 'text-white' : 'text-ink-2 hover:text-ink',
                        )}
                      >
                        {sort === s && (
                          <motion.span
                            layoutId="history-sort"
                            className="absolute inset-0 rounded-lg bg-ink"
                            transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                          />
                        )}
                        <span className="relative whitespace-nowrap">
                          {s === 'newest' ? 'Newest' : 'Best score'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between px-5 pt-4 text-sm">
                <span className="flex items-center gap-1.5 font-semibold">
                  <FunnelSimple weight="duotone" className="size-4" /> All interviews
                </span>
                <span className="text-ink-3" aria-live="polite">
                  {loading
                    ? 'Loading…'
                    : `${listed.length} result${listed.length === 1 ? '' : 's'}`}
                </span>
              </div>

              {/* Column heads (desktop) */}
              <div
                className={cn(
                  'mt-3 hidden grid-cols-[1.1fr_1.3fr_1.1fr_0.7fr_0.9fr_0.6fr_8.5rem] gap-3 border-y bg-secondary/50 px-5 py-2 text-xs font-semibold tracking-wide text-ink-3 uppercase',
                  (loading || listed.length > 0) && 'md:grid',
                )}
              >
                <span>Type</span>
                <span>Role</span>
                <span>Date</span>
                <span>Duration</span>
                <span>Status</span>
                <span>Score</span>
                <span />
              </div>

              <div className="p-3 md:p-0">
                {loading ? (
                  <div className="space-y-2 md:space-y-0">
                    {[0, 1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="flex items-center gap-3 rounded-2xl border p-4 md:rounded-none md:border-0 md:border-b md:px-5"
                      >
                        <Skeleton className="size-8 rounded-lg bg-line" />
                        <Skeleton className="h-4 w-1/3 bg-line" />
                        <Skeleton className="ml-auto h-6 w-14 rounded-lg bg-line" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <motion.ul layout className="space-y-2 md:space-y-0">
                    <AnimatePresence mode="popLayout" initial={false}>
                      {listed.map((r, i) => (
                        <motion.li
                          key={r.id}
                          layout
                          initial={{ opacity: 0, y: 10 }}
                          animate={{
                            opacity: 1,
                            y: 0,
                            transition: { duration: 0.3, ease, delay: Math.min(i, 6) * 0.03 },
                          }}
                          exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.18 } }}
                        >
                          <Row r={r} />
                        </motion.li>
                      ))}
                    </AnimatePresence>
                  </motion.ul>
                )}

                <AnimatePresence>
                  {!loading && listed.length === 0 && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.3, ease }}
                      className="md:p-5"
                    >
                      {interviews.length === 0 ? (
                        <EmptyState
                          icon={ClockCounterClockwise}
                          title="No interviews yet. Start one from the dashboard!"
                          body="Every voice and coding round you finish shows up here with its score."
                          action={
                            <Button asChild>
                              <Link href="/dashboard">
                                Go to dashboard <ArrowRight weight="bold" />
                              </Link>
                            </Button>
                          }
                        />
                      ) : (
                        <EmptyState
                          icon={MagnifyingGlass}
                          title="No interviews match these filters."
                          body={
                            filtering
                              ? 'Try a different search, or clear the filters to see every round.'
                              : 'Start a round from the dashboard and it will show up here.'
                          }
                          action={
                            filtering ? (
                              <Button variant="outline" onClick={clear}>
                                <X /> Clear filters
                              </Button>
                            ) : undefined
                          }
                        />
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </Reveal>
          </>
        )}
      </AppShell>
    </MotionConfig>
  );
}

/** StatCard, or a dash when there is nothing to count yet. */
function Stat({
  loading,
  value,
  ...props
}: {
  loading: boolean;
  label: string;
  value: number | null;
  suffix?: string;
  icon: Icon;
  tint: string;
  hint: string;
  decimals?: number;
}) {
  if (loading || value === null) {
    return (
      <div className="h-full rounded-2xl border bg-card p-4 shadow-soft">
        <div className="flex items-center justify-between text-sm text-ink-3">
          {props.label}
          <IconTile icon={props.icon} tint={props.tint} size="sm" />
        </div>
        {loading ? (
          <Skeleton className="mt-3 h-9 w-20 bg-line" />
        ) : (
          <div className="mt-2 font-display text-4xl font-extrabold tracking-tight text-ink-3">
            —
          </div>
        )}
        <div className="mt-1 text-xs text-ink-3">{loading ? ' ' : props.hint}</div>
      </div>
    );
  }
  return <StatCard value={value} {...props} />;
}

function Row({ r }: { r: InterviewRow }) {
  const coding = r.type === 'coding';
  const tile = coding ? 'bg-brand-pink-soft' : 'bg-brand-blue-soft';
  const st = STATUS[r.status];
  const mins = minutes(r);
  const action =
    r.status === 'completed' ? (
      <Button asChild variant="outline" size="sm">
        <Link href={`/interview/${r.id}/feedback`}>View feedback</Link>
      </Button>
    ) : null;

  return (
    <>
      {/* Desktop row */}
      <div className="hidden grid-cols-[1.1fr_1.3fr_1.1fr_0.7fr_0.9fr_0.6fr_8.5rem] items-center gap-3 border-b bg-card px-5 py-3 text-sm transition-colors hover:bg-secondary/40 md:grid">
        <span className="flex items-center gap-2.5 font-semibold">
          <IconTile icon={coding ? Code : Microphone} tint={tile} size="sm" />
          {TYPE_LABEL[r.type]}
        </span>
        <span className="truncate text-ink-2">{roleLabel(r.role)}</span>
        <span className="text-ink-2">{formatDate(r.created_at)}</span>
        <span className="text-ink-2 tabular-nums">{mins === null ? '—' : `${mins} min`}</span>
        <span>
          <Badge variant={st.variant}>{st.label}</Badge>
        </span>
        <span>
          <ScorePill score={r.score} />
        </span>
        <span className="flex justify-end">{action}</span>
      </div>

      {/* Mobile card */}
      <div className="rounded-2xl border bg-card p-4 md:hidden">
        <div className="flex items-start gap-3">
          <IconTile icon={coding ? Code : Microphone} tint={tile} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{roleLabel(r.role)}</div>
            <div className="text-xs text-ink-3">
              {TYPE_LABEL[r.type]} · {formatDate(r.created_at)}
              {mins !== null && ` · ${mins} min`}
            </div>
          </div>
          <ScorePill score={r.score} />
        </div>
        <div className="mt-3 flex items-center gap-3">
          <Badge variant={st.variant}>{st.label}</Badge>
          {action && <div className="ml-auto">{action}</div>}
        </div>
      </div>
    </>
  );
}

type TrendPoint = { label: string; score: number; kind: string };

/** Memoised so typing in the search box does not replay the bar animation. */
const ScoreChart = memo(function ScoreChart({ data }: { data: TrendPoint[] }) {
  return (
    <ChartContainer config={chartConfig} className="mt-4 h-48 w-full">
      <BarChart data={data} margin={{ left: -24, right: 4, top: 18 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
        <YAxis
          domain={[0, 100]}
          tickLine={false}
          axisLine={false}
          fontSize={12}
          ticks={[0, 50, 100]}
        />
        <ChartTooltip
          cursor={{ fill: 'var(--pl-yellow-soft)' }}
          content={<ChartTooltipContent />}
        />
        <Bar dataKey="score" radius={[8, 8, 3, 3]} maxBarSize={48} animationDuration={900}>
          {data.map((t, i) => (
            <Cell key={i} fill={scoreColor(t.score)} fillOpacity={0.85} />
          ))}
          <LabelList
            dataKey="score"
            position="top"
            fontSize={12}
            fontWeight={700}
            fill="var(--pl-ink)"
          />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
});
