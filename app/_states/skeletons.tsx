// Paper Lab loading skeletons for the dashboard and history segments.
// They render inside the app shell, so only the page body is sketched here.
import { cn } from '@/app/src/lib/utils';
import { Skeleton } from '@/app/src/components/ui/skeleton';

function Busy({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

function Header() {
  return (
    <>
      <Skeleton className="h-4 w-36" />
      <Skeleton className="mt-3 h-9 w-4/5 max-w-md rounded-xl" />
      <Skeleton className="mt-3 h-4 w-3/5 max-w-sm" />
    </>
  );
}

function StatRow() {
  return (
    <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="rounded-2xl border bg-card p-4 shadow-soft">
          <div className="flex justify-between">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="size-8 rounded-lg" />
          </div>
          <Skeleton className="mt-3 h-9 w-16 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

function Rows({ count, className }: { count: number; className?: string }) {
  return (
    <div className={cn('rounded-3xl border bg-card shadow-soft', className)}>
      <div className="p-5 pb-3">
        <Skeleton className="h-5 w-40" />
      </div>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 border-t px-5 py-3">
          <Skeleton className="size-8 rounded-lg" />
          <div className="flex-1">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="mt-1.5 h-3 w-1/3" />
          </div>
          <Skeleton className="h-6 w-12 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <Busy label="Loading your dashboard…">
      <Header />
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="rounded-3xl border bg-card p-6 shadow-soft">
            <div className="flex items-center gap-3">
              <Skeleton className="size-14 rounded-2xl" />
              <Skeleton className="h-6 w-28 rounded-full" />
            </div>
            <Skeleton className="mt-4 h-6 w-40" />
            <Skeleton className="mt-2 h-4 w-full" />
            <Skeleton className="mt-1.5 h-4 w-2/3" />
            <Skeleton className="mt-6 h-12 w-48 rounded-xl" />
          </div>
        ))}
      </div>
      <StatRow />
      <div className="mt-6 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="rounded-3xl border bg-card p-5 shadow-soft">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="mt-4 h-44 w-full rounded-2xl" />
        </div>
        <div className="rounded-3xl border bg-card p-5 shadow-soft">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="mt-4 h-16 w-full rounded-2xl" />
          <div className="mt-3 flex gap-1.5">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-6 w-16 rounded-full" />
            ))}
          </div>
        </div>
      </div>
      <Rows count={3} className="mt-6" />
    </Busy>
  );
}

export function HistorySkeleton() {
  return (
    <Busy label="Loading your interview history…">
      <Header />
      <StatRow />
      <div className="mt-6 rounded-3xl border bg-card p-5 shadow-soft">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="mt-4 h-44 w-full rounded-2xl" />
      </div>
      <div className="mt-6 flex gap-2">
        <Skeleton className="h-8 w-20 rounded-full" />
        <Skeleton className="h-8 w-24 rounded-full" />
        <Skeleton className="h-8 w-20 rounded-full" />
      </div>
      <Rows count={5} className="mt-4" />
    </Busy>
  );
}
