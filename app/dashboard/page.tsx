'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useUser } from '@clerk/nextjs';
import {
  ArrowRight,
  ChartLineUp,
  CheckCircle,
  Code,
  Microphone,
  Target,
  Trophy,
  type Icon,
} from '@phosphor-icons/react';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';

import { Badge } from '@/app/src/components/ui/badge';
import { BorderBeam } from '@/app/src/components/ui/border-beam';
import { Button } from '@/app/src/components/ui/button';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/app/src/components/ui/chart';
import { Skeleton } from '@/app/src/components/ui/skeleton';
import { AppShell } from '@/app/src/components/app/app-shell';
import { IconTile, PageHeader, ScorePill, StatCard } from '@/app/src/components/app/bits';
import { HoverLift, Reveal, Stagger, StaggerItem } from '@/app/src/components/app/motion';
import { ResumeUpload } from '@/app/src/components/resume/ResumeUpload';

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

const VOICE_ROLES = ['Software Engineer', 'Frontend', 'Backend', 'Full-Stack', 'AI Engineer'];

const chartConfig = { score: { label: 'Score', color: 'var(--pl-blue)' } } satisfies ChartConfig;

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function rowDate(iso: string): string {
  const d = new Date(iso);
  return `${shortDate(iso)}, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
}

function minutes(row: InterviewRow): number | null {
  if (!row.ended_at) return null;
  const ms = new Date(row.ended_at).getTime() - new Date(row.started_at).getTime();
  return ms > 0 ? Math.max(1, Math.round(ms / 60000)) : null;
}

// Today's date is read on the client only, so the server render can't disagree with it.
const noSubscribe = () => () => {};
function useToday(): string | null {
  return useSyncExternalStore(
    noSubscribe,
    () =>
      new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }),
    () => null,
  );
}

export default function DashboardPage() {
  const { user } = useUser();
  const today = useToday();

  const [interviews, setInterviews] = useState<InterviewRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch('/api/interviews');
        if (res.ok) {
          const data = await res.json();
          setInterviews(data.interviews);
        }
      } catch {
        // silent — falls back to empty
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const recentInterviews = interviews.slice(0, 5);
  const completedInterviews = interviews.filter((i) => i.status === 'completed');
  const scored = completedInterviews.filter(
    (i): i is InterviewRow & { score: number } => i.score !== null,
  );
  const scores = scored.map((i) => i.score);
  const avgScore = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const bestScore = scores.length > 0 ? Math.max(...scores) : null;
  // The API lists newest first; scored[0] is the latest scored round.
  const lastScore = scored[0]?.score ?? null;

  // Oldest → newest, last 12 scored rounds.
  const trend = useMemo(
    () =>
      interviews
        .filter((i) => i.status === 'completed' && i.score !== null)
        .slice(0, 12)
        .reverse()
        .map((i) => ({ label: shortDate(i.created_at), score: i.score as number })),
    [interviews],
  );

  const firstName = user?.firstName;
  const nextRound = interviews.length + 1;

  return (
    <AppShell crumb="Home">
      <PageHeader
        eyebrow={today ?? '\u00a0'}
        title={
          <>
            {firstName ? `Hey ${firstName}, ready` : 'Ready'} for{' '}
            {loading ? (
              'your next round'
            ) : interviews.length === 0 ? (
              <span className="hl">your first round</span>
            ) : (
              <span className="hl">round {nextRound}</span>
            )}
            ?
          </>
        }
        sub={
          lastScore !== null
            ? `Pick a round below. Your last score was ${lastScore}${
                lastScore === bestScore && scores.length > 1 ? ', your best yet' : ''
              }.`
            : 'Pick a round below. Add your resume first so the questions are about your projects.'
        }
      />

      {/* Start a round */}
      <Stagger className="mt-8 grid gap-4 md:grid-cols-2" delay={0.05}>
        <StaggerItem>
          <HoverLift className="relative h-full overflow-hidden rounded-3xl border bg-card p-6 shadow-soft">
            <div
              className="absolute -top-10 -right-10 size-44 rounded-full bg-brand-blue-soft"
              aria-hidden
            />
            <div className="relative">
              <div className="flex flex-wrap items-center gap-3">
                <IconTile icon={Microphone} tint="bg-brand-blue-soft" size="lg" />
                <Badge variant="blue">≈ 30 min · no coding</Badge>
              </div>
              <h2 className="mt-4 font-display text-2xl font-bold">Voice interview</h2>
              <p className="mt-1 text-ink-2">
                An AI interviewer asks about your resume and projects, then follows up like a real
                panel.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {VOICE_ROLES.map((r) => (
                  <Link
                    key={r}
                    href="/interview"
                    className="rounded-full border bg-card px-3 py-1 text-sm font-medium transition hover:-translate-y-0.5 hover:border-ink"
                  >
                    {r}
                  </Link>
                ))}
              </div>
              <Button asChild variant="pop" size="lg" className="mt-6">
                <Link href="/interview">
                  Start voice interview <ArrowRight weight="bold" />
                </Link>
              </Button>
            </div>
            <BorderBeam
              size={120}
              duration={8}
              colorFrom="var(--pl-blue)"
              colorTo="var(--pl-pink)"
            />
          </HoverLift>
        </StaggerItem>
        <StaggerItem>
          <HoverLift className="relative h-full overflow-hidden rounded-3xl border bg-card p-6 shadow-soft">
            <div
              className="absolute -top-10 -right-10 size-44 rounded-full bg-brand-pink-soft"
              aria-hidden
            />
            <div className="relative">
              <div className="flex flex-wrap items-center gap-3">
                <IconTile icon={Code} tint="bg-brand-pink-soft" size="lg" />
                <Badge variant="pink">≈ 45 min · 1–2 problems</Badge>
              </div>
              <h2 className="mt-4 font-display text-2xl font-bold">Coding round</h2>
              <p className="mt-1 text-ink-2">
                Solve DSA problems in C++, Java, Python or JavaScript while the AI asks you to
                explain your approach.
              </p>
              <div className="mt-4 flex flex-wrap gap-2 text-sm text-ink-2">
                {['Hidden tests', 'Hints when stuck', 'Time & space review'].map((t) => (
                  <span key={t} className="rounded-full bg-secondary px-3 py-1">
                    {t}
                  </span>
                ))}
              </div>
              <Button asChild size="lg" className="mt-6">
                <Link href="/coding">
                  Start coding round <ArrowRight weight="bold" />
                </Link>
              </Button>
            </div>
          </HoverLift>
        </StaggerItem>
      </Stagger>

      {/* Stats */}
      <Stagger className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4" delay={0.2}>
        <StaggerItem className="h-full">
          <Stat
            loading={loading}
            label="Total interviews"
            value={interviews.length}
            icon={ChartLineUp}
            tint="bg-brand-violet-soft"
          />
        </StaggerItem>
        <StaggerItem className="h-full">
          <Stat
            loading={loading}
            label="Average score"
            value={avgScore}
            decimals={avgScore !== null && !Number.isInteger(avgScore) ? 1 : 0}
            suffix="/100"
            icon={Target}
            tint="bg-brand-blue-soft"
            hint={`${scores.length} scored`}
          />
        </StaggerItem>
        <StaggerItem className="h-full">
          <Stat
            loading={loading}
            label="Best score"
            value={bestScore}
            suffix="/100"
            icon={Trophy}
            tint="bg-brand-lime-soft"
          />
        </StaggerItem>
        <StaggerItem className="h-full">
          <Stat
            loading={loading}
            label="Completed"
            value={completedInterviews.length}
            icon={CheckCircle}
            tint="bg-brand-yellow-soft"
            hint={interviews.length > 0 ? `of ${interviews.length} started` : undefined}
          />
        </StaggerItem>
      </Stagger>

      <div className="mt-6 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        {/* Score trend */}
        <Reveal
          delay={0.3}
          className="flex min-w-0 flex-col rounded-3xl border bg-card p-5 shadow-soft"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold">Score trend</h3>
            {trend.length >= 2 && <TrendBadge first={trend[0]} last={trend[trend.length - 1]} />}
          </div>
          {loading ? (
            <Skeleton className="mt-4 h-52 w-full rounded-2xl lg:h-auto lg:min-h-52 lg:flex-1" />
          ) : trend.length >= 2 ? (
            <ChartContainer
              config={chartConfig}
              className="mt-4 aspect-auto h-52 w-full lg:h-auto lg:min-h-52 lg:flex-1"
            >
              <AreaChart data={trend} margin={{ left: -20, right: 8, top: 8 }}>
                <defs>
                  <linearGradient id="fillScore" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--pl-blue)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--pl-blue)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis domain={[0, 100]} tickLine={false} axisLine={false} fontSize={12} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Area
                  dataKey="score"
                  type="monotone"
                  stroke="var(--pl-blue)"
                  strokeWidth={2.5}
                  fill="url(#fillScore)"
                  dot={{ r: 3, fill: '#fff', strokeWidth: 2 }}
                />
              </AreaChart>
            </ChartContainer>
          ) : (
            <div className="mt-4 flex h-52 flex-col items-center justify-center rounded-2xl border border-dashed border-input bg-secondary/40 px-6 text-center lg:h-auto lg:min-h-52 lg:flex-1">
              <IconTile icon={ChartLineUp} tint="bg-brand-blue-soft" />
              <p className="mt-3 font-semibold">
                {trend.length === 1 ? 'One score in. One more to go.' : 'Your trend starts here'}
              </p>
              <p className="mt-1 max-w-xs text-sm text-ink-2">
                Finish two scored rounds and this chart shows how your score moves.
              </p>
            </div>
          )}
        </Reveal>

        {/* Resume */}
        <Reveal delay={0.35} className="min-w-0 rounded-3xl border bg-card p-5 shadow-soft">
          <h3 className="font-display text-lg font-bold">Your resume</h3>
          <p className="mt-1 mb-4 text-sm text-ink-2">
            The interviewer reads it to ask about your own projects.
          </p>
          <ResumeUpload />
        </Reveal>
      </div>

      {/* Recent */}
      <Reveal delay={0.4} className="mt-6 rounded-3xl border bg-card shadow-soft">
        <div className="flex items-center justify-between gap-2 p-5 pb-2">
          <div>
            <h3 className="font-display text-lg font-bold">Recent interviews</h3>
            {!loading && recentInterviews.length > 0 && (
              <p className="text-sm text-ink-3">
                Your last {recentInterviews.length} session
                {recentInterviews.length !== 1 ? 's' : ''}
              </p>
            )}
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link href="/history">
              View all <ArrowRight />
            </Link>
          </Button>
        </div>
        {loading ? (
          <ul aria-busy="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-center gap-3 border-t px-5 py-3">
                <Skeleton className="size-8 rounded-lg" />
                <div className="flex-1">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="mt-1.5 h-3 w-1/3" />
                </div>
              </li>
            ))}
          </ul>
        ) : recentInterviews.length === 0 ? (
          <div className="border-t px-5 py-10 text-center">
            <p className="font-semibold">No interviews yet</p>
            <p className="mt-1 text-sm text-ink-2">
              Start one above! Your scores will show up here.
            </p>
          </div>
        ) : (
          <ul>
            {recentInterviews.map((row) => (
              <RecentRow key={row.id} row={row} />
            ))}
          </ul>
        )}
      </Reveal>
    </AppShell>
  );
}

function Stat({
  loading,
  label,
  value,
  ...rest
}: {
  loading: boolean;
  label: string;
  value: number | null;
  suffix?: string;
  icon: Icon;
  tint: string;
  hint?: string;
  decimals?: number;
}) {
  if (loading || value === null) {
    return (
      <div className="h-full rounded-2xl border bg-card p-4 shadow-soft">
        <div className="flex items-center justify-between text-sm text-ink-3">
          {label}
          <IconTile icon={rest.icon} tint={rest.tint} size="sm" />
        </div>
        {loading ? (
          <Skeleton className="mt-3 h-9 w-16 rounded-lg" />
        ) : (
          <>
            <div className="mt-2 font-display text-4xl font-extrabold tracking-tight text-ink-3">
              —
            </div>
            <div className="mt-1 text-xs text-ink-3">No scores yet</div>
          </>
        )}
      </div>
    );
  }
  return <StatCard label={label} value={value} {...rest} />;
}

function TrendBadge({
  first,
  last,
}: {
  first: { label: string; score: number };
  last: { label: string; score: number };
}) {
  const diff = last.score - first.score;
  const variant = diff > 0 ? 'lime' : diff < 0 ? 'pink' : 'outline';
  const text = diff === 0 ? 'Same' : `${diff > 0 ? '+' : ''}${diff}`;
  return (
    <Badge variant={variant}>
      {text} since {first.label}
    </Badge>
  );
}

function RecentRow({ row }: { row: InterviewRow }) {
  const coding = row.type === 'coding';
  const mins = minutes(row);
  const completed = row.status === 'completed';
  const feedbackHref = `/interview/${row.id}/feedback`;
  return (
    <li className="relative flex items-center gap-3 border-t px-5 py-3 transition hover:bg-secondary/50">
      <IconTile
        icon={coding ? Code : Microphone}
        tint={coding ? 'bg-brand-pink-soft' : 'bg-brand-blue-soft'}
        size="sm"
      />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">
          {completed ? (
            // On phones the button is hidden; the row title links to the report instead.
            <Link href={feedbackHref} className="after:absolute after:inset-0 sm:after:hidden">
              {row.role} · {coding ? 'Coding round' : 'Tech screen'}
            </Link>
          ) : (
            <>
              {row.role} · {coding ? 'Coding round' : 'Tech screen'}
            </>
          )}
        </div>
        <div className="text-xs text-ink-3">
          {rowDate(row.created_at)}
          {mins !== null && ` · ${mins} min`}
        </div>
      </div>
      {row.status === 'in_progress' ? (
        <Badge variant="yellow">In progress</Badge>
      ) : row.status === 'abandoned' ? (
        <Badge variant="outline">Left early</Badge>
      ) : (
        <ScorePill score={row.score} />
      )}
      {completed && (
        <Button asChild variant="outline" size="sm" className="max-sm:hidden">
          <Link href={feedbackHref}>View feedback</Link>
        </Button>
      )}
    </li>
  );
}
