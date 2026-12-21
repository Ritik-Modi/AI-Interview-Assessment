// =====================================================================
// interviewer.ts — the LiveKit agent for one voice interview. Thin: the
// round engine (lib/interview, T7) decides every turn and writes the
// transcript; this class moves text and audio between it and LiveKit.
//
//   onEnter     greeting (or, on a reconnect, a replay of the last line)
//   sttNode     LiveKit's STT, with Hindi fillers and backchannels filtered
//               (speech-filter.ts) before turn-taking sees them; a lone
//               "Mm-hmm." is held and put in front of the next real words
//   llmNode     one runTurn('message') per committed candidate turn; the
//               reply streams to TTS, which splits it at sentence ends
//   ttsNode     LiveKit's TTS, plus a cached filler when the reply is slow
//               (captions wait for the reply's own voice), and the
//               first-audio timestamp for voice_turn_metrics
//   idle        VAD silence decides when to ask the engine; the engine's
//               own clock decides nudge, check-in or end
//   repeatLast  "Repeat the question" (RPC from the session page): says
//               the last interviewer line again, not saved
//
// After every reply: if the candidate barged in, the saved interviewer turn
// is cut to what was heard; the turn's timings are written. If they barged
// in before any of it played (they had only paused), their next turn is
// merged with the one before it and the unheard reply is taken back
// (retractUnheardReply), so one answer is not saved as two.
// =====================================================================

import { llm, stt, voice } from '@livekit/agents';
import type { AudioFrame } from '@livekit/rtc-node';
import { ReadableStream, TransformStream } from 'node:stream/web';
import { getInterview } from '@/lib/db/repo/interviews';
import { upsertVoiceTurnMetric } from '@/lib/db/repo/voice';
import { IDLE_RULES, type EndReason } from '@/lib/interview/round';
import {
  recordHeardReply,
  refreshSummary,
  retractUnheardReply,
  runTurn,
  type TurnResult,
} from '@/lib/interview/session';
import type { RepeatResult } from '@/lib/voice/room';
import { EMPTY_MARKS, idleCheckDelayMs, turnTimings, type TurnMarks } from '@/lib/voice/timing';
import {
  clipFrames,
  clipSeconds,
  shiftTimedTranscripts,
  type FillerRotation,
} from './filler-audio';
import { SpeechGate } from './speech-filter';

/** Spoken when the model fails before saying anything. Not saved to the transcript. */
const MODEL_ERROR_LINE = 'Sorry, I lost my train of thought there. Could you say that again?';

/** The longest candidate turn sent to the engine (the HTTP route's limit). */
const MAX_TURN_CHARS = 4000;

/**
 * After a filler, the reply's first frame is sent this long before the clip
 * ends: the audio output keeps a short buffer, so there is no gap.
 */
const FILLER_HANDOVER_MS = 80;

export type InterviewerDeps = {
  userId: string;
  interviewId: string;
  fillers: FillerRotation;
  fillerAfterMs: number;
  /** See SpeechGate: when a held "okay" goes through on its own. */
  backchannelReleaseMs: number;
  /** The candidate is in this worker's room. */
  candidatePresent(): boolean;
  /** The interview ended: say goodbye (already queued as `handle`), then leave. */
  onEnded(reason: EndReason, handle: voice.SpeechHandle | null): void;
  /** The round moved to a phase (sent to the client as a participant attribute). */
  onPhase(kind: string): void;
  log(msg: string, extra?: Record<string, unknown>): void;
};

type Reply = {
  /** null for the greeting, which answers no candidate turn. */
  userTurnIndex: number | null;
  aiTurnIndex: number | null;
  marks: TurnMarks;
  fillerPlayed: boolean;
  /** Claimed by the reply's ttsNode, so say() calls never take its filler. */
  ttsClaimed: boolean;
  /** Resolves once the model stream has finished and the turn is saved. */
  saved: Promise<void>;
};

/**
 * Stand-in for the session's LLM. LiveKit only runs the reply pipeline when
 * a model is set; InterviewerAgent.llmNode replaces the call with the round
 * engine, so this is never asked for a completion.
 */
export class RoundEngineLLM extends llm.LLM {
  label(): string {
    return 'round-engine';
  }
  get model(): string {
    return 'lib/interview';
  }
  chat(): llm.LLMStream {
    throw new Error('InterviewerAgent.llmNode answers turns; the round engine has no chat()');
  }
}

