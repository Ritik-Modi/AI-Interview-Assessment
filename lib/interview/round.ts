// =====================================================================
// round.ts — the interview round as a deterministic state machine.
//
// Code decides where the interview is: which phase, how much time and how
// many questions are left, when to move on, and what to do about silence.
// The LLM only phrases the next turn inside the phase it is given
// (see prompt.ts). Pure: every function takes `now` (ms) and returns a new
// state, so the same inputs always give the same result.
//
// Technical screen (plan §5, M1): intro → project deep-dive ×2 →
// CS fundamentals ×2 → wrap-up, 20 minutes, hard cap 25. A candidate can
// ask for a 3-minute warm-up first (plan §15, T12): easy questions, not
// scored (see scoredFromTurn).
//
// Idle rules (plan §10.2), counted from the end of the interviewer's last
// turn while waiting for the candidate: 20 s → gentle nudge, 60 s →
// check-in, 3 min → end the session (saved).
// =====================================================================

import type { InterviewType } from '@/lib/db/schema';

export type PhaseKind = 'warm_up' | 'intro' | 'project' | 'fundamentals' | 'problem' | 'wrap_up';

export type PhasePlan = {
  kind: PhaseKind;
  /** Shown to the model and in logs, e.g. "Project deep-dive: Placement portal". */
  label: string;
  /** Project name or fundamentals area. null for intro and wrap-up. */
  topic: string | null;
  budgetSec: number;
  /** Interviewer turns allowed in the phase, follow-ups included. */
  maxQuestions: number;
};

export type RoundPlan = {
  type: InterviewType;
  phases: PhasePlan[];
  /** Sum of the phase budgets. Past (total − wrap-up budget) the round jumps to wrap-up. */
  totalBudgetSec: number;
  /** Past this the next interviewer turn closes the interview. */
  hardCapSec: number;
};

export const IDLE_RULES = { nudgeSec: 20, checkInSec: 60, endSec: 180 } as const;

/** How long after the planned length the round is force-closed. */
export const HARD_CAP_GRACE_SEC = 5 * 60;

export type EndReason = 'completed' | 'idle' | 'time_cap';

export type AskedQuestion = { phase: number; turn: number; text: string };

export type RoundState = {
  v: 1;
  /** Bumped on every change; saves are conditional on it (optimistic locking). */
  seq: number;
  startedAt: number;
  phase: number;
  phaseStartedAt: number;
  /** Interviewer turns produced in the current phase. */
  questionsInPhase: number;
  /** When the interviewer finished its last turn; null while the candidate holds the floor. */
  awaitingSince: number | null;
  /** 0 = no idle prompt yet, 1 = nudged, 2 = checked in. */
  idleLevel: 0 | 1 | 2;
  /** Questions asked so far, in code (part of the running interview state). */
  questions: AskedQuestion[];
  ended: { reason: EndReason; at: number } | null;
};

/** What the next interviewer turn must do. Rendered into words by prompt.ts. */
export type Directive =
  | {
      kind: 'open_phase' | 'continue';
      phase: number;
      phaseCount: number;
      plan: PhasePlan;
      /** Turns left in the phase after this one. */
      questionsLeft: number;
      phaseSecondsLeft: number;
      totalSecondsLeft: number;
      /** The phase was entered early because the round ran over time. */
      overrun: boolean;
    }
  | { kind: 'close'; reason: EndReason };

export type IdleAction = 'none' | 'nudge' | 'check_in' | 'end';

// ─── plans ──────────────────────────────────────────────────────────────

/** The optional warm-up: a couple of easy questions before the real round, not scored. */
export const WARM_UP_PHASE: PhasePlan = {
  kind: 'warm_up',
  label: 'Warm-up (not scored)',
  topic: null,
  budgetSec: 3 * 60,
  maxQuestions: 3,
};

const DEFAULT_PROJECTS = ['a project you are proud of', 'another project or internship'];

/** Fundamentals areas, in the order they are picked when no weak skill matches. */
export const FUNDAMENTALS_AREAS = [
  'DBMS and SQL',
  'Operating systems',
  'Computer networks',
  'Object-oriented programming',
  'Data structures and algorithms',
] as const;

const AREA_KEYWORDS: Record<(typeof FUNDAMENTALS_AREAS)[number], RegExp> = {
  'DBMS and SQL': /\b(db|dbms|sql|database|normali[sz]ation|index|transaction|acid)/i,
  'Operating systems': /\b(os|operating|process|thread|concurren|memory|deadlock|schedul)/i,
  'Computer networks': /\b(network|tcp|http|dns|socket|osi)/i,
  'Object-oriented programming': /\b(oop|object|solid|design-pattern|inheritance|polymorph)/i,
  'Data structures and algorithms': /\b(dsa|algorithm|data-structure|graph|tree|dp|dynamic|sort)/i,
};

