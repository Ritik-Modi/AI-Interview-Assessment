'use client';
// Interview room. Voice runs on LiveKit (T12, _parts/voice-session.tsx).
// ?legacy=1 keeps the first flow (browser speech + "Done speaking"), which
// is also used when voice is off on the server.

import { useCallback, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { LegacySession } from './_parts/legacy-session';
import { VoiceSession } from './_parts/voice-session';

export default function InterviewSessionPage() {
  const legacy = useSearchParams().get('legacy') === '1';
  const [unavailable, setUnavailable] = useState(false);
  const onUnavailable = useCallback(() => setUnavailable(true), []);

  if (legacy) return <LegacySession />;
  if (unavailable) {
    return (
      <LegacySession notice="Live voice is not available right now, so this interview uses your browser's speech instead." />
    );
  }
  return <VoiceSession onUnavailable={onUnavailable} />;
}
