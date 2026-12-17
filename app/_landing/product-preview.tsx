'use client';
// Landing hero visual: a looping, scripted preview of the interview room.
// The transcript is a fixed sample written for the landing page, not user data.
import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { MeshGradient } from '@paper-design/shaders-react';
import { Lock, Microphone, MicrophoneSlash, Pause, Phone } from '@phosphor-icons/react';

import { cn } from '@/app/src/lib/utils';
import { Badge } from '@/app/src/components/ui/badge';
import { LiveDot } from '@/app/src/components/app/bits';
import { ease } from '@/app/src/components/app/motion';
import { VoiceOrb, type OrbState } from '@/app/src/components/app/voice-orb';

const SAMPLE_TRANSCRIPT = [
  {
    who: 'ai' as const,
    text: "Hi! I'm your AI interviewer for a 30-minute Software Engineer screen. I'm an AI, so feel free to answer in English or Hinglish. Ready?",
  },
  { who: 'me' as const, text: 'Yes, ready.' },
  {
    who: 'ai' as const,
    text: 'Your resume says you built a chat app with Socket.io. How did you handle reconnects?',
  },
  {
    who: 'me' as const,
    text: 'Basically humne client pe exponential backoff lagaya tha, aur server pe last message id track karte the…',
  },
  {
    who: 'ai' as const,
    text: 'Good. What happens to messages a user sends while they are offline?',
  },
];

type Beat = { state: OrbState; shown: number; ms: number };
const TIMELINE: Beat[] = (() => {
  const t: Beat[] = [];
  SAMPLE_TRANSCRIPT.forEach((turn, i) => {
    if (turn.who === 'ai') {
      t.push({ state: 'thinking', shown: i, ms: 1100 });
      t.push({ state: 'talking', shown: i + 1, ms: 3000 });
    } else {
      t.push({ state: 'listening', shown: i + 1, ms: 2800 });
    }
  });
  t.push({ state: 'idle', shown: SAMPLE_TRANSCRIPT.length, ms: 2600 });
  return t;
})();

const STATE_LABEL: Record<OrbState, string> = {
  idle: 'Waiting',
  talking: 'AI is speaking',
  listening: 'Listening to you',
  thinking: 'Thinking',
};