/** Two fundamentals areas: ones the user is weak at first, then the default order. */
export function pickFundamentals(weakSkills: string[], count = 2): string[] {
  const weak = FUNDAMENTALS_AREAS.filter((area) =>
    weakSkills.some((s) => AREA_KEYWORDS[area].test(s)),
  );
  const rest = FUNDAMENTALS_AREAS.filter((a) => !weak.includes(a));
  return [...weak, ...rest].slice(0, count);
}

function withTotals(type: InterviewType, phases: PhasePlan[], warmUp = false): RoundPlan {
  if (warmUp) phases = [WARM_UP_PHASE, ...phases];
  const totalBudgetSec = phases.reduce((s, p) => s + p.budgetSec, 0);
  return { type, phases, totalBudgetSec, hardCapSec: totalBudgetSec + HARD_CAP_GRACE_SEC };
}

/**
 * The round plan for an interview. Technical screen: intro, two project
 * deep-dives (the first two project names, else generic), two fundamentals
 * areas, wrap-up. Coding (until T14 adds its phases): intro, problem, wrap-up.
 * `warmUp` puts the 3-minute warm-up phase first (its time counts toward the
 * planned length and the hard cap).
 */
export function buildRoundPlan(
  type: InterviewType,
  opts: { projectNames?: string[]; weakSkills?: string[]; warmUp?: boolean } = {},
): RoundPlan {
  const intro: PhasePlan = {
    kind: 'intro',
    label: 'Introduction',
    topic: null,
    budgetSec: 120,
    maxQuestions: 2,
  };
  const wrapUp = (budgetSec: number): PhasePlan => ({
    kind: 'wrap_up',
    label: 'Wrap-up',
    topic: null,
    budgetSec,
    maxQuestions: 2,
  });

  if (type === 'coding') {
    return withTotals(
      type,
      [
        { ...intro, maxQuestions: 1 },
        {
          kind: 'problem',
          label: 'Problem solving',
          topic: null,
          budgetSec: 38 * 60,
          maxQuestions: 12,
        },
        wrapUp(5 * 60),
      ],
      opts.warmUp,
    );
  }

  const names = (opts.projectNames ?? []).map((n) => n.trim()).filter(Boolean);
  const projects = [names[0] ?? DEFAULT_PROJECTS[0], names[1] ?? DEFAULT_PROJECTS[1]];
  return withTotals(
    type,
    [
      intro,
      ...projects.map(
        (topic): PhasePlan => ({
          kind: 'project',
          label: `Project deep-dive: ${topic}`,
          topic,
          budgetSec: 5 * 60,
          maxQuestions: 4,
        }),
      ),
      ...pickFundamentals(opts.weakSkills ?? []).map(
        (topic): PhasePlan => ({
          kind: 'fundamentals',
          label: `CS fundamentals: ${topic}`,
          topic,
          budgetSec: 3 * 60,
          maxQuestions: 3,
        }),
      ),
      wrapUp(120),
    ],
    opts.warmUp,
  );
}

/**
 * The first transcript turn index that counts for the report: the
 * interviewer turn that ended the warm-up. 0 when there was no warm-up;
 * null when the interview ended during the warm-up (nothing to grade).
 */
export function scoredFromTurn(plan: RoundPlan, state: RoundState | null): number | null {
  if (plan.phases[0]?.kind !== 'warm_up') return 0;
  const first = state?.questions.find((q) => plan.phases[q.phase]?.kind !== 'warm_up');
  return first ? first.turn : null;
}

// ─── transitions ────────────────────────────────────────────────────────

export function startRound(now: number): RoundState {
  return {
    v: 1,
    seq: 0,
    startedAt: now,
    phase: 0,
    phaseStartedAt: now,
    questionsInPhase: 0,
    awaitingSince: null,
    idleLevel: 0,
    questions: [],
    ended: null,
  };
}

const secs = (ms: number) => Math.floor(ms / 1000);

function end(state: RoundState, reason: EndReason, now: number): RoundState {
  return { ...state, seq: state.seq + 1, awaitingSince: null, ended: { reason, at: now } };
}

/** The candidate answered: the silence clock stops and idle prompts reset. */
export function candidateSpoke(state: RoundState): RoundState {
  if (state.ended) return state;
  return { ...state, seq: state.seq + 1, awaitingSince: null, idleLevel: 0 };
}

/**
 * Decide the next interviewer turn and count it. Moves to the next phase when
 * the current one is out of questions or time, jumps to wrap-up when the
 * round runs long, and closes the interview after wrap-up or past the hard cap.
 */
