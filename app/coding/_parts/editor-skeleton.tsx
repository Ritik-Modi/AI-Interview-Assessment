import { Skeleton } from '@/app/src/components/ui/skeleton';

const SKELETON_WIDTHS = ['w-1/3', '', 'w-1/2', 'w-2/5', 'w-3/5', 'w-1/2', 'w-2/3', 'w-1/4'];

export function EditorSkeleton() {
  return (
    <div className="size-full space-y-3 bg-[#FFFDF7] p-5" aria-label="Loading editor">
      {SKELETON_WIDTHS.map((w, i) => (
        <div key={i} className="flex items-center gap-4">
          <Skeleton className="h-3 w-4 bg-line" />
          {w && <Skeleton className={`h-3 bg-line ${w}`} />}
        </div>
      ))}
    </div>
  );
}
