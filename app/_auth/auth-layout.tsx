'use client';
// Paper Lab frame around Clerk's <SignIn /> and <SignUp />: a brand panel on
// desktop, a small header on phones. Clerk's appearance is set once in app/layout.tsx.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft, ChartBar, Code, Lock, Microphone } from '@phosphor-icons/react';

import { Logo } from '@/app/src/components/app/app-shell';
import { IconTile } from '@/app/src/components/app/bits';
import { Reveal, Stagger, StaggerItem } from '@/app/src/components/app/motion';
import { VoiceOrb, type OrbState } from '@/app/src/components/app/voice-orb';
import { BRAND_NAME } from '@/lib/brand';

const VALUES = [
  {
    icon: Microphone,
    tint: 'bg-brand-blue-soft',
    text: 'Voice interviews of about 30 minutes, in English or Hinglish',
  },
  {
    icon: Code,
    tint: 'bg-brand-pink-soft',
    text: 'Coding rounds in C++, Java, Python or JavaScript',
  },
  {
    icon: ChartBar,
    tint: 'bg-brand-lime-soft',
    text: 'A report with a score out of 100 after every round',
  },
];

const PRIVACY = 'Your resume and answers stay private.';

function useOrbCycle() {
  const [state, setState] = useState<OrbState>('idle');
  useEffect(() => {
    const id = setInterval(() => setState((s) => (s === 'idle' ? 'talking' : 'idle')), 3200);
    return () => clearInterval(id);
  }, []);
  return state;
}

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <BrandPanel />
      <MobileHeader />
      <main className="flex items-start justify-center px-4 pt-6 pb-16 sm:items-center sm:py-12">
        <Reveal className="flex w-full max-w-[420px] flex-col items-center">
          {children}
          <p className="mt-5 flex items-center justify-center gap-1.5 text-sm text-ink-2 lg:hidden">
            <Lock weight="duotone" className="size-4" /> {PRIVACY}
          </p>
        </Reveal>
      </main>
    </div>
  );
}

function BrandPanel() {
  const state = useOrbCycle();
  return (
    <aside className="relative hidden overflow-hidden border-r bg-brand-blue-soft/40 lg:flex lg:flex-col lg:p-10 xl:p-14">
      <div
        aria-hidden
        className="absolute -top-24 -left-24 size-96 rounded-full bg-brand-violet-soft blur-3xl"
      />
      <div
        aria-hidden
        className="absolute -right-16 -bottom-32 size-96 rounded-full bg-brand-pink-soft blur-3xl"
      />

      <Link href="/" className="relative flex w-fit items-center gap-2">
        <Logo />
        <span className="font-display text-lg font-extrabold">{BRAND_NAME}</span>
      </Link>

      <div className="relative my-auto py-10">
        <div className="flex items-center gap-5">
          <VoiceOrb state={state} className="w-28 shrink-0 xl:w-32" />
          <div className="relative rounded-2xl rounded-tl-md border bg-card px-4 py-3 text-sm shadow-soft">
            <div className="mb-0.5 text-[11px] font-semibold text-ink-3">AI interviewer</div>
            Hi! I&apos;m an AI interviewer. Ready when you are.
          </div>
        </div>

        <h1 className="mt-10 max-w-md font-display text-4xl leading-[1.05] font-extrabold tracking-tight xl:text-5xl">
          Practise the interview <span className="hl">before</span> the interview
        </h1>

        <Stagger className="mt-8 space-y-3" delay={0.15}>
          {VALUES.map((v) => (
            <StaggerItem key={v.text} className="flex items-center gap-3">
              <IconTile icon={v.icon} tint={v.tint} size="sm" />
              <span className="text-ink-2">{v.text}</span>
            </StaggerItem>
          ))}
        </Stagger>
      </div>

      <p className="relative flex items-center gap-2 text-sm text-ink-2">
        <Lock weight="duotone" className="size-4" /> {PRIVACY} They are only used for your own
        interviews.
      </p>
    </aside>
  );
}

function MobileHeader() {
  const state = useOrbCycle();
  return (
    <header className="flex items-center gap-3 px-4 pt-5 lg:hidden">
      <Link
        href="/"
        className="grid size-9 place-items-center rounded-xl border bg-card"
        aria-label="Back to home"
      >
        <ArrowLeft className="size-4" />
      </Link>
      <Link href="/" className="flex items-center gap-2">
        <Logo />
        <span className="font-display text-lg font-extrabold">{BRAND_NAME}</span>
      </Link>
      <VoiceOrb state={state} className="ml-auto w-10" />
    </header>
  );
}
