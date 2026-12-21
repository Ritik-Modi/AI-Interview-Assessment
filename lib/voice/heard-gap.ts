// Voice-to-voice latency as the candidate hears it (T12, the M1 exit check):
// the time from the end of their speech to the first interviewer audio,
// measured in the browser from two level meters (mic and interviewer
// track). The worker's voice_turn_metrics stop at the first TTS byte on the
// server; this adds both network legs and the playout buffer.
//
// Counted once per reply, when the interviewer starts after a quiet spell
// and the candidate really spoke since the previous reply started. Gaps over
// maxGapMs (idle nudges, a typed answer) are ignored. A cached filler
// ("Hmm.") counts as the first audio, because that is what is heard.
//
// What a reply is: with the worker's agent state (lk.agent.state) known, a
// new reply needs the state to have left 'speaking' since the last one
// started, so a pause between two sentences of one reply never counts.
// Without it, any audio after unknownStateQuietMs of quiet counts.
//
// Speech said over the interviewer (a barge-in) counts when it is louder
// than overlapMicLevel, which echo-cancelled interviewer audio stays under;
// otherwise a reply after a barge-in had no candidate speech on record and
// was dropped. Mic sound in the same sample as the reply's first audio is
// left out, so a candidate still talking as the reply starts gives a short
// gap instead of 0 (which was dropped).

export type HeardGapOptions = {
  /** Mic RMS (0..1) that counts as speech. */
  micLevel: number;
  /** Mic RMS that counts as speech while the interviewer is audible (above echo). */
  overlapMicLevel: number;
  /** Interviewer track RMS that counts as audio. */
  agentLevel: number;
  /** The interviewer must have been quiet this long for its audio to count as a new reply. */
  minAgentQuietMs: number;
  /** The same, when the agent state is unknown and the quiet spell is the only reply boundary. */
  unknownStateQuietMs: number;
  /** The candidate must have spoken at least this long since the last reply started. */
  minSpeechMs: number;
  maxGapMs: number;
};

export const HEARD_GAP_DEFAULTS: HeardGapOptions = {
  micLevel: 0.02,
  overlapMicLevel: 0.08,
  agentLevel: 0.01,
  minAgentQuietMs: 400,
  unknownStateQuietMs: 700,
  minSpeechMs: 150,
  maxGapMs: 8000,
};

/** The worker's agent state; null when unknown (no attribute yet, or an older worker). */
export type AgentTurnState = 'initializing' | 'listening' | 'thinking' | 'speaking' | null;

/** Interviewer audio within this long counts as "audible" for the echo rule. */
const ECHO_TAIL_MS = 150;

export class HeardGapMeter {
  private readonly opts: HeardGapOptions;
  private lastAgentAt = -Infinity;
  /** The agent state left 'speaking' since the last reply started (or the state is unknown). */
  private turnOver = true;
  /** First and last loud mic sample since the last reply started. */
  private speechStart: number | null = null;
  private speechEnd: number | null = null;

  constructor(opts: Partial<HeardGapOptions> = {}) {
    this.opts = { ...HEARD_GAP_DEFAULTS, ...opts };
  }

  /**
   * Feed one pair of levels and the current agent state. Returns a gap in ms
   * when the interviewer's reply just started.
   */
  sample(now: number, mic: number, agent: number, state: AgentTurnState = null): number | null {
    const o = this.opts;
    let gap: number | null = null;
    if (state !== 'speaking') this.turnOver = true;

    const agentLoud = agent >= o.agentLevel;
    const quietMs = state === null ? o.unknownStateQuietMs : o.minAgentQuietMs;
    const fresh = agentLoud && this.turnOver && now - this.lastAgentAt >= quietMs;
    if (fresh) {
      if (this.speechStart !== null && this.speechEnd !== null) {
        const spoke = this.speechEnd - this.speechStart >= o.minSpeechMs;
        const g = now - this.speechEnd;
        if (spoke && g > 0 && g <= o.maxGapMs) gap = g;
      }
      this.speechStart = null;
      this.speechEnd = null;
      // With a known state, the next reply needs the state to leave 'speaking' first.
      this.turnOver = state === null;
    } else {
      const audible = agentLoud || now - this.lastAgentAt <= ECHO_TAIL_MS;
      if (mic >= (audible ? o.overlapMicLevel : o.micLevel)) {
        this.speechStart ??= now;
        this.speechEnd = now;
      }
    }
    if (agentLoud) this.lastAgentAt = now;
    return gap;
  }
}

/** Root mean square of time-domain samples (byte data centred on 128), 0..1. */
export function rmsOfBytes(buf: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = (buf[i] - 128) / 128;
    sum += x * x;
  }
  return buf.length ? Math.sqrt(sum / buf.length) : 0;
}