export class InterviewerAgent extends voice.Agent {
  private ended = false;
  /** The newest reply's save; the next engine call waits for it. */
  private lastReplySaved: Promise<void> = Promise.resolve();
  /** Created when a candidate turn is committed, consumed by llmNode and ttsNode. */
  private turnReply: Reply | null = null;
  /** The newest reply speech created by the session (SpeechCreated, generate_reply). */
  private replyHandle: voice.SpeechHandle | null = null;
  /** The last full interviewer line (reply, replay or idle prompt), for repeatLast. */
  private lastLine: string | null = null;
  /** The STT gate of the open sttNode stream (held fillers and backchannels). */
  private gate: SpeechGate | null = null;
  /**
   * AI turn index of the newest reply if the candidate cut it off before any
   * of it played. Their next turn takes it back and merges with the one before.
   */
  private unheardAiTurn: number | null = null;

  // Timing marks collected from session events between turns.
  private lastVadEndAt: number | null = null;
  private lastSttFinalAt: number | null = null;

  // Idle checks.
  private idleTimer: NodeJS.Timeout | null = null;
  private serverIdleDueAt: number | null = null;
  private quietSince = Date.now();

  readonly counters = {
    backchannels: 0,
    thinkingFillers: 0,
    /** Held fillers or backchannels put in front of the next words. */
    heldMerged: 0,
    /** Held acknowledgements that went through on their own as a short answer. */
    heldReleased: 0,
    fillersPlayed: 0,
    bargeIns: 0,
    /** Candidate turns merged with the one before because its reply went unheard. */
    turnsMerged: 0,
  };

  constructor(private readonly deps: InterviewerDeps) {
    // The engine builds the real prompt every turn; this is never sent to a model.
    super({ instructions: 'Interview turns come from the round engine (lib/interview).' });
  }

  // ─── session events (wired in main.ts) ────────────────────────────────

  /** `speechAt`: when the speech actually ended (VAD backdates it by its silence window). */
  noteUserState(oldState: voice.UserState, newState: voice.UserState, speechAt: number): void {
    if (newState === 'speaking') this.clearIdle();
    if (newState === 'speaking' || oldState === 'speaking') {
      this.gate?.userSpeaking(newState === 'speaking');
    }
    if (oldState === 'speaking' && newState !== 'speaking') {
      this.lastVadEndAt = speechAt;
      this.quietSince = speechAt;
      this.scheduleIdle();
    }
  }

  noteAgentState(oldState: voice.AgentState, newState: voice.AgentState): void {
    if (newState === 'speaking' || newState === 'thinking') this.clearIdle();
    if (newState === 'speaking') this.gate?.agentSpoke();
    if (oldState === 'speaking' && newState !== 'speaking') {
      this.quietSince = Date.now();
      this.scheduleIdle();
    }
  }

  noteFinalTranscript(): void {
    this.lastSttFinalAt = Date.now();
  }

  noteSpeechCreated(handle: voice.SpeechHandle, source: voice.SpeechSource): void {
    if (source === 'generate_reply') this.replyHandle = handle;
  }

  close(): void {
    this.ended = true;
    this.clearIdle();
    this.gate?.close();
  }

  /**
   * Says the last interviewer line again, in full even if it was cut off.
   * Busy while a reply is being made or spoken, so it never talks over one.
   */
  repeatLast(): RepeatResult {
    if (this.ended) return 'ended';
    if (this.session.agentState === 'thinking' || this.session.agentState === 'speaking') {
      return 'busy';
    }
    if (!this.lastLine) return 'nothing';
    this.session.say(this.lastLine, { addToChatCtx: false });
    return 'ok';
  }

  // ─── greeting ─────────────────────────────────────────────────────────

  async onEnter(): Promise<void> {
    const result = await this.engine({ action: 'start' });
    if (!result || result.kind === 'conflict') return;
    if (result.kind === 'fixed') {
      // Reconnect: repeat the last interviewer line so the candidate can carry on.
      this.serverIdleDueAt =
        result.nextIdleInSec === null ? null : Date.now() + result.nextIdleInSec * 1000;
      if (result.text) this.say(result.text);
      else this.scheduleIdle();
      return;
    }
    this.deps.onPhase(result.phase.kind);
    // ttsClaimed: the greeting never gets a filler.
    const reply = {
      ...newReply({ ...EMPTY_MARKS }),
      aiTurnIndex: result.aiTurnIndex,
      ttsClaimed: true,
    };
    const handle = this.session.say(this.pump(result.chunks, reply));
    this.track(handle, reply);
    if (result.ended) this.end(result.ended, handle);
  }

  // ─── candidate turns ──────────────────────────────────────────────────

