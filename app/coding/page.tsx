'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  BookOpenText,
  CircleNotch,
  ClockCounterClockwise,
  Desktop,
  Lightbulb,
  Play,
  ShieldCheck,
  Timer,
} from '@phosphor-icons/react';
import { toast } from 'sonner';

import { cn } from '@/app/src/lib/utils';
import { AppShell } from '@/app/src/components/app/app-shell';
import { IconTile, PageHeader } from '@/app/src/components/app/bits';
import { ease, Reveal, Stagger, StaggerItem } from '@/app/src/components/app/motion';
import { Badge } from '@/app/src/components/ui/badge';
import { Button } from '@/app/src/components/ui/button';
import { Label } from '@/app/src/components/ui/label';
import { Switch } from '@/app/src/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/app/src/components/ui/toggle-group';
import { LANGS, TintedCode, type LangId } from './_parts/code-tint';

type Difficulty = 'easy' | 'medium' | 'hard';

const DIFFICULTIES: { id: Difficulty; label: string }[] = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
];

/** How a program reads its input in each language. Every problem uses stdin and stdout. */
const IO_EXAMPLE: Record<LangId, string> = {
  python: `import sys

line = sys.stdin.readline()
nums = list(map(int, line.split()))

# solve, then print the answer
print(sum(nums))`,
  cpp: `#include <bits/stdc++.h>
using namespace std;

int main() {
    long long a, b;
    cin >> a >> b;
    // solve, then print the answer
    cout << a + b << "\\n";
}`,
  java: `import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        long a = sc.nextLong(), b = sc.nextLong();
        // solve, then print the answer
        System.out.println(a + b);
    }
}`,
  javascript: `const input = require('fs').readFileSync(0, 'utf8');
const nums = input.trim().split(/\\s+/).map(Number);

// solve, then print the answer
console.log(nums.reduce((a, b) => a + b, 0));`,
};

const STEPS = [
  {
    icon: BookOpenText,
    tint: 'bg-brand-yellow-soft',
    title: 'Read the problem',
    body: 'Statement and examples on the left. Input comes from stdin, print the answer to stdout.',
  },
  {
    icon: Play,
    tint: 'bg-brand-lime-soft',
    title: 'Run against examples',
    body: 'Check your code on the public examples as often as you like.',
  },
  {
    icon: Lightbulb,
    tint: 'bg-brand-blue-soft',
    title: 'Ask for a hint',
    body: 'Stuck? The AI gives a nudge, and each hint gets more specific.',
  },
  {
    icon: ShieldCheck,
    tint: 'bg-brand-pink-soft',
    title: 'Submit for hidden tests and a review',
    body: 'We run hidden tests, then review time, space and code quality with suggestions.',
  },
];

