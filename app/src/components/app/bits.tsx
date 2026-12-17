'use client';
// Small Paper Lab building blocks shared by every page.
import { motion } from 'motion/react';
import type { Icon } from '@phosphor-icons/react';

import { cn } from '@/app/src/lib/utils';
import { NumberTicker } from '@/app/src/components/ui/number-ticker';

/** Rounded square with an ink border and a soft category tint. */
export function IconTile({
  icon: I,
  tint = 'bg-brand-yellow-soft',
  size = 'md',
  className,
}: {
  icon: Icon;
  tint?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const s =
    size === 'sm'
      ? 'size-8 rounded-lg [&_svg]:size-4'
      : size === 'lg'
        ? 'size-14 rounded-2xl [&_svg]:size-7'
        : 'size-11 rounded-xl [&_svg]:size-5';
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center border-2 border-ink text-ink',
        s,
        tint,
        className,
      )}
    >
      <I weight="duotone" />
    </span>
  );
}

export function PageHeader({
  eyebrow,
  title,
  sub,
  actions,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  sub?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2 text-sm font-medium text-ink-3">{eyebrow}</div>}
        <h1 className="font-display text-3xl font-bold tracking-tight md:text-4xl">{title}</h1>
        {sub && <p className="mt-2 max-w-2xl text-ink-2">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  suffix,
  icon,
  tint,
  hint,
  decimals = 0,
}: {
  label: string;
  value: number;
  suffix?: string;
  icon?: Icon;
  tint?: string;
  hint?: string;
  decimals?: number;
}) {
  return (
    <div className="h-full rounded-2xl border bg-card p-4 shadow-soft">
      <div className="flex items-center justify-between text-sm text-ink-3">
        {label}
        {icon && <IconTile icon={icon} tint={tint} size="sm" />}
      </div>
      <div className="mt-2 font-display text-4xl font-extrabold tracking-tight">
        <NumberTicker value={value} decimalPlaces={decimals} className="tracking-tight text-ink" />
        {suffix && <span className="ml-0.5 text-lg font-semibold text-ink-3">{suffix}</span>}
      </div>
      {hint && <div className="mt-1 text-xs text-ink-3">{hint}</div>}
    </div>
  );
}

export function scoreColor(score: number) {
  return score >= 75 ? 'var(--pl-pass)' : score >= 50 ? 'var(--pl-warn)' : 'var(--pl-fail)';
}

/** Animated ring that draws from 0 to the score. */
export function ScoreRing({
  score,
  size = 148,
  stroke = 12,
}: {
  score: number;
  size?: number;
  stroke?: number;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--pl-line)"
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={scoreColor(score)}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - score / 100) }}
          transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1], delay: 0.2 }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <NumberTicker value={score} className="font-display text-4xl font-extrabold text-ink" />
          <div className="text-xs text-ink-3">out of 100</div>
        </div>
      </div>
    </div>
  );
}

/** Small score chip used in lists. */
export function ScorePill({ score }: { score: number | null }) {
  if (score === null) return <span className="text-sm text-ink-3">—</span>;
  const tone =
    score >= 75
      ? 'bg-brand-lime-soft text-[#3f6212] border-[#cdeb94]'
      : score >= 50
        ? 'bg-brand-yellow-soft text-[#7a5b00] border-[#f5d76e]'
        : 'bg-brand-pink-soft text-[#9d174d] border-[#f9b4dc]';
  return (
    <span
      className={cn(
        'inline-flex min-w-12 justify-center rounded-lg border px-2 py-0.5 font-display text-sm font-bold',
        tone,
      )}
    >
      {score}
    </span>
  );
}

/** A centred block for empty lists: icon, one line, one action. */
export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: Icon;
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-input bg-card/70 px-6 py-12 text-center">
      <motion.div
        animate={{ y: [0, -6, 0] }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
      >
        <IconTile icon={icon} size="lg" tint="bg-brand-yellow-soft" />
      </motion.div>
      <h3 className="mt-4 font-display text-xl font-bold">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-ink-2">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'rounded-md border border-b-2 bg-card px-1.5 py-px font-mono text-[11px] font-semibold text-ink-2',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export function LiveDot({ className }: { className?: string }) {
  return (
    <span className={cn('relative inline-flex size-2', className)}>
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-pass opacity-60" />
      <span className="relative inline-flex size-2 rounded-full bg-pass" />
    </span>
  );
}