  async onUserTurnCompleted(): Promise<void> {
    this.turnReply = newReply({
      ...EMPTY_MARKS,
      vadEndAt: this.lastVadEndAt,
      sttFinalAt: this.lastSttFinalAt,
      endOfTurnAt: Date.now(),
    });
    this.lastSttFinalAt = null;
  }

  async sttNode(
    audio: ReadableStream<AudioFrame>,
    modelSettings: voice.ModelSettings,
  ): Promise<ReadableStream<stt.SpeechEvent | string> | null> {
    const events = await voice.Agent.default.sttNode(this, audio, modelSettings);
    if (!events) return null;
    let output: TransformStreamDefaultController<stt.SpeechEvent | string> | null = null;
    this.gate?.close();
    const gate = new SpeechGate({
      releaseAfterMs: this.deps.backchannelReleaseMs,
      busy: () =>
        this.session.userState === 'speaking' ||
        this.session.agentState === 'speaking' ||
        this.session.agentState === 'thinking',
      release: (event) => {
        this.counters.heldReleased++;
        try {
          output?.enqueue(event);
        } catch {
          // The STT stream closed meanwhile (session ending).
        }
      },
    });
    this.gate = gate;
    return events.pipeThrough(
      new TransformStream<stt.SpeechEvent | string, stt.SpeechEvent | string>({
        start: (controller) => {
          output = controller;
        },
        transform: (event, controller) => {
          if (typeof event === 'string') return controller.enqueue(event);
          const hadHeld = gate.heldText !== null;
          const outcome = gate.push(event, this.session.agentState === 'speaking');
          if (outcome.kind === 'pass') {
            if (hadHeld && gate.heldText === null) this.counters.heldMerged++;
            return controller.enqueue(outcome.event);
          }
          if (outcome.final && outcome.reason === 'backchannel') this.counters.backchannels++;
          if (outcome.final && outcome.reason === 'thinking') this.counters.thinkingFillers++;
        },
        flush: () => {
          output = null;
          gate.close();
        },
      }),
    );
  }

  async llmNode(chatCtx: llm.ChatContext): Promise<ReadableStream<string> | null> {
    const text = lastUserText(chatCtx)?.trim();
    if (!text || this.ended) return null;
    // A typed answer (LiveKit's chat input, T12's "type instead") skips
    // onUserTurnCompleted: it gets a reply with no speech timings.
    this.turnReply ??= newReply({ ...EMPTY_MARKS, endOfTurnAt: Date.now() });
    const reply = this.turnReply;

    const message = await this.withUnheardTurn(text);
    const result = await this.engine({ action: 'message', text: message.slice(0, MAX_TURN_CHARS) });
    if (!result || result.kind === 'conflict') {
      this.turnReply = null;
      return null;
    }
    if (result.kind === 'fixed') {
      this.turnReply = null;
      if (result.text) this.lastLine = result.text;
      return result.text ? textStream([result.text]) : null;
    }

    reply.userTurnIndex = result.userTurnIndex;
    reply.aiTurnIndex = result.aiTurnIndex;
    this.deps.onPhase(result.phase.kind);
    // The session creates the reply's speech handle before it calls llmNode.
    const handle = this.replyHandle && !this.replyHandle.done() ? this.replyHandle : null;
    this.replyHandle = null;
    const stream = this.pump(result.chunks, reply, () => this.afterMessageTurn());
    if (handle) this.track(handle, reply);
    else void reply.saved.then(() => this.writeMetrics(reply, false));
    if (result.ended) this.end(result.ended, handle);
    return stream;
  }

