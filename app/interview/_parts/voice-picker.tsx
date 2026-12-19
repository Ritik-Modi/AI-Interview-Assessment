'use client';
// Interviewer voice picker for the setup page (D4, T12): Payal preselected,
// a short preview clip for each (public/voices/<key>.mp3, made by
// pnpm voice:previews). One clip plays at a time.
import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Pause, Play } from '@phosphor-icons/react';

import { spring } from '@/app/src/components/app/motion';
import { cn } from '@/app/src/lib/utils';
import { previewUrl, VOICES, type VoiceKey } from '@/lib/voice/voices';

export function VoicePicker({
  value,
  onChange,
}: {
  value: VoiceKey;
  onChange: (key: VoiceKey) => void;
}) {
  const [playing, setPlaying] = useState<VoiceKey | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => audioRef.current?.pause(), []);

  function preview(key: VoiceKey) {
    const current = audioRef.current;
    current?.pause();
    if (playing === key) {
      setPlaying(null);
      return;
    }
    const audio = new Audio(previewUrl(key));
    audioRef.current = audio;
    audio.onended = () => setPlaying((p) => (p === key ? null : p));
    audio.onerror = () => setPlaying((p) => (p === key ? null : p));
    setPlaying(key);
    void audio.play().catch(() => setPlaying(null));
  }

  return (
    <div
      role="radiogroup"
      aria-label="Interviewer voice"
      className="mt-4 grid gap-3 sm:grid-cols-3"
    >
      {VOICES.map((v) => {
        const selected = v.key === value;
        const isPlaying = playing === v.key;
        return (
          <div key={v.key} className="relative">
            <motion.button
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(v.key)}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              transition={spring}
              className={cn(
                'relative flex w-full items-center gap-3 rounded-2xl border bg-card p-3.5 pr-14 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
                !selected && 'hover:border-ink/30',
              )}
            >
              {selected && (
                <motion.span
                  layoutId="voice-selected"
                  aria-hidden
                  className="absolute -inset-px rounded-2xl border-2 border-ink shadow-pop-sm"
                  transition={spring}
                />
              )}
              <span
                className={cn(
                  'relative grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors',
                  selected ? 'border-ink bg-brand-yellow' : 'border-input bg-card',
                )}
                aria-hidden
              >
                {selected && <Check weight="bold" className="size-3.5" />}
              </span>
              <span className="relative min-w-0 flex-1">
                <span className="block font-semibold">
                  {v.name}
                  {v.key === 'payal' && (
                    <span className="ml-1.5 text-[11px] font-medium text-ink-3">default</span>
                  )}
                </span>
                <span className="block truncate text-xs text-ink-3">{v.description}</span>
              </span>
            </motion.button>
            <button
              type="button"
              onClick={() => preview(v.key)}
              aria-label={isPlaying ? `Stop ${v.name} preview` : `Hear ${v.name}`}
              title={isPlaying ? 'Stop' : 'Hear a preview'}
              className={cn(
                'absolute top-1/2 right-3 grid size-9 -translate-y-1/2 place-items-center rounded-full border-2 border-ink transition-colors',
                isPlaying ? 'bg-ink text-white' : 'bg-card hover:bg-secondary',
              )}
            >
              {isPlaying ? (
                <Pause weight="fill" className="size-4" />
              ) : (
                <Play weight="fill" className="size-4" />
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}
