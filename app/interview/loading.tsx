import { VoiceOrb } from '@/app/src/components/app/voice-orb';

// No app shell: this also shows while the full-screen interview room loads.
export default function InterviewLoading() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 text-center"
    >
      <VoiceOrb state="thinking" className="w-32 md:w-40" />
      <div>
        <p className="font-display text-xl font-bold">Getting your interview ready…</p>
        <p className="mt-1 text-sm text-ink-2">This only takes a moment.</p>
      </div>
    </div>
  );
}