  async ttsNode(
    text: ReadableStream<string>,
    modelSettings: voice.ModelSettings,
  ): Promise<ReadableStream<AudioFrame> | null> {
    const audio = await voice.Agent.default.ttsNode(this, text, modelSettings);
    if (!audio) return null;
    const reply = this.turnReply && !this.turnReply.ttsClaimed ? this.turnReply : null;
    if (reply) {
      reply.ttsClaimed = true;
      this.turnReply = null;
    }
    const clip = reply && this.deps.fillerAfterMs > 0 ? this.deps.fillers.next() : null;

    const reader = audio.getReader();
    const first = reader.read().then((r) => {
      if (reply && !r.done) reply.marks.ttsFirstByteAt ??= Date.now();
      return r;
    });
    let firstTaken = false;
    let pending: AudioFrame[] = [];
    let started = false;
    let cancelled = false;
    // Set when a filler plays: the reply's word timings move back by its
    // length, and its first frame waits until the filler has nearly played.
    let fillerSec = 0;
    let fillerEndsAt = 0;

    return new ReadableStream<AudioFrame>({
      pull: async (controller) => {
        if (!started) {
          started = true;
          if (clip) {
            const waitMs = Math.max(
              0,
              (reply!.marks.endOfTurnAt ?? Date.now()) + this.deps.fillerAfterMs - Date.now(),
            );
            const timer = new Promise<'filler'>((r) => setTimeout(() => r('filler'), waitMs));
            if ((await Promise.race([first.then(() => 'audio' as const), timer])) === 'filler') {
              pending = clipFrames(clip);
              fillerSec = clipSeconds(clip);
              fillerEndsAt = Date.now() + fillerSec * 1000;
              reply!.fillerPlayed = true;
              this.counters.fillersPlayed++;
            }
          }
        }
        if (pending.length) return controller.enqueue(pending.shift()!);
        const isFirst = !firstTaken;
        const r = firstTaken ? await reader.read() : await first;
        firstTaken = true;
        if (r.done) return controller.close();
        if (fillerSec > 0) {
          shiftTimedTranscripts(r.value, fillerSec);
          const holdMs = fillerEndsAt - FILLER_HANDOVER_MS - Date.now();
          if (isFirst && holdMs > 0) await new Promise((res) => setTimeout(res, holdMs));
          if (cancelled) return;
        }
        controller.enqueue(r.value);
      },
      cancel: (reason) => {
        cancelled = true;
        return reader.cancel(reason);
      },
    });
  }

  // ─── internals ────────────────────────────────────────────────────────

  /**
   * One engine call on a fresh copy of the interview, or null if it is gone
   * or over. Waits for the previous reply to be saved first: a candidate can
   * start the next turn while the last reply is still streaming in, and the
   * engine numbers turns from what is already saved.
   */
  private async engine(event: Parameters<typeof runTurn>[2]): Promise<TurnResult | null> {
    await this.lastReplySaved;
    const interview = await getInterview(this.deps.userId, this.deps.interviewId);
    if (!interview || interview.status !== 'in_progress') {
      this.deps.log('interview is not in progress', { action: event.action });
      return null;
    }
    const result = await runTurn(this.deps.userId, interview, event, Date.now());
    if (result.kind === 'conflict') this.deps.log('round state conflict', { action: event.action });
    return result;
  }

  /**
   * Streams the reply to TTS while draining the engine's generator to the
   * end, even if the candidate barges in, so the turn is always saved.
   */
  private pump(
    chunks: AsyncGenerator<string>,
    reply: Reply,
    onSaved?: () => void,
  ): ReadableStream<string> {
    const queue: string[] = [];
    let done = false;
    let failed = false;
    let wake: (() => void) | null = null;
    const notify = () => {
      wake?.();
      wake = null;
    };

    const saved = (async () => {
      let full = '';
      try {
        for await (const chunk of chunks) {
          reply.marks.llmFirstTokenAt ??= Date.now();
          full += chunk;
          queue.push(chunk);
          notify();
        }
        if (full.trim()) this.lastLine = full.trim();
        this.serverIdleDueAt = Date.now() + IDLE_RULES.nudgeSec * 1000;
        onSaved?.();
      } catch (err) {
        failed = true;
        this.deps.log('interviewer model failed', { error: (err as Error).message });
      } finally {
        done = true;
        notify();
      }
    })();
    reply.saved = saved;
    this.lastReplySaved = saved;

    let saidAnything = false;
    return new ReadableStream<string>({
      async pull(controller) {
        while (!queue.length && !done) await new Promise<void>((r) => (wake = r));
        if (queue.length) {
          saidAnything = true;
          controller.enqueue(queue.shift()!);
        } else {
          if (failed && !saidAnything) controller.enqueue(MODEL_ERROR_LINE);
          controller.close();
        }
      },
      // A barge-in stops reading; the drain above keeps going and saves the turn.
      cancel() {},
    });
  }

  /** When the reply speech is done: keep what was heard, write the timings. */
  private track(handle: voice.SpeechHandle, reply: Reply): void {
    handle.addDoneCallback((sh) => {
      // 'programmatic' is our own teardown (the call ended), not a barge-in:
      // the candidate heard the reply until then, so keep it whole.
      const bargeIn = sh.interrupted && sh._interruptSource !== 'programmatic';
      // Nothing of it played (LiveKit adds no assistant item then): the
      // candidate had only paused. The greeting answers no candidate turn.
      if (bargeIn && reply.userTurnIndex !== null && !assistantText(sh.chatItems)) {
        this.unheardAiTurn = reply.aiTurnIndex;
      }
      void (async () => {
        await reply.saved;
        if (bargeIn) {
          this.counters.bargeIns++;
          if (reply.aiTurnIndex !== null) {
            await recordHeardReply(
              this.deps.userId,
              this.deps.interviewId,
              reply.aiTurnIndex,
              assistantText(sh.chatItems),
            );
          }
        }
        await this.writeMetrics(reply, bargeIn);
      })().catch((err) =>
        this.deps.log('saving reply results failed', { error: (err as Error).message }),
      );
    });
  }