export default function CodingInterviewPage() {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [language, setLanguage] = useState<LangId>('python');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [useResume, setUseResume] = useState(true);
  const [starting, setStarting] = useState(false);
  const current = LANGS.find((l) => l.id === language) ?? LANGS[2];
  const chip = reduce ? { duration: 0 } : { type: 'spring' as const, stiffness: 500, damping: 38 };

  async function handleStart() {
    setStarting(true);
    try {
      const res = await fetch('/api/interviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'coding', role: 'swe' }),
      });
      if (!res.ok) throw new Error('Failed to create interview');
      const { interview } = await res.json();
      const params = new URLSearchParams({
        difficulty,
        role: 'swe',
        interviewId: interview.id,
        language,
      });
      if (useResume) params.set('useResume', '1');
      router.push(`/coding/session?${params.toString()}`);
    } catch {
      setStarting(false);
      toast.error('Could not start the round', { description: 'Please try again in a moment.' });
    }
  }

  return (
    <AppShell crumb="Coding round">
      <PageHeader
        eyebrow={<Badge variant="pink">2 problems · stdin → stdout</Badge>}
        title={
          <>
            Coding round, with an <span className="hl-pink">AI interviewer</span>
          </>
        }
        sub="Solve DSA problems in a real editor. You get hidden tests, hints when you are stuck, and a review of time, space and code quality at the end."
      />

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        {/* Language */}
        <Reveal
          delay={0.05}
          className="min-w-0 rounded-3xl border bg-card p-5 shadow-soft md:p-6 lg:col-start-1 lg:row-start-1"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl font-bold">Pick your language</h2>
            <span className="text-sm text-ink-3">You can switch inside the round too.</span>
          </div>
          <ToggleGroup
            type="single"
            value={language}
            onValueChange={(v) => v && setLanguage(v as LangId)}
            spacing={2}
            className="mt-4 grid w-full grid-cols-2 sm:grid-cols-4"
            aria-label="Language"
          >
            {LANGS.map((l) => {
              const on = l.id === language;
              return (
                <ToggleGroupItem
                  key={l.id}
                  value={l.id}
                  className={cn(
                    'relative h-14 w-full rounded-2xl border-2 bg-card text-base font-semibold transition-colors hover:bg-secondary data-[state=on]:bg-transparent',
                    on
                      ? 'border-ink hover:bg-transparent'
                      : 'border-line text-ink-2 hover:border-ink/30 hover:text-ink',
                  )}
                >
                  {on && (
                    <motion.span
                      layoutId="lang-chip"
                      className="absolute inset-0 rounded-[14px] bg-ink"
                      transition={chip}
                    />
                  )}
                  <span className={cn('relative', on ? 'text-white' : 'text-ink-2')}>
                    {l.label}
                  </span>
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>

          {/* How input works in this language */}
          <div className="mt-5 overflow-hidden rounded-2xl border bg-[#FFFDF7]">
            <div className="flex items-center gap-2 border-b bg-secondary/70 px-3">
              <span className="flex gap-1.5 py-3 pr-2" aria-hidden>
                <span className="size-2.5 rounded-full bg-brand-pink" />
                <span className="size-2.5 rounded-full bg-brand-yellow" />
                <span className="size-2.5 rounded-full bg-brand-lime" />
              </span>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={current.file}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease }}
                  className="-mb-px rounded-t-lg border border-b-[#FFFDF7] bg-[#FFFDF7] px-3 py-1.5 font-mono text-xs font-medium text-ink"
                >
                  {current.file}
                </motion.span>
              </AnimatePresence>
              <span className="ml-auto text-xs text-ink-3">Reading input</span>
            </div>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={language}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22, ease }}
                className="p-4"
              >
                <TintedCode code={IO_EXAMPLE[language]} lines={10} />
              </motion.div>
            </AnimatePresence>
          </div>
        </Reveal>

        {/* How it works */}
        <Reveal
          delay={0.12}
          className="order-last min-w-0 rounded-3xl border bg-card p-5 shadow-soft md:p-6 lg:order-none lg:col-start-1 lg:row-start-2"
        >
          <h2 className="font-display text-xl font-bold">How the round works</h2>
          <Stagger className="mt-4 grid gap-3 sm:grid-cols-2" delay={0.2}>
            {STEPS.map((s, i) => (
              <StaggerItem key={s.title} className="flex gap-3 rounded-2xl border bg-paper/60 p-4">
                <div className="flex flex-col items-center gap-1">
                  <IconTile icon={s.icon} tint={s.tint} />
                  <span className="font-display text-xs font-bold text-ink-3">0{i + 1}</span>
                </div>
                <div className="min-w-0">
                  <div className="font-semibold">{s.title}</div>
                  <p className="mt-0.5 text-sm text-ink-2">{s.body}</p>
                </div>
              </StaggerItem>
            ))}
          </Stagger>
        </Reveal>

        {/* Side card */}
        <Reveal
          delay={0.18}
          className="rounded-3xl border bg-card p-5 shadow-soft md:p-6 lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1"
        >
          <h2 className="font-display text-xl font-bold">Before you start</h2>
          <ul className="mt-4 space-y-4 text-sm">
            <li className="flex gap-3">
              <IconTile icon={Desktop} tint="bg-brand-violet-soft" size="sm" />
              <div>
                <div className="font-semibold">Laptop or desktop</div>
                <div className="text-ink-2">The editor needs a bigger screen than a phone.</div>
              </div>
            </li>
            <li className="flex gap-3">
              <IconTile icon={Timer} tint="bg-brand-pink-soft" size="sm" />
              <div>
                <div className="font-semibold">2 problems, your pace</div>
                <div className="text-ink-2">
                  Switch between them any time. The timer counts up with no hard stop.
                </div>
              </div>
            </li>
            <li className="flex gap-3">
              <IconTile icon={Lightbulb} tint="bg-brand-yellow-soft" size="sm" />
              <div>
                <div className="font-semibold">Hints when you need them</div>
                <div className="text-ink-2">Each hint is a little more specific than the last.</div>
              </div>
            </li>
          </ul>

          <div className="mt-6">
            <div className="text-sm font-semibold">Difficulty</div>
            <ToggleGroup
              type="single"
              value={difficulty}
              onValueChange={(v) => v && setDifficulty(v as Difficulty)}
              className="mt-2 grid w-full grid-cols-3 rounded-xl bg-secondary p-1"
              aria-label="Difficulty"
            >
              {DIFFICULTIES.map((d) => {
                const on = d.id === difficulty;
                return (
                  <ToggleGroupItem
                    key={d.id}
                    value={d.id}
                    className="relative h-8 w-full rounded-lg text-sm font-medium data-[state=on]:bg-transparent"
                  >
                    {on && (
                      <motion.span
                        layoutId="difficulty-chip"
                        className="absolute inset-0 rounded-lg bg-ink"
                        transition={chip}
                      />
                    )}
                    <span className={cn('relative', on ? 'text-white' : 'text-ink-2')}>
                      {d.label}
                    </span>
                  </ToggleGroupItem>
                );
              })}
            </ToggleGroup>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-secondary/70 px-3 py-2.5">
            <Label htmlFor="use-resume" className="text-sm font-normal text-ink-2">
              Tailor problems to my resume
            </Label>
            <Switch id="use-resume" checked={useResume} onCheckedChange={setUseResume} />
          </div>

          <div className="mt-2 flex items-center justify-between rounded-2xl bg-secondary/70 px-3 py-2 text-sm">
            <span className="text-ink-2">Language</span>
            <span className="font-semibold">{current.label}</span>
          </div>

          <Button
            variant="pop"
            size="lg"
            className="mt-4 w-full disabled:opacity-100"
            onClick={handleStart}
            disabled={starting}
            aria-live="polite"
          >
            {starting ? (
              <>
                <CircleNotch weight="bold" className="animate-spin" /> Starting…
              </>
            ) : (
              <>
                Start session <ArrowRight weight="bold" />
              </>
            )}
          </Button>
          <Button asChild variant="ghost" className="mt-2 w-full">
            <Link href="/history">
              <ClockCounterClockwise /> View past rounds
            </Link>
          </Button>
        </Reveal>
      </div>
    </AppShell>
  );
}
