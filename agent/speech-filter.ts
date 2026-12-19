// Filters STT events before LiveKit's turn-taking sees them (see
// lib/voice/fillers.ts for the rules). Runs inside the agent's sttNode, so
// it changes what counts as speech without touching the audio:
//
//   • Devanagari fillers are written in Latin script in every transcript.
//   • While the interviewer speaks, a transcript that is only a backchannel
//     ("hmm", "haan", "okay") is dropped. Barge-in needs at least one word
//     (interruption.minWords = 1), so with nothing transcribed the AI keeps
//     talking and no user turn is created.
//   • A thinking filler on its own ("umm", "ek second") is always dropped,
//     so it never ends the candidate's turn.

import { stt } from '@livekit/agents';
import {
  classifyUtterance,
  normalizeTranscript,
  shouldPassToTurnTaking,
} from '@/lib/voice/fillers';

const TEXT_EVENTS = new Set([
  stt.SpeechEventType.INTERIM_TRANSCRIPT,
  stt.SpeechEventType.PREFLIGHT_TRANSCRIPT,
  stt.SpeechEventType.FINAL_TRANSCRIPT,
]);

export type FilterOutcome =
  | { kind: 'pass'; event: stt.SpeechEvent }
  /** Dropped: what it was, for the session's counters. */
  | { kind: 'drop'; reason: 'backchannel' | 'thinking' | 'empty'; final: boolean };

export function filterSpeechEvent(event: stt.SpeechEvent, agentSpeaking: boolean): FilterOutcome {
  const first = event.alternatives?.[0];
  if (!TEXT_EVENTS.has(event.type) || !first) return { kind: 'pass', event };

  const final = event.type === stt.SpeechEventType.FINAL_TRANSCRIPT;
  const text = normalizeTranscript(first.text);
  if (!shouldPassToTurnTaking(text, agentSpeaking)) {
    const kind = classifyUtterance(text);
    return { kind: 'drop', reason: kind === 'speech' ? 'empty' : kind, final };
  }
  if (text === first.text) return { kind: 'pass', event };
  const [, ...rest] = event.alternatives!;
  return { kind: 'pass', event: { ...event, alternatives: [{ ...first, text }, ...rest] } };
}
