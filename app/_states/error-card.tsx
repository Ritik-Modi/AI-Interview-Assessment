'use client';
// Paper Lab error card shared by the route error boundaries (app/error.tsx and
// the dashboard, interview and history segments). Sentry reporting stays in each
// boundary file; this only renders.
import { motion } from 'motion/react';
import { ArrowClockwise, type Icon, WarningCircle } from '@phosphor-icons/react';

import { Button } from '@/app/src/components/ui/button';
import { IconTile } from '@/app/src/components/app/bits';
import { ease } from '@/app/src/components/app/motion';

export function ErrorCard({
  title = 'Something went wrong',
  body,
  digest,
  icon = WarningCircle,
  onRetry,
  secondary,
}: {
  title?: string;
  body: string;
  digest?: string;
  icon?: Icon;
  onRetry: () => void;
  /** A second action that does a full page load, so the broken state is dropped. */
  secondary: { label: string; href: string };
}) {
  return (
    <div
      role="alert"
      className="mx-auto flex w-full max-w-md flex-col items-center rounded-3xl border bg-card px-6 py-10 text-center shadow-soft"
    >
      <motion.div
        initial={{ rotate: -8 }}
        animate={{ rotate: [0, -6, 6, -3, 0] }}
        transition={{ duration: 0.6, ease, delay: 0.2 }}
      >
        <IconTile icon={icon} tint="bg-brand-pink-soft" size="lg" />
      </motion.div>
      <h1 className="mt-5 font-display text-2xl font-bold">{title}</h1>
      <p className="mt-1 max-w-sm text-sm text-ink-2">{body}</p>
      {digest && (
        <p className="mt-3 rounded-lg bg-secondary px-2.5 py-1 font-mono text-xs break-all text-ink-2">
          Error ID: {digest}
        </p>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button variant="pop" onClick={onRetry}>
          <ArrowClockwise weight="bold" /> Try again
        </Button>
        <Button variant="ghost" onClick={() => window.location.assign(secondary.href)}>
          {secondary.label}
        </Button>
      </div>
    </div>
  );
}

/** Full-height centred wrapper for states shown outside the app shell. */
export function CenteredState({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center px-4 py-12">{children}</div>;
}
