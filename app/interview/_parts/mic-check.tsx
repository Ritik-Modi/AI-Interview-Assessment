'use client';
// Optional mic check for the setup page. Opens the mic with getUserMedia, reads a real
// level from a Web Audio AnalyserNode for a few seconds, then stops every track and
// closes the AudioContext. Nothing is recorded or sent anywhere.
import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle, CircleNotch, Microphone, WarningCircle } from '@phosphor-icons/react';

import { Button } from '@/app/src/components/ui/button';
import { cn } from '@/app/src/lib/utils';

export type MicResult = 'idle' | 'testing' | 'ok' | 'quiet' | 'blocked' | 'missing' | 'error';

const BARS = 14;
const TEST_MS = 4000;
const SAMPLE_MS = 80;
/** RMS level (0..1, after scaling) above which we count the mic as hearing speech. */
const HEARD_LEVEL = 0.12;

export function MicCheck({
  result,
  onResult,
  onHelp,
}: {
  result: MicResult;
  onResult: (r: MicResult) => void;
  onHelp: () => void;
}) {
  const [levels, setLevels] = useState<number[]>(() => Array.from({ length: BARS }, () => 0));
  const [device, setDevice] = useState<string | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const aliveRef = useRef(true);

  const stopAll = useCallback(() => {
    cleanupRef.current?.();
    cleanupRef.current = null;
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      stopAll();
    };
  }, [stopAll]);

  async function test() {
    stopAll();
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined') {
      onResult('error');
      return;
    }
    onResult('testing');
    setLevels(Array.from({ length: BARS }, () => 0));
    // Create the AudioContext inside the click, before any await, so autoplay rules
    // don't leave it suspended.
    const ctx = new AudioContext();

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      onResult(
        name === 'NotAllowedError' || name === 'SecurityError'
          ? 'blocked'
          : name === 'NotFoundError' || name === 'OverconstrainedError'
            ? 'missing'
            : 'error',
      );
      void ctx.close().catch(() => {});
      return;
    }
    // The user left the page while the permission prompt was open.
    if (!aliveRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => {});
      return;
    }

    if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    setDevice(stream.getAudioTracks()[0]?.label || null);

    const buf = new Uint8Array(analyser.fftSize);
    let peak = 0;
    let smooth = 0;
    const sample = window.setInterval(() => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const x = (buf[i] - 128) / 128;
        sum += x * x;
      }
      // Speech RMS is usually 0.02–0.2; scale it so normal talking fills the bars.
      const level = Math.min(1, Math.sqrt(sum / buf.length) * 5);
      smooth += (level - smooth) * 0.5;
      peak = Math.max(peak, smooth);
      setLevels((prev) => [...prev.slice(1), smooth]);
    }, SAMPLE_MS);

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearInterval(sample);
      window.clearTimeout(timer);
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => {});
    };
    const timer = window.setTimeout(() => {
      finish();
      cleanupRef.current = null;
      onResult(peak >= HEARD_LEVEL ? 'ok' : 'quiet');
    }, TEST_MS);
    cleanupRef.current = finish;
  }

  const testing = result === 'testing';
  const ok = result === 'ok';
  const problem = result === 'blocked' || result === 'missing' || result === 'error';

  return (
    <div
      className={cn(
        'mt-4 flex flex-col gap-4 rounded-2xl border p-4 transition-colors sm:flex-row sm:items-center',
        ok
          ? 'border-[#cdeb94] bg-brand-lime-soft'
          : problem
            ? 'border-[#f9b4dc] bg-brand-pink-soft'
            : 'bg-secondary/60',
      )}
    >
      <LevelMeter levels={levels} live={testing} dim={!testing && !ok && result !== 'quiet'} />
      <div className="min-w-0 flex-1" aria-live="polite">
        {result === 'idle' && (
          <>
            <div className="text-sm font-semibold">Not tested yet</div>
            <div className="text-xs text-ink-3">
              Optional. Use headphones if you can, so the AI doesn&apos;t hear itself.
            </div>
          </>
        )}
        {testing && (
          <>
            <div className="text-sm font-semibold">
              Listening… say &ldquo;Hi, I&apos;m ready&rdquo;
            </div>
            <div className="text-xs text-ink-3">The bars should move when you talk.</div>
          </>
        )}
        {ok && (
          <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
            <div className="flex items-center gap-1.5 text-sm font-semibold text-[#3f6212]">
              <CheckCircle weight="fill" className="size-4 text-pass" /> We can hear you
            </div>
            {device && <div className="truncate text-xs text-ink-2">{device}</div>}
          </motion.div>
        )}
        {result === 'quiet' && (
          <>
            <div className="text-sm font-semibold">We barely heard anything</div>
            <div className="text-xs text-ink-2">
              {device ? `${device} · ` : ''}Check the right mic is selected and not muted, then try
              again.
            </div>
          </>
        )}
        {problem && (
          <>
            <div className="flex items-center gap-1.5 text-sm font-semibold text-[#9d174d]">
              <WarningCircle weight="fill" className="size-4" />
              {result === 'blocked'
                ? 'Mic access is blocked'
                : result === 'missing'
                  ? 'No microphone found'
                  : 'Could not open the mic'}
            </div>
            <div className="text-xs text-ink-2">
              {result === 'blocked' ? (
                <button
                  type="button"
                  onClick={onHelp}
                  className="font-semibold text-ink underline underline-offset-4"
                >
                  How to allow it
                </button>
              ) : result === 'missing' ? (
                'Plug in a headset or check your system sound settings.'
              ) : (
                'This browser may not support mic access. Try Chrome or Edge.'
              )}
            </div>
          </>
        )}
      </div>
      <Button variant="outline" onClick={test} disabled={testing} className="sm:shrink-0">
        {testing ? (
          <>
            <CircleNotch className="animate-spin" /> Testing…
          </>
        ) : (
          <>
            <Microphone weight="duotone" /> {result === 'idle' ? 'Test my mic' : 'Test again'}
          </>
        )}
      </Button>
    </div>
  );
}

/** Bars show the real recent mic levels, newest on the right. */
function LevelMeter({ levels, live, dim }: { levels: number[]; live: boolean; dim: boolean }) {
  const reduce = useReducedMotion();
  return (
    <div className="flex h-12 items-end gap-1" aria-hidden>
      {levels.map((l, i) => (
        <motion.span
          key={i}
          className={cn(
            'w-1.5 rounded-full',
            dim ? 'bg-input' : 'bg-ink',
            !live && !dim && 'opacity-60',
          )}
          initial={false}
          animate={{ height: `${Math.max(10, (dim ? 0.2 : l) * 100)}%` }}
          transition={reduce ? { duration: 0 } : { duration: 0.08 }}
        />
      ))}
    </div>
  );
}
