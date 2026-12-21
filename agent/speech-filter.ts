// Filters STT events before LiveKit's turn-taking sees them (see
// lib/voice/fillers.ts for the rules). Runs inside the agent's sttNode, so
// it changes what counts as speech without touching the audio:
//
//   • Devanagari fillers are written in Latin script in every transcript;
//     words in other scripts (Scribe guessing Arabic for "hmm") are dropped.
//   • While the interviewer speaks, a transcript that is only a backchannel
//     ("hmm", "haan", "okay") is dropped. Barge-in needs two words
//     (interruption.minWords), so with nothing transcribed the AI keeps
//     talking and no user turn is created.
//   • While it listens, a backchannel or filler alone ("Mm-hmm.", "umm") is
//     held (SpeechGate) and put in front of the candidate's next real words,
//     so it never ends their turn on its own. A held acknowledgement ("okay",
//     "yes", "haan") with nothing after it goes through as a short answer
//     once the candidate has been quiet for releaseAfterMs; a thinking filler
//     alone never does.

import { stt } from '@livekit/agents';
import { classifyUtterance, normalizeTranscript, turnAction } from '@/lib/voice/fillers';

const TEXT_EVENTS = new Set([
  stt.SpeechEventType.INTERIM_TRANSCRIPT,
  stt.SpeechEventType.PREFLIGHT_TRANSCRIPT,
  stt.SpeechEventType.FINAL_TRANSCRIPT,
]);

export type DropReason = 'backchannel' | 'thinking' | 'empty';

export type FilterOutcome =
  | { kind: 'pass'; event: stt.SpeechEvent }
  /** A filler or backchannel while the interviewer listens (text normalized). */
  | { kind: 'hold'; event: stt.SpeechEvent; reason: 'backchannel' | 'thinking'; final: boolean }
  /** Dropped: what it was, for the session's counters. */
  | { kind: 'drop'; reason: DropReason; final: boolean };

function withText(event: stt.SpeechEvent, text: string): stt.SpeechEvent {
  const [first, ...rest] = event.alternatives!;
  if (first.text === text) return event;
  return { ...event, alternatives: [{ ...first, text }, ...rest] };
}

export function filterSpeechEvent(event: stt.SpeechEvent, agentSpeaking: boolean): FilterOutcome {
  const first = event.alternatives?.[0];
  if (!TEXT_EVENTS.has(event.type) || !first) return { kind: 'pass', event };

  const final = event.type === stt.SpeechEventType.FINAL_TRANSCRIPT;
  const text = normalizeTranscript(first.text);
  const action = turnAction(text, agentSpeaking);
  if (action === 'pass') return { kind: 'pass', event: withText(event, text) };
  const kind = classifyUtterance(text);
  const reason = kind === 'speech' ? 'empty' : kind;
  if (action === 'drop') return { kind: 'drop', reason, final };
  return {
    kind: 'hold',
    event: withText(event, text),
    reason: reason === 'thinking' ? 'thinking' : 'backchannel',
    final,
  };
}

export type SpeechGateOptions = {
  /** Quiet time after a held acknowledgement before it goes through as an answer. */
  releaseAfterMs: number;
  /** Sends a released transcript on to turn-taking. */
  release(event: stt.SpeechEvent): void;
  /** Nothing is released while either side is speaking. */
  busy(): boolean;
};

/**
 * Applies filterSpeechEvent and keeps what it holds. One per sttNode stream.
 * The caller reports speaking changes, so a release never lands while the
 * candidate is mid-sentence or the interviewer is talking.
 */
export class SpeechGate {
  private held: stt.SpeechEvent | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly opts: SpeechGateOptions) {}

  /** The held text, if any (for tests and logs). */
  get heldText(): string | null {
    return this.held?.alternatives?.[0]?.text ?? null;
  }

  /**
   * One STT event in. Returns the outcome; for 'pass' its event is the one to
   * forward (with any held text in front of it).
   */
  push(event: stt.SpeechEvent, agentSpeaking: boolean): FilterOutcome {
    const outcome = filterSpeechEvent(event, agentSpeaking);
    if (outcome.kind === 'hold') {
      if (outcome.final) {
        this.hold(outcome.event);
        this.schedule();
      }
      return outcome;
    }
    if (outcome.kind !== 'pass' || !this.held || !TEXT_EVENTS.has(outcome.event.type)) {
      return outcome;
    }
    const merged = withText(
      outcome.event,
      `${this.heldText} ${outcome.event.alternatives![0].text}`,
    );
    if (outcome.event.type === stt.SpeechEventType.FINAL_TRANSCRIPT) this.clear();
    return { kind: 'pass', event: merged };
  }

  /** The candidate started (true) or stopped (false) speaking. */
  userSpeaking(speaking: boolean): void {
    if (speaking) this.cancelTimer();
    else if (this.held) this.schedule();
  }

  /** The interviewer started talking: whatever was held answered nothing. */
  agentSpoke(): void {
    this.clear();
  }

  close(): void {
    this.clear();
  }

  private hold(event: stt.SpeechEvent): void {
    if (!this.held) {
      this.held = event;
      return;
    }
    this.held = withText(event, `${this.heldText} ${event.alternatives![0].text}`);
  }

  private schedule(): void {
    this.cancelTimer();
    this.timer = setTimeout(() => this.fire(), this.opts.releaseAfterMs);
  }

  private fire(): void {
    this.timer = null;
    const held = this.held;
    if (!held || this.opts.busy()) return;
    // A thinking filler alone ("umm", "ek second") never ends the turn.
    if (classifyUtterance(this.heldText ?? '') !== 'backchannel') return;
    this.held = null;
    this.opts.release({ ...held, type: stt.SpeechEventType.FINAL_TRANSCRIPT });
  }

  private cancelTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private clear(): void {
    this.cancelTimer();
    this.held = null;
  }
}