export function ProductPreview() {
  const reduce = useReducedMotion();
  const [beat, setBeat] = useState(0);
  const [vol, setVol] = useState(0);
  const { state, shown } = TIMELINE[beat];

  useEffect(() => {
    const t = setTimeout(() => setBeat((b) => (b + 1) % TIMELINE.length), TIMELINE[beat].ms);
    return () => clearTimeout(t);
  }, [beat]);

  // Simulated voice level for the demo.
  useEffect(() => {
    if (state !== 'talking' && state !== 'listening') return;
    let n = 0;
    const id = setInterval(() => {
      n += 1;
      setVol(0.35 + 0.45 * Math.abs(Math.sin(n * 0.7)) * (0.6 + Math.random() * 0.4));
    }, 140);
    return () => clearInterval(id);
  }, [state]);

  const level = state === 'talking' || state === 'listening' ? vol : 0;
  const visible = SAMPLE_TRANSCRIPT.slice(0, shown).slice(-4);

  return (
    <div className="relative mx-auto max-w-5xl">
      {/* Pastel shader backdrop. The CSS gradient shows while WebGL loads or when it is off. */}
      <div
        aria-hidden
        className="absolute -inset-3 overflow-hidden rounded-[2.25rem] bg-[linear-gradient(135deg,var(--pl-blue-soft),var(--pl-violet-soft)_40%,var(--pl-pink-soft)_70%,var(--pl-yellow-soft))] md:-inset-8 md:rounded-[3rem]"
      >
        <MeshGradient
          className="size-full"
          colors={['#C9D4FF', '#E2D4FF', '#FFCBE9', '#FFE89A']}
          distortion={0.8}
          swirl={0.35}
          speed={reduce ? 0 : 0.25}
        />
      </div>

      <div className="relative overflow-hidden rounded-3xl border bg-card text-left shadow-[0_30px_80px_-20px_rgb(31_28_24/0.25)]">
        <div className="flex items-center gap-3 border-b bg-secondary/60 px-4 py-2.5">
          <div className="flex gap-1.5" aria-hidden>
            <span className="size-3 rounded-full bg-[#ff6b6b]" />
            <span className="size-3 rounded-full bg-brand-yellow" />
            <span className="size-3 rounded-full bg-brand-lime" />
          </div>
          <div className="mx-auto flex items-center gap-2 truncate rounded-lg border bg-card px-3 py-1 text-xs text-ink-3">
            <LiveDot /> Sample interview
          </div>
          <span className="w-12 max-sm:hidden" />
        </div>

        <div className="grid md:grid-cols-[1fr_1.1fr]">
          <div className="relative flex flex-col items-center justify-between gap-4 bg-brand-blue-soft/50 p-5 md:p-8">
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <Badge variant="blue" className="bg-card">
                Project deep-dive
              </Badge>
              <span className="rounded-full border bg-card px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums">
                12:48
              </span>
            </div>
            <VoiceOrb
              state={state}
              outputVolume={state === 'talking' ? level : 0}
              inputVolume={state === 'listening' ? level : 0}
              className="w-40 sm:w-48 md:w-56"
            />
            <div className="flex flex-col items-center gap-3">
              <div className="flex h-6 items-center gap-2 text-sm font-semibold" aria-hidden>
                <AnimatePresence mode="wait">
                  <motion.span
                    key={state}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
                  >
                    {STATE_LABEL[state]}
                  </motion.span>
                </AnimatePresence>
                {state === 'listening' && <LevelBars level={level} />}
              </div>
              <div className="flex items-center gap-2" aria-hidden>
                <span className="grid size-10 place-items-center rounded-full border bg-card">
                  {state === 'listening' ? (
                    <Microphone weight="fill" className="size-4" />
                  ) : (
                    <MicrophoneSlash className="size-4 text-ink-3" />
                  )}
                </span>
                <span className="grid size-10 place-items-center rounded-full border bg-card">
                  <Pause weight="fill" className="size-4" />
                </span>
                <span className="grid h-10 place-items-center rounded-full bg-fail px-4 text-sm font-semibold text-white">
                  <span className="flex items-center gap-1.5">
                    <Phone weight="fill" className="size-4 rotate-[135deg]" /> End
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col border-t md:border-t-0 md:border-l">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <span className="text-sm font-semibold">Live transcript</span>
              <span className="text-xs text-ink-3">English + Hinglish</span>
            </div>
            <div
              className="flex h-72 flex-col justify-end gap-2.5 overflow-hidden p-4 md:h-96"
              aria-label="Sample interview transcript"
            >
              <AnimatePresence initial={false}>
                {visible.map((t) => (
                  <motion.div
                    key={t.text}
                    layout
                    initial={{ opacity: 0, y: 14, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.15 } }}
                    transition={{ duration: 0.35, ease }}
                    className={cn('flex', t.who === 'me' ? 'justify-end' : 'justify-start')}
                  >
                    <div
                      className={cn(
                        'max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm',
                        t.who === 'ai'
                          ? 'rounded-bl-md bg-secondary'
                          : 'rounded-br-md border border-[#f5d76e] bg-brand-yellow-soft',
                      )}
                    >
                      <div className="mb-0.5 text-[11px] font-semibold text-ink-3">
                        {t.who === 'ai' ? 'AI interviewer' : 'You'}
                      </div>
                      {t.text}
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
              {state === 'thinking' && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex w-fit gap-1 rounded-2xl rounded-bl-md bg-secondary px-3.5 py-3"
                  aria-label="AI is thinking"
                >
                  {[0, 1, 2].map((d) => (
                    <motion.span
                      key={d}
                      className="size-1.5 rounded-full bg-ink-3"
                      animate={{ y: [0, -3, 0] }}
                      transition={{ duration: 0.8, repeat: Infinity, delay: d * 0.15 }}
                    />
                  ))}
                </motion.div>
              )}
            </div>
            <div className="flex items-center gap-2 border-t px-4 py-3 text-xs text-ink-3">
              <Lock weight="duotone" className="size-4" /> The interviewer is an AI and says so at
              the start.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function LevelBars({ level }: { level: number }) {
  return (
    <span className="flex h-4 items-end gap-0.5" aria-hidden>
      {[0.6, 1, 0.75, 0.9].map((m, i) => (
        <span
          key={i}
          className="w-1 rounded-full bg-brand-blue transition-[height] duration-150"
          style={{ height: `${Math.max(20, level * m * 100)}%` }}
        />
      ))}
    </span>
  );
}