export function nextInterviewerTurn(
  plan: RoundPlan,
  state: RoundState,
  now: number,
): { state: RoundState; directive: Directive } {
  if (state.ended) return { state, directive: { kind: 'close', reason: state.ended.reason } };

  const elapsed = secs(now - state.startedAt);
  if (elapsed >= plan.hardCapSec) {
    return { state: end(state, 'time_cap', now), directive: { kind: 'close', reason: 'time_cap' } };
  }

  const last = plan.phases.length - 1;
  const wrapUpAt = plan.totalBudgetSec - plan.phases[last].budgetSec;
  let phase = state.phase;
  let phaseStartedAt = state.phaseStartedAt;
  let questionsInPhase = state.questionsInPhase;
  let opened = phase === 0 && questionsInPhase === 0;
  let overrun = false;

  const current = plan.phases[phase];
  const phaseDone =
    questionsInPhase >= current.maxQuestions || secs(now - phaseStartedAt) >= current.budgetSec;

  if (phase < last && elapsed >= wrapUpAt) {
    // Over time: skip whatever is left and wrap up.
    phase = last;
    overrun = state.phase + 1 < last || !phaseDone;
  } else if (phaseDone) {
    if (phase === last) {
      return {
        state: end(state, 'completed', now),
        directive: { kind: 'close', reason: 'completed' },
      };
    }
    phase += 1;
  }

  if (phase !== state.phase) {
    phaseStartedAt = now;
    questionsInPhase = 0;
    opened = true;
  }

  const p = plan.phases[phase];
  const next: RoundState = {
    ...state,
    seq: state.seq + 1,
    phase,
    phaseStartedAt,
    questionsInPhase: questionsInPhase + 1,
    awaitingSince: null,
    idleLevel: 0,
  };
  return {
    state: next,
    directive: {
      kind: opened ? 'open_phase' : 'continue',
      phase,
      phaseCount: plan.phases.length,
      plan: p,
      questionsLeft: Math.max(0, p.maxQuestions - next.questionsInPhase),
      phaseSecondsLeft: Math.max(0, p.budgetSec - secs(now - phaseStartedAt)),
      totalSecondsLeft: Math.max(0, plan.totalBudgetSec - elapsed),
      overrun,
    },
  };
}

/**
 * The interviewer finished speaking: start the silence clock and remember
 * the question. `turn` is the transcript turn index of the AI turn.
 */
export function interviewerTurnDone(
  state: RoundState,
  turn: { index: number; text: string },
  now: number,
): RoundState {
  if (state.ended) return state;
  return {
    ...state,
    seq: state.seq + 1,
    awaitingSince: now,
    questions: [
      ...state.questions,
      { phase: state.phase, turn: turn.index, text: questionGist(turn.text) },
    ],
  };
}

/** The question part of an interviewer turn, cut to 200 characters. */
export function questionGist(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  const sentences = clean.match(/[^.!?]+[.!?]*/g) ?? [clean];
  const asked = sentences.map((s) => s.trim()).filter((s) => s.includes('?'));
  const gist = (asked.length ? asked.join(' ') : (sentences.at(-1) ?? clean)).trim();
  return gist.length > 200 ? `${gist.slice(0, 199)}…` : gist;
}

/**
 * Silence handling while waiting for the candidate. Each level fires once;
 * a late check skips straight to the right level (no nudge at 70 s).
 * The silence clock keeps running through the nudge and the check-in.
 * Also ends the round past the hard cap, so an abandoned tab can't run on.
 */
export function checkIdle(
  plan: RoundPlan,
  state: RoundState,
  now: number,
): { state: RoundState; action: IdleAction } {
  if (state.ended) return { state, action: 'none' };
  if (secs(now - state.startedAt) >= plan.hardCapSec) {
    return { state: end(state, 'time_cap', now), action: 'end' };
  }
  if (state.awaitingSince === null) return { state, action: 'none' };
  const silent = secs(now - state.awaitingSince);
  if (silent >= IDLE_RULES.endSec) return { state: end(state, 'idle', now), action: 'end' };
  if (silent >= IDLE_RULES.checkInSec && state.idleLevel < 2) {
    return { state: { ...state, seq: state.seq + 1, idleLevel: 2 }, action: 'check_in' };
  }
  if (silent >= IDLE_RULES.nudgeSec && state.idleLevel < 1) {
    return { state: { ...state, seq: state.seq + 1, idleLevel: 1 }, action: 'nudge' };
  }
  return { state, action: 'none' };
}

/** Fixed lines for idle prompts: no LLM call, so no latency or cost (and cacheable as audio later). */
export const IDLE_LINES = {
  nudge: 'Take your time. Would you like me to repeat or rephrase the question?',
  check_in: "Are you still there? If you're stuck, just tell me what you're thinking so far.",
} as const;

/** Fixed closing lines when the app, not the conversation, ends the round. */
export const ENDING_LINES: Record<Exclude<EndReason, 'completed'>, string> = {
  idle: "It looks like you've stepped away, so I'll end the interview here. Everything so far is saved, and your feedback report will use it.",
  time_cap:
    "We're out of time, so I'll stop the interview here. Thanks for your answers. Your feedback report will use everything so far.",
};

/** Seconds until the next idle level fires, or null if nothing is pending. For client timers. */
export function nextIdleInSec(state: RoundState, now: number): number | null {
  if (state.ended || state.awaitingSince === null) return null;
  const silent = (now - state.awaitingSince) / 1000;
  const target =
    state.idleLevel === 0
      ? IDLE_RULES.nudgeSec
      : state.idleLevel === 1
        ? IDLE_RULES.checkInSec
        : IDLE_RULES.endSec;
  return Math.max(0, Math.ceil(target - silent));
}
