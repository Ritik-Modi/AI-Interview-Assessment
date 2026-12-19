// Voice-to-voice latency as the candidate hears it (T12, the M1 exit check):
// the time from the end of their speech to the first interviewer audio,
// measured in the browser from two level meters (mic and interviewer
// track). The worker's voice_turn_metrics stop at the first TTS byte on the
// server; this adds both network legs and the playout buffer.
//
// Counted only when the interviewer starts after a quiet spell and the
// candidate really spoke in between (a cough or an echo tail is too short).
// Gaps over maxGapMs (idle nudges, a typed answer) are ignored. A cached
// filler ("Hmm.") counts as the first audio, because that is what is heard.

export type HeardGapOptions = {
  /** Mic RMS (0..1) that counts as speech. */
  micLevel: number;
  /** Interviewer track RMS that counts as audio. */
  agentLevel: number;
  /** The interviewer must have been quiet this long for its audio to count as a new reply. */
  minAgentQuietMs: number;
  /** The candidate must have spoken at least this long since the interviewer last spoke. */
  minSpeechMs: number;
  maxGapMs: number;
};

export const HEARD_GAP_DEFAULTS: HeardGapOptions = {
  micLevel: 0.02,
  agentLevel: 0.01,
  minAgentQuietMs: 700,
  minSpeechMs: 300,
  maxGapMs: 8000,
};

export class HeardGapMeter {
  private readonly opts: HeardGapOptions;
  private lastAgentAt = -Infinity;
  /** First and last loud mic sample since the interviewer last made a sound. */
  private speechStart: number | null = null;
  private speechEnd: number | null = null;

  constructor(opts: Partial<HeardGapOptions> = {}) {
    this.opts = { ...HEARD_GAP_DEFAULTS, ...opts };
  }

  /** Feed one pair of levels. Returns a gap in ms when the interviewer's reply just started. */
  sample(now: number, mic: number, agent: number): number | null {
    const o = this.opts;
    let gap: number | null = null;
    // While the interviewer is talking, mic sound is echo or a backchannel: not the answer.
    if (mic >= o.micLevel && now - this.lastAgentAt > 150) {
      this.speechStart ??= now;
      this.speechEnd = now;
    }
    if (agent >= o.agentLevel) {
      const fresh = now - this.lastAgentAt >= o.minAgentQuietMs;
      if (fresh && this.speechStart !== null && this.speechEnd !== null) {
        const spoke = this.speechEnd - this.speechStart >= o.minSpeechMs;
        const g = now - this.speechEnd;
        if (spoke && g > 0 && g <= o.maxGapMs) gap = g;
      }
      this.lastAgentAt = now;
      this.speechStart = null;
      this.speechEnd = null;
    }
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