  private async writeMetrics(reply: Reply, interrupted: boolean): Promise<void> {
    if (reply.userTurnIndex === null) return;
    await upsertVoiceTurnMetric(this.deps.userId, {
      interview_id: this.deps.interviewId,
      user_turn_index: reply.userTurnIndex,
      ai_turn_index: reply.aiTurnIndex,
      ...turnTimings(reply.marks),
      filler_played: reply.fillerPlayed,
      interrupted,
    });
  }

  private afterMessageTurn(): void {
    // Fold older turns into the running summary, off the hot path (the route does this in after()).
    void getInterview(this.deps.userId, this.deps.interviewId).then((fresh) =>
      fresh ? refreshSummary(this.deps.userId, fresh) : undefined,
    );
  }

  /**
   * The candidate's text for the engine. If the reply to their previous turn
   * went unheard, that pair is taken back and the earlier words go in front.
   */
  private async withUnheardTurn(text: string): Promise<string> {
    const aiTurnIndex = this.unheardAiTurn;
    this.unheardAiTurn = null;
    if (aiTurnIndex === null) return text;
    // The unheard reply's stream must have finished and been saved first.
    await this.lastReplySaved;
    try {
      const earlier = await retractUnheardReply(
        this.deps.userId,
        this.deps.interviewId,
        aiTurnIndex,
      );
      if (!earlier) return text;
      this.counters.turnsMerged++;
      return `${earlier.trim()} ${text}`;
    } catch (err) {
      this.deps.log('taking back an unheard reply failed', { error: (err as Error).message });
      return text;
    }
  }

  /** A fixed line (replay or idle prompt), remembered for repeatLast. */
  private say(text: string): voice.SpeechHandle {
    this.lastLine = text;
    this.unheardAiTurn = null;
    return this.session.say(text);
  }

  private end(reason: EndReason, handle: voice.SpeechHandle | null): void {
    this.ended = true;
    this.clearIdle();
    this.deps.onEnded(reason, handle);
  }

  private clearIdle(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  private scheduleIdle(): void {
    this.clearIdle();
    if (this.ended) return;
    const delay = idleCheckDelayMs({
      now: Date.now(),
      serverDueAt: this.serverIdleDueAt,
      quietSince: this.quietSince,
    });
    if (delay === null) return;
    this.idleTimer = setTimeout(() => void this.checkIdle(), delay);
  }

  private async checkIdle(): Promise<void> {
    this.idleTimer = null;
    const busy =
      this.session.userState === 'speaking' ||
      this.session.agentState === 'speaking' ||
      this.session.agentState === 'thinking';
    if (this.ended || busy) return;
    if (!this.deps.candidatePresent()) {
      this.idleTimer = setTimeout(() => void this.checkIdle(), 5000);
      return;
    }
    try {
      const result = await this.engine({ action: 'idle' });
      if (!result || result.kind !== 'fixed') return;
      this.serverIdleDueAt =
        result.nextIdleInSec === null ? null : Date.now() + result.nextIdleInSec * 1000;
      if (!result.text) return this.scheduleIdle();
      const handle = this.say(result.text);
      if (result.ended) this.end(result.ended, handle);
    } catch (err) {
      this.deps.log('idle check failed', { error: (err as Error).message });
    }
  }
}

function newReply(marks: TurnMarks): Reply {
  return {
    userTurnIndex: null,
    aiTurnIndex: null,
    marks,
    fillerPlayed: false,
    ttsClaimed: false,
    saved: Promise.resolve(),
  };
}

function lastUserText(chatCtx: llm.ChatContext): string | undefined {
  for (let i = chatCtx.items.length - 1; i >= 0; i--) {
    const item = chatCtx.items[i];
    if (item.type === 'message' && item.role === 'user') return item.textContent;
  }
  return undefined;
}

function assistantText(items: llm.ChatItem[]): string {
  return items
    .filter((i): i is llm.ChatMessage => i.type === 'message' && i.role === 'assistant')
    .map((m) => m.textContent ?? '')
    .join(' ')
    .trim();
}

function textStream(parts: string[]): ReadableStream<string> {
  return new ReadableStream<string>({
    start(controller) {
      for (const p of parts) controller.enqueue(p);
      controller.close();
    },
  });
}
