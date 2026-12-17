'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Show, UserButton, useAuth } from '@clerk/nextjs';
import {
  ArrowRight,
  Brain,
  ChartBar,
  ChatsCircle,
  Check,
  Code,
  FileText,
  Microphone,
  Plus,
  RocketLaunch,
  Sparkle,
  UploadSimple,
} from '@phosphor-icons/react';

import { cn } from '@/app/src/lib/utils';
import { AnimatedShinyText } from '@/app/src/components/ui/animated-shiny-text';
import { Badge } from '@/app/src/components/ui/badge';
import { Button } from '@/app/src/components/ui/button';
import { Marquee } from '@/app/src/components/ui/marquee';
import { NumberTicker } from '@/app/src/components/ui/number-ticker';
import { Logo } from '@/app/src/components/app/app-shell';
import { IconTile, LiveDot, ScoreRing } from '@/app/src/components/app/bits';
import { HoverLift, InView, Reveal, ease } from '@/app/src/components/app/motion';
import { BRAND_NAME } from '@/lib/brand';
import { ProductPreview } from './_landing/product-preview';

const NAV_LINKS = [
  { href: '#how', label: 'How it works' },
  { href: '#features', label: 'Features' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#faq', label: 'FAQ' },
];

// Product facts (round length, executor languages, report scale), not usage numbers.
const FACTS = [
  { value: 30, suffix: 'min', label: 'voice interview rounds' },
  { value: 4, suffix: '', label: 'coding languages: C++, Java, Python, JS' },
  { value: 100, suffix: 'pt', label: 'feedback report after every round' },
  { value: 2, suffix: '', label: 'ways to answer: English or Hinglish' },
];

const STEPS = [
  {
    icon: UploadSimple,
    tint: 'bg-brand-orange-soft',
    title: 'Add your resume',
    body: 'Upload a PDF. The interviewer reads it so the questions are about your own projects.',
  },
  {
    icon: Plus,
    tint: 'bg-brand-yellow-soft',
    title: 'Pick a round',
    body: 'A voice interview of about 30 minutes, or a coding round of about 45 minutes with 1–2 problems.',
  },
  {
    icon: ChatsCircle,
    tint: 'bg-brand-blue-soft',
    title: 'Talk it through',
    body: 'Answer out loud in English or Hinglish. The AI follows up on what you say, like a real panel.',
  },
  {
    icon: ChartBar,
    tint: 'bg-brand-lime-soft',
    title: 'Read your report',
    body: 'A score out of 100, your strengths, your weak spots and what to practise next.',
  },
];

const FEATURES = [
  {
    icon: Microphone,
    tint: 'bg-brand-blue-soft',
    title: 'Voice-first interviews',
    body: 'A real-time AI interviewer you talk to. No typing. It tells you it is an AI at the start, and it waits for you to finish.',
  },
  {
    icon: Code,
    tint: 'bg-brand-pink-soft',
    title: 'Live code editor',
    body: 'Write code in C++, Java, Python or JavaScript. Run it on the examples, submit against hidden tests, and ask for a hint when stuck.',
  },
  {
    icon: Brain,
    tint: 'bg-brand-violet-soft',
    title: 'Adaptive questions',
    body: 'Follow-ups are based on your resume and your last answer, so no two interviews are the same.',
  },
  {
    icon: ChartBar,
    tint: 'bg-brand-lime-soft',
    title: 'Instant feedback',
    body: 'Scores for communication, problem solving and code quality, ready a few seconds after you finish.',
  },
];

const DOT = {
  blue: 'bg-brand-blue',
  pink: 'bg-brand-pink',
  violet: 'bg-brand-violet',
  teal: 'bg-brand-teal',
  orange: 'bg-brand-orange',
  lime: 'bg-brand-lime',
} as const;

const TOPICS: { label: string; dot: keyof typeof DOT }[] = [
  { label: 'Software Engineer', dot: 'blue' },
  { label: 'Arrays & hash maps', dot: 'pink' },
  { label: 'Frontend', dot: 'orange' },
  { label: 'OOP & design', dot: 'violet' },
  { label: 'DBMS indexing', dot: 'teal' },
  { label: 'Projects deep-dive', dot: 'lime' },
  { label: 'Backend', dot: 'teal' },
  { label: 'Stacks & queues', dot: 'pink' },
  { label: 'React & JavaScript', dot: 'orange' },
  { label: 'Full-Stack', dot: 'violet' },
  { label: 'AI Engineer', dot: 'blue' },
  { label: 'Time complexity', dot: 'pink' },
  { label: 'SQL joins', dot: 'teal' },
  { label: 'Tell me about yourself', dot: 'lime' },
];

/** A fixed example report for the landing page. Not a real user's data. */
const SAMPLE_REPORT = {
  role: 'Software Engineer',
  type: 'Technical screen',
  score: 76,
  summary:
    'You explained your projects clearly and handled follow-ups on your chat app well. Answers on database indexing and time complexity were correct but short; add one concrete example each time.',
  strengths: [
    'Clear structure when walking through the Socket.io chat project',
    'Good trade-off thinking on REST vs WebSockets',
  ],
  weakness: 'Indexing answer missed composite indexes and when they help',
};

const FAQS = [
  {
    q: 'Is the interviewer a real person?',
    a: 'No. It is an AI, and it says so at the start of every interview. It listens, asks follow-ups and scores your answers.',
  },
  {
    q: 'Can I answer in Hinglish?',
    a: 'Yes. Answer in English, Hinglish or a mix. The report judges what you said, not your accent.',
  },
  {
    q: 'How long is a round?',
    a: 'A voice interview takes about 30 minutes. A coding round takes about 45 minutes and has 1–2 problems.',
  },
  {
    q: 'Which languages can I code in?',
    a: 'C++, Java, Python and JavaScript. Your code runs against the examples and then against hidden tests.',
  },
  {
    q: 'What is in the feedback report?',
    a: 'A score out of 100, a short summary, your strengths, your weaknesses and concrete suggestions for what to practise next.',
  },
  {
    q: 'What happens to my resume?',
    a: 'It is only used to ask you questions in your own interviews. You can replace it any time.',
  },
  {
    q: 'Do I need to install anything?',
    a: 'No. It runs in the browser. You need a microphone, and the coding round works best on a laptop.',
  },
];

export default function Home() {
  // Signed-in visitors go straight to their dashboard; everyone else signs up.
  const { isSignedIn } = useAuth();
  const startHref = isSignedIn ? '/dashboard' : '/sign-up';

  return (
    <div className="overflow-x-clip">
      <Nav />

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-4 pt-32 text-center md:pt-40">
        <Reveal className="flex justify-center">
          <span className="inline-flex items-center gap-2 rounded-full border bg-card px-3.5 py-1.5 text-sm shadow-soft">
            <LiveDot />
            <AnimatedShinyText className="mx-0 max-w-none via-ink font-medium text-ink-2/80">
              AI mock interviews for <span className="max-sm:hidden">campus </span>placements
            </AnimatedShinyText>
          </span>
        </Reveal>
        <Reveal delay={0.06}>
          <h1 className="mx-auto mt-6 max-w-5xl font-display text-[2.6rem] leading-[1.02] font-extrabold tracking-tight text-balance sm:text-6xl md:text-7xl lg:text-[5.25rem]">
            Practise interviews <span className="hl whitespace-nowrap">out loud</span> with an AI
            that <span className="hl-pink">reads your resume</span>
          </h1>
        </Reveal>
        <Reveal delay={0.12}>
          <p className="mx-auto mt-6 max-w-2xl text-base text-pretty text-ink-2 md:text-lg">
            Voice rounds of about 30 minutes, coding rounds with hidden tests, and a report with a
            score out of 100 after every session. Answer in English or Hinglish.
          </p>
        </Reveal>
        <Reveal
          delay={0.18}
          className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row"
        >
          <Button asChild variant="pop" size="lg" className="w-full sm:w-auto">
            <Link href={startHref}>
              Start a mock interview <ArrowRight weight="bold" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
            <a href="#sample-report">
              <FileText weight="duotone" /> See a sample report
            </a>
          </Button>
        </Reveal>
        <Reveal delay={0.22}>
          <p className="mt-4 text-sm text-ink-3">Free to start. No card needed.</p>
        </Reveal>

        <Reveal delay={0.3} className="mt-12 md:mt-16">
          <ProductPreview />
        </Reveal>
      </section>

      {/* Facts */}
      <section className="mx-auto mt-16 max-w-6xl px-4 md:mt-24">
        <InView className="grid grid-cols-2 gap-4 rounded-3xl border bg-card p-5 shadow-soft md:grid-cols-4 md:p-6">
          {FACTS.map((f, i) => (
            <div key={f.label} className={cn('px-1 md:px-4', i > 0 && 'md:border-l')}>
              <div className="font-display text-4xl font-extrabold tracking-tight md:text-5xl">
                <NumberTicker value={f.value} className="tracking-tight text-ink" />
                {f.suffix && (
                  <span className="ml-1 text-xl font-semibold text-ink-3">{f.suffix}</span>
                )}
              </div>
              <div className="mt-1 text-sm text-ink-2">{f.label}</div>
            </div>
          ))}
        </InView>
      </section>

      {/* How it works */}
      <Section
        id="how"
        eyebrow="How it works"
        title={
          <>
            From resume to report in <span className="hl">four steps</span>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <InView key={s.title} delay={i * 0.06} className="h-full">
              <div className="relative h-full rounded-3xl border bg-card p-5 shadow-soft">
                <span className="absolute top-4 right-5 font-display text-5xl font-extrabold text-line">
                  {i + 1}
                </span>
                <IconTile icon={s.icon} tint={s.tint} />
                <h3 className="mt-4 font-display text-lg font-bold">{s.title}</h3>
                <p className="mt-1 text-sm text-ink-2">{s.body}</p>
              </div>
            </InView>
          ))}
        </div>
      </Section>

      {/* Features */}
      <Section
        id="features"
        eyebrow="Features"
        title={
          <>
            Everything you need to <span className="hl-pink">prepare</span>
          </>
        }
      >
        <div className="grid gap-4 md:grid-cols-2">
          {FEATURES.map((f, i) => (
            <InView key={f.title} delay={i * 0.06}>
              <HoverLift className="flex h-full gap-4 rounded-3xl border bg-card p-6 shadow-soft">
                <IconTile icon={f.icon} tint={f.tint} size="lg" />
                <div>
                  <h3 className="font-display text-xl font-bold">{f.title}</h3>
                  <p className="mt-1 text-ink-2">{f.body}</p>
                </div>
              </HoverLift>
            </InView>
          ))}
        </div>
      </Section>

      {/* Roles & topics */}
      <section className="mt-16 md:mt-24" aria-label="Roles and topics you can practise">
        <InView>
          <p className="px-4 text-center text-sm font-medium text-ink-3">
            Roles and topics you can practise
          </p>
          <div className="relative mt-4">
            <Marquee pauseOnHover className="[--duration:45s]">
              {TOPICS.map((t) => (
                <TopicChip key={t.label} {...t} />
              ))}
            </Marquee>
            <Marquee reverse pauseOnHover className="[--duration:50s]">
              {[...TOPICS].reverse().map((t) => (
                <TopicChip key={t.label} {...t} />
              ))}
            </Marquee>
            <div className="pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-paper md:w-40" />
            <div className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-paper md:w-40" />
          </div>
        </InView>
      </section>

      {/* Sample report */}
      <Section
        id="sample-report"
        eyebrow="After every round"
        title={
          <>
            A report that tells you <span className="hl">what to fix</span>
          </>
        }
      >
        <InView>
          <Link href={startHref} className="group block">
            <HoverLift className="grid gap-6 rounded-3xl border bg-card p-5 shadow-soft md:grid-cols-[auto_1fr] md:p-8">
              <div className="flex flex-col items-center gap-3 md:border-r md:pr-8">
                <ScoreRing score={SAMPLE_REPORT.score} />
                <div className="text-center">
                  <div className="font-semibold">{SAMPLE_REPORT.role}</div>
                  <div className="text-sm text-ink-3">{SAMPLE_REPORT.type} · sample</div>
                </div>
              </div>
              <div className="min-w-0">
                <p className="text-ink-2">{SAMPLE_REPORT.summary}</p>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl bg-brand-lime-soft p-4">
                    <div className="text-sm font-bold text-[#3f6212]">Strengths</div>
                    <ul className="mt-2 space-y-2 text-sm">
                      {SAMPLE_REPORT.strengths.map((s) => (
                        <li key={s} className="flex gap-2">
                          <Check weight="bold" className="mt-0.5 size-4 shrink-0 text-pass" />
                          {s}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-2xl bg-brand-pink-soft p-4">
                    <div className="text-sm font-bold text-[#9d174d]">To work on</div>
                    <ul className="mt-2 space-y-2 text-sm">
                      <li className="flex gap-2">
                        <Sparkle weight="fill" className="mt-0.5 size-4 shrink-0 text-brand-pink" />
                        {SAMPLE_REPORT.weakness}
                      </li>
                    </ul>
                  </div>
                </div>
                <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold underline-offset-4 group-hover:underline">
                  Get your own report{' '}
                  <ArrowRight
                    weight="bold"
                    className="transition-transform group-hover:translate-x-0.5"
                  />
                </div>
              </div>
            </HoverLift>
          </Link>
        </InView>
      </Section>

      {/* Pricing */}
      <Section
        id="pricing"
        eyebrow="Pricing"
        title={
          <>
            Start <span className="hl">free</span>
          </>
        }
      >
        <div className="grid gap-4 md:grid-cols-2">
          <InView className="h-full">
            <div className="flex h-full flex-col rounded-3xl border-2 border-ink bg-card p-6 shadow-soft">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-xl font-bold">Free plan</h3>
                <Badge variant="lime">Available now</Badge>
              </div>
              <div className="mt-3 font-display text-5xl font-extrabold">₹0</div>
              <p className="mt-1 text-sm text-ink-2">Free while we are in early access.</p>
              <ul className="mt-5 space-y-2.5 text-sm">
                {[
                  'Voice interviews and coding rounds',
                  'Full feedback report every time',
                  'Resume-aware questions',
                  'English or Hinglish answers',
                ].map((t) => (
                  <li key={t} className="flex gap-2">
                    <Check weight="bold" className="mt-0.5 size-4 shrink-0 text-pass" />
                    {t}
                  </li>
                ))}
              </ul>
              <Button asChild size="lg" className="mt-6 w-full">
                <Link href={startHref}>
                  {isSignedIn ? 'Go to your dashboard' : 'Create a free account'}
                </Link>
              </Button>
            </div>
          </InView>
          <InView delay={0.06} className="h-full">
            <div className="flex h-full flex-col rounded-3xl border border-dashed border-input bg-card/70 p-6">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-xl font-bold">Paid plans</h3>
                <Badge variant="outline">Coming soon</Badge>
              </div>
              <IconTile icon={RocketLaunch} tint="bg-brand-violet-soft" className="mt-4" />
              <p className="mt-4 text-ink-2">
                More practice and longer plans for placement season. We will share prices here
                before they go live.
              </p>
              <p className="mt-auto pt-6 text-sm text-ink-3">
                Until then, the free plan has everything in the product.
              </p>
            </div>
          </InView>
        </div>
      </Section>

      {/* FAQ */}
      <Section id="faq" eyebrow="FAQ" title="Questions people ask">
        <InView className="mx-auto max-w-3xl divide-y rounded-3xl border bg-card shadow-soft">
          {FAQS.map((f) => (
            <FaqItem key={f.q} {...f} />
          ))}
        </InView>
      </Section>

      {/* Final CTA */}
      <section className="mx-auto mt-16 max-w-6xl px-4 md:mt-24">
        <InView className="relative overflow-hidden rounded-3xl bg-ink px-6 py-12 text-center text-white md:py-16">
          <div
            aria-hidden
            className="absolute inset-0 [background-image:radial-gradient(#ffffff55_1.1px,transparent_1.2px)] [background-size:22px_22px] opacity-25"
          />
          <div className="relative">
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-balance md:text-5xl">
              Your next interview is a practice run away
            </h2>
            <p className="mx-auto mt-3 max-w-lg text-white/70">
              Sign up, add your resume and start your first round in a few minutes.
            </p>
            <Button
              asChild
              variant="pop"
              size="lg"
              className="mt-8 shadow-[3px_3px_0_#fff] hover:shadow-[4px_4px_0_#fff] active:shadow-[1px_1px_0_#fff]"
            >
              <Link href={startHref}>
                Start free <ArrowRight weight="bold" />
              </Link>
            </Button>
          </div>
        </InView>
      </section>

      <footer className="mx-auto mt-16 flex max-w-6xl flex-col items-center justify-between gap-4 border-t px-4 py-8 text-sm text-ink-3 sm:flex-row">
        <div className="flex items-center gap-2">
          <Logo className="size-6" />
          <span className="font-display font-bold text-ink">{BRAND_NAME}</span>
        </div>
        <nav className="flex gap-5" aria-label="Footer">
          <a href="#how" className="hover:text-ink">
            How it works
          </a>
          <a href="#faq" className="hover:text-ink">
            FAQ
          </a>
        </nav>
        <span>
          © {new Date().getFullYear()} {BRAND_NAME}
        </span>
      </footer>
    </div>
  );
}

function Nav() {
  return (
    <header className="fixed inset-x-0 top-3 z-50 px-3 md:top-5">
      <nav className="mx-auto flex h-14 max-w-5xl items-center gap-2 rounded-full border bg-card/85 pr-2 pl-4 shadow-soft backdrop-blur-md">
        <Link href="/" className="flex items-center gap-2">
          <Logo />
          <span className="font-display text-lg font-extrabold max-[380px]:hidden">
            {BRAND_NAME}
          </span>
        </Link>
        <div className="ml-6 hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="rounded-full px-3 py-1.5 text-sm font-medium text-ink-2 transition hover:bg-secondary hover:text-ink"
            >
              {l.label}
            </a>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <Show when="signed-in">
            <Button asChild variant="pop" size="sm" className="rounded-full">
              <Link href="/dashboard">Dashboard</Link>
            </Button>
            <span className="ml-1 flex">
              <UserButton />
            </span>
          </Show>
          <Show when="signed-out">
            <Button asChild variant="ghost" size="sm" className="rounded-full">
              <Link href="/sign-in">Sign in</Link>
            </Button>
            <Button asChild variant="pop" size="sm" className="rounded-full">
              <Link href="/sign-up">Start free</Link>
            </Button>
          </Show>
        </div>
      </nav>
    </header>
  );
}

function Section({
  id,
  eyebrow,
  title,
  children,
}: {
  id?: string;
  eyebrow: string;
  title: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="mx-auto mt-16 max-w-6xl scroll-mt-24 px-4 md:mt-24">
      <InView className="mb-8 text-center">
        <div className="text-sm font-semibold tracking-wider text-ink-3 uppercase">{eyebrow}</div>
        <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-balance md:text-5xl">
          {title}
        </h2>
      </InView>
      {children}
    </section>
  );
}

function TopicChip({ label, dot }: { label: string; dot: keyof typeof DOT }) {
  return (
    <span className="flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm font-medium whitespace-nowrap shadow-xs">
      <span className={cn('size-2.5 rounded-full', DOT[dot])} />
      {label}
    </span>
  );
}

function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center gap-4 px-5 py-4 text-left font-semibold transition hover:bg-secondary/50 focus-visible:bg-secondary/50 focus-visible:outline-none md:px-6"
        >
          <span className="flex-1">{q}</span>
          <motion.span
            animate={{ rotate: open ? 45 : 0 }}
            transition={{ duration: 0.25, ease }}
            className="grid size-7 shrink-0 place-items-center rounded-full border bg-card"
          >
            <Plus weight="bold" className="size-3.5" />
          </motion.span>
        </button>
      </h3>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={id}
            role="region"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease }}
            className="overflow-hidden"
          >
            <p className="px-5 pb-5 text-ink-2 md:px-6">{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
