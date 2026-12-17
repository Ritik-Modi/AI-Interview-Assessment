import Link from 'next/link';
import { House, Signpost } from '@phosphor-icons/react/dist/ssr';

import { Badge } from '@/app/src/components/ui/badge';
import { Button } from '@/app/src/components/ui/button';
import { CenteredState } from './_states/error-card';

export default function NotFound() {
  return (
    <CenteredState>
      <div className="mx-auto flex w-full max-w-md flex-col items-center rounded-3xl border bg-card px-6 py-10 text-center shadow-soft">
        <div className="relative" aria-hidden>
          <span className="font-display text-8xl font-extrabold tracking-tighter text-ink md:text-9xl">
            4<span className="text-brand-pink">0</span>4
          </span>
          <Badge variant="sticker" className="absolute -top-1 -right-6 bg-brand-yellow">
            Oops
          </Badge>
        </div>
        {/* Same look as IconTile, inlined: a server component can't pass an icon to a client one. */}
        <span className="mt-2 grid size-11 place-items-center rounded-xl border-2 border-ink bg-brand-orange-soft text-ink">
          <Signpost weight="duotone" className="size-5" />
        </span>
        <h1 className="mt-4 font-display text-2xl font-bold">Page not found</h1>
        <p className="mt-1 max-w-sm text-sm text-ink-2">
          The page you&apos;re looking for doesn&apos;t exist or has been moved.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button asChild variant="pop">
            <Link href="/">
              <House weight="bold" /> Back to home
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/dashboard">Go to dashboard</Link>
          </Button>
        </div>
      </div>
    </CenteredState>
  );
}
