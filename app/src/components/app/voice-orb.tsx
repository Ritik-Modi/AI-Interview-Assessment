'use client';
// The AI interviewer's presence. ElevenLabs UI Orb (WebGL, MIT) loaded only on
// the client; a CSS orb is the fallback for reduced motion, no WebGL, and while it loads.
import dynamic from 'next/dynamic';
import { useSyncExternalStore } from 'react';
import { motion, useReducedMotion } from 'motion/react';

import { cn } from '@/app/src/lib/utils';

export type OrbState = 'idle' | 'listening' | 'thinking' | 'talking';

const Orb = dynamic(() => import('@/app/src/components/ui/orb').then((m) => m.Orb), {
  ssr: false,
  loading: () => <CssOrb state="idle" />,
});

/** Paper Lab colour pairs per state: blue/violet = AI, yellow = it hears you. */
const COLORS: Record<OrbState, [string, string]> = {
  // The orb shader adds white light on top, so pastel pairs read best (its own default is pastel).
  idle: ['#C9D4FF', '#E2D6FF'],
  listening: ['#FFE066', '#FFB8E0'],
  thinking: ['#C2A8FF', '#FFC2E6'],
  talking: ['#7F97FF', '#C6B4FF'],
};

// Checked once per page load. useSyncExternalStore calls this on every render, and making a
// new WebGL context each time (60 fps while the orb animates) exhausts the browser's context
// limit and blanks the orb.
let webglSupport: boolean | undefined;
function hasWebGL() {
  if (webglSupport === undefined) {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      webglSupport = !!gl;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      webglSupport = false;
    }
  }
  return webglSupport;
}
const subscribe = () => () => {};

export function VoiceOrb({
  state,
  inputVolume,
  outputVolume,
  className,
}: {
  state: OrbState;
  /** 0..1 — mic level. In the real app this comes from the LiveKit / Web Audio analyser. */
  inputVolume?: number;
  /** 0..1 — AI voice level. */
  outputVolume?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const webgl = useSyncExternalStore(subscribe, hasWebGL, () => false);
  const manual = inputVolume !== undefined || outputVolume !== undefined;

  return (
    <div className={cn('relative aspect-square', className)}>
      {/* soft halo behind the orb */}
      <motion.div
        aria-hidden
        className="absolute -inset-[12%] rounded-full blur-2xl"
        style={{ background: `radial-gradient(circle, ${COLORS[state][0]}AA, transparent 65%)` }}
        animate={reduce ? undefined : { scale: state === 'idle' ? 1 : [1, 1.08, 1] }}
        transition={{
          duration: state === 'thinking' ? 1.2 : 2.4,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
      />
      {webgl && !reduce ? (
        <div className="relative size-full overflow-hidden rounded-full">
          <Orb
            colors={COLORS[state]}
            agentState={state === 'idle' ? null : state}
            volumeMode={manual ? 'manual' : 'auto'}
            manualInput={inputVolume}
            manualOutput={outputVolume}
          />
        </div>
      ) : (
        <CssOrb state={state} />
      )}
    </div>
  );
}

function CssOrb({ state }: { state: OrbState }) {
  const [a, b] = COLORS[state];
  return (
    <div
      className="relative size-full rounded-full shadow-[inset_0_-12px_30px_rgba(31,28,24,0.12)]"
      style={{
        background: `radial-gradient(circle at 35% 30%, #fff 0 6%, transparent 32%), conic-gradient(from 200deg, ${a}, ${b}, ${a})`,
      }}
    />
  );
}
