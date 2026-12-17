import { Logo } from '@/app/src/components/app/app-shell';

export default function Loading() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="flex min-h-screen flex-col items-center justify-center gap-4"
    >
      <Logo className="size-10 animate-spin [animation-duration:1.6s] motion-reduce:animate-none" />
      <span className="text-sm text-ink-3">Loading…</span>
    </div>
  );
}
