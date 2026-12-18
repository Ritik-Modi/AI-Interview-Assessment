'use client';
// Signed-in app frame: left sidebar on desktop, bottom tab bar on phones (360px),
// top bar with ⌘K search and the main "new interview" action.
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { useClerk, useUser } from '@clerk/nextjs';
import {
  ClockCounterClockwise,
  Code,
  House,
  MagnifyingGlass,
  Microphone,
  Plus,
  SignOut,
  UserCircle,
} from '@phosphor-icons/react';

import { cn } from '@/app/src/lib/utils';
import { BRAND_NAME, BRAND_STAGE } from '@/lib/brand';
import { Avatar, AvatarFallback, AvatarImage } from '@/app/src/components/ui/avatar';
import { Button } from '@/app/src/components/ui/button';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/app/src/components/ui/command';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/app/src/components/ui/dropdown-menu';
import { IconTile, Kbd } from './bits';

const NAV = [
  { href: '/dashboard', label: 'Home', icon: House, tint: 'bg-brand-yellow-soft' },
  { href: '/interview', label: 'Voice interview', icon: Microphone, tint: 'bg-brand-blue-soft' },
  { href: '/coding', label: 'Coding round', icon: Code, tint: 'bg-brand-pink-soft' },
  { href: '/history', label: 'History', icon: ClockCounterClockwise, tint: 'bg-brand-violet-soft' },
];

export function AppShell({ children, crumb }: { children: React.ReactNode; crumb?: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="flex min-h-screen">
      {/* Sidebar (desktop) */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r bg-card/85 px-3 py-4 backdrop-blur md:flex">
        <Link href="/dashboard" className="mb-5 flex items-center gap-2 px-2">
          <Logo />
          <BrandName />
        </Link>
        <button
          onClick={() => setOpen(true)}
          className="mb-4 flex items-center gap-2 rounded-xl border bg-card px-3 py-2 text-left text-sm text-ink-3 shadow-xs transition hover:border-ink/30"
        >
          <MagnifyingGlass className="size-4" /> Search or jump to…
          <span className="ml-auto flex gap-0.5">
            <Kbd>⌘</Kbd>
            <Kbd>K</Kbd>
          </span>
        </button>
        <nav className="flex flex-col gap-1">
          {NAV.map((n) => {
            const active =
              pathname === n.href || (n.href !== '/dashboard' && pathname.startsWith(n.href));
            return (
              <Link
                key={n.href}
                href={n.href}
                className="relative flex items-center gap-3 rounded-xl px-2 py-2 text-sm font-medium"
              >
                {active && (
                  <motion.span
                    layoutId="nav-active"
                    className="absolute inset-0 rounded-xl bg-ink"
                    transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                  />
                )}
                <IconTile icon={n.icon} tint={n.tint} size="sm" className="relative" />
                <span className={cn('relative', active ? 'text-white' : 'text-ink-2')}>
                  {n.label}
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-3">
          <UserMenu />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-paper/80 px-4 backdrop-blur md:px-8">
          <Link href="/dashboard" className="flex items-center gap-2 md:hidden">
            <Logo />
          </Link>
          <div className="hidden text-sm text-ink-3 md:block">{crumb ?? 'Home'}</div>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => setOpen(true)}
              className="grid size-9 place-items-center rounded-xl border bg-card md:hidden"
              aria-label="Search"
            >
              <MagnifyingGlass />
            </button>
            <Button asChild size="sm" className="hidden sm:inline-flex">
              <Link href="/interview">
                <Plus weight="bold" /> New interview
              </Link>
            </Button>
            <div className="md:hidden">
              <UserMenu compact />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-28 md:px-8 md:pt-8 md:pb-16">
          {children}
        </main>
      </div>

      {/* Bottom tabs (phones) */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {NAV.map((n) => {
          const active =
            pathname === n.href || (n.href !== '/dashboard' && pathname.startsWith(n.href));
          return (
            <Link
              key={n.href}
              href={n.href}
              className={cn(
                'flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium',
                active ? 'text-ink' : 'text-ink-3',
              )}
            >
              <n.icon weight={active ? 'fill' : 'regular'} className="size-5" />
              {n.label.split(' ')[0]}
            </Link>
          );
        })}
      </nav>

      <CommandMenu open={open} setOpen={setOpen} />
    </div>
  );
}

/** The wordmark: product name plus the release-stage tag ("Beta"). */
export function BrandName({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <span className="font-display text-lg font-extrabold">{BRAND_NAME}</span>
      {BRAND_STAGE && (
        <span className="rounded-md border-[1.5px] border-ink bg-brand-yellow px-1.5 py-px text-[10px] leading-4 font-bold tracking-wide text-ink uppercase">
          {BRAND_STAGE}
        </span>
      )}
    </span>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={cn('size-7 rounded-lg border-2 border-ink', className)}
      style={{
        background:
          'conic-gradient(var(--pl-yellow) 0 25%, var(--pl-pink) 0 50%, var(--pl-blue) 0 75%, var(--pl-lime) 0)',
      }}
      aria-hidden
    />
  );
}

function UserMenu({ compact }: { compact?: boolean }) {
  const { user } = useUser();
  const { signOut, openUserProfile } = useClerk();
  const name = user?.fullName || user?.username || 'Your account';
  const initials =
    (user?.firstName?.[0] ?? '') + (user?.lastName?.[0] ?? '') || name.slice(0, 1).toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'flex w-full items-center gap-2 rounded-xl text-left',
          !compact && 'border bg-card p-2 hover:border-ink/30',
        )}
      >
        <Avatar className="size-8 border-2 border-ink">
          {user?.imageUrl && <AvatarImage src={user.imageUrl} alt="" />}
          <AvatarFallback className="bg-brand-violet-soft text-xs font-bold">
            {initials}
          </AvatarFallback>
        </Avatar>
        {!compact && (
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{name}</span>
            <span className="block text-xs text-ink-3">Free plan</span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="truncate">{name}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => openUserProfile()}>
          <UserCircle /> Manage account
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => signOut({ redirectUrl: '/' })}>
          <SignOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CommandMenu({ open, setOpen }: { open: boolean; setOpen: (o: boolean) => void }) {
  const router = useRouter();
  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };
  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Search"
      description="Jump to a page or start practising"
    >
      <CommandInput placeholder="Type a command or search…" />
      <CommandList>
        <CommandEmpty>No results.</CommandEmpty>
        <CommandGroup heading="Start">
          <CommandItem onSelect={() => go('/interview')}>
            <Microphone /> Start a voice interview<CommandShortcut>V</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => go('/coding')}>
            <Code /> Start a coding round<CommandShortcut>C</CommandShortcut>
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Go to">
          <CommandItem onSelect={() => go('/dashboard')}>
            <House /> Home
          </CommandItem>
          <CommandItem onSelect={() => go('/history')}>
            <ClockCounterClockwise /> History
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
