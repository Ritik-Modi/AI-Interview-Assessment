import { describe, expect, it } from 'vitest';
import {
  buildRoundPlan,
  candidateSpoke,
  checkIdle,
  IDLE_RULES,
  interviewerTurnDone,
  nextIdleInSec,
  nextInterviewerTurn,
  pickFundamentals,
  questionGist,
  scoredFromTurn,
  startRound,
  type RoundPlan,
  type RoundState,
} from './round';

const T0 = 1_700_000_000_000;
const sec = (s: number) => T0 + s * 1000;

const plan = buildRoundPlan('technical_screen', {
  projectNames: ['Placement portal', 'Chat app', 'Third'],
});

/** One full exchange: interviewer turn at `at`, done, candidate answers. */
function exchange(p: RoundPlan, s: RoundState, at: number) {
  const r = nextInterviewerTurn(p, s, at);
  const done = interviewerTurnDone(
    r.state,
    { index: r.state.seq, text: 'What did you build?' },
    at,
  );
  return { ...r, state: candidateSpoke(done) };
}

describe('buildRoundPlan', () => {
  it('technical screen: intro → 2 projects → 2 fundamentals → wrap-up in 20 minutes', () => {
    expect(plan.phases.map((p) => p.kind)).toEqual([
      'intro',
      'project',
      'project',
      'fundamentals',
      'fundamentals',
      'wrap_up',
    ]);
    expect(plan.phases[1].topic).toBe('Placement portal');
    expect(plan.phases[2].topic).toBe('Chat app');
    expect(plan.totalBudgetSec).toBe(20 * 60);
    expect(plan.hardCapSec).toBe(25 * 60);
  });

  it('uses generic project topics when the resume has fewer than two projects', () => {
    const p = buildRoundPlan('technical_screen', { projectNames: ['Only one'] });
    expect(p.phases[1].topic).toBe('Only one');
    expect(p.phases[2].topic).toMatch(/another project/);
  });

  it('coding has intro, problem and wrap-up', () => {
    expect(buildRoundPlan('coding').phases.map((p) => p.kind)).toEqual([
      'intro',
      'problem',
      'wrap_up',
    ]);
  });

  it('picks fundamentals the user is weak at first', () => {
    expect(pickFundamentals(['computer-networks', 'tcp-handshake'])).toEqual([
      'Computer networks',
      'DBMS and SQL',
    ]);
    expect(pickFundamentals([])).toEqual(['DBMS and SQL', 'Operating systems']);
  });
});

describe('phase transitions', () => {
  it('opens the intro on the first turn', () => {
    const { state, directive } = nextInterviewerTurn(plan, startRound(T0), T0);
    expect(directive).toMatchObject({ kind: 'open_phase', phase: 0, questionsLeft: 1 });
    expect(state.questionsInPhase).toBe(1);
  });

  it('stays in a phase until its questions run out, then moves on', () => {
    let s = startRound(T0);
    const kinds: string[] = [];
    for (let i = 0; i < 7; i++) {
      const r = exchange(plan, s, sec(i * 10));
      kinds.push(`${r.directive.kind}:${'phase' in r.directive ? r.directive.phase : '-'}`);
      s = r.state;
    }
    // intro has 2 questions, the first project 4.
    expect(kinds).toEqual([
      'open_phase:0',
      'continue:0',
      'open_phase:1',
      'continue:1',
      'continue:1',
      'continue:1',
      'open_phase:2',
    ]);
  });

  it('closes the interview after wrap-up', () => {
    let s = startRound(T0);
    let last;
    for (let i = 0; i < 40; i++) {
      last = exchange(plan, s, sec(i * 20));
      s = last.state;
      if (last.directive.kind === 'close') break;
    }
    expect(last!.directive).toEqual({ kind: 'close', reason: 'completed' });
    expect(s.ended?.reason).toBe('completed');
    // Every phase was visited, in order.
    expect([...new Set(s.questions.map((q) => q.phase))]).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('keeps returning close once ended', () => {
    const ended = { ...startRound(T0), ended: { reason: 'idle' as const, at: T0 } };
    expect(nextInterviewerTurn(plan, ended, sec(5)).directive).toEqual({
      kind: 'close',
      reason: 'idle',
    });
  });
});

describe('time overrun', () => {
  it('moves on when the phase budget is spent, even with questions left', () => {
    let s = exchange(plan, startRound(T0), T0).state; // intro q1
    s = exchange(plan, s, sec(30)).state; // intro q2 → phase done by count
    s = exchange(plan, s, sec(60)).state; // project 1, q1 at 60 s
    const r = nextInterviewerTurn(plan, s, sec(60 + 5 * 60)); // project budget is 5 min
    expect(r.directive).toMatchObject({ kind: 'open_phase', phase: 2, overrun: false });
  });

  it('jumps to wrap-up when the round runs long, skipping topics left', () => {
    let s = exchange(plan, startRound(T0), T0).state;
    s = exchange(plan, s, sec(30)).state;
    s = exchange(plan, s, sec(60)).state; // in project 1
    const r = nextInterviewerTurn(plan, s, sec(18 * 60)); // 20 min − 2 min wrap-up
    expect(r.directive).toMatchObject({ kind: 'open_phase', phase: 5, overrun: true });
    expect(r.state.phase).toBe(5);
  });

  it('closes with time_cap past the hard cap', () => {
    const s = exchange(plan, startRound(T0), T0).state;
    const r = nextInterviewerTurn(plan, s, sec(25 * 60));
    expect(r.directive).toEqual({ kind: 'close', reason: 'time_cap' });
    expect(r.state.ended?.reason).toBe('time_cap');
  });

  it('reports the time left', () => {
    const s = exchange(plan, startRound(T0), T0).state;
    const r = nextInterviewerTurn(plan, s, sec(50));
    expect(r.directive).toMatchObject({ phaseSecondsLeft: 70, totalSecondsLeft: 20 * 60 - 50 });
  });
});

describe('idle handling', () => {
  const waiting = () => {
    const r = nextInterviewerTurn(plan, startRound(T0), T0);
    return interviewerTurnDone(r.state, { index: 1, text: 'Tell me about yourself?' }, T0);
  };

  it('does nothing while the candidate holds the floor', () => {
    const s = candidateSpoke(waiting());
    expect(checkIdle(plan, s, sec(500)).action).toBe('none');
  });

  it('nudges at 20 s, checks in at 60 s, ends at 3 min, each once', () => {
    let s = waiting();
    const at = (t: number) => {
      const r = checkIdle(plan, s, sec(t));
      s = r.state;
      return r.action;
    };
    expect(at(IDLE_RULES.nudgeSec - 1)).toBe('none');
    expect(at(20)).toBe('nudge');
    expect(at(25)).toBe('none');
    expect(at(60)).toBe('check_in');
    expect(at(120)).toBe('none');
    expect(at(180)).toBe('end');
    expect(s.ended?.reason).toBe('idle');
    expect(at(400)).toBe('none');
  });

  it('a late check skips straight to the right level', () => {
    const r = checkIdle(plan, waiting(), sec(75));
    expect(r.action).toBe('check_in');
    expect(r.state.idleLevel).toBe(2);
  });

  it('an answer resets the idle level', () => {
    const nudged = checkIdle(plan, waiting(), sec(25)).state;
    const r = nextInterviewerTurn(plan, candidateSpoke(nudged), sec(30));
    const again = interviewerTurnDone(r.state, { index: 3, text: 'Next?' }, sec(30));
    expect(again.idleLevel).toBe(0);
    expect(checkIdle(plan, again, sec(50)).action).toBe('nudge');
  });

  it('ends past the hard cap even without silence', () => {
    const s = candidateSpoke(waiting());
    const r = checkIdle(plan, s, sec(25 * 60));
    expect(r.action).toBe('end');
    expect(r.state.ended?.reason).toBe('time_cap');
  });

  it('tells the client when the next level is due', () => {
    let s = waiting();
    expect(nextIdleInSec(s, sec(5))).toBe(15);
    s = checkIdle(plan, s, sec(20)).state;
    expect(nextIdleInSec(s, sec(20))).toBe(40);
    expect(nextIdleInSec(candidateSpoke(s), sec(20))).toBeNull();
  });
});

describe('state bookkeeping', () => {
  it('bumps seq on every change', () => {
    const s0 = startRound(T0);
    const s1 = nextInterviewerTurn(plan, s0, T0).state;
    const s2 = interviewerTurnDone(s1, { index: 1, text: 'Hi?' }, T0);
    const s3 = candidateSpoke(s2);
    expect([s0.seq, s1.seq, s2.seq, s3.seq]).toEqual([0, 1, 2, 3]);
  });

  it('records the question part of each interviewer turn', () => {
    expect(questionGist('Nice work on that. How did you handle auth? And sessions?')).toBe(
      'How did you handle auth? And sessions?',
    );
    expect(questionGist('Thanks for your time.')).toBe('Thanks for your time.');
    expect(questionGist(`${'x'.repeat(300)}?`)).toHaveLength(200);
  });
});

describe('warm-up', () => {
  const warm = buildRoundPlan('technical_screen', { warmUp: true });

  it('puts a 3-minute warm-up first and adds it to the length and the hard cap', () => {
    expect(warm.phases[0]).toMatchObject({ kind: 'warm_up', budgetSec: 180 });
    expect(warm.phases[1].kind).toBe('intro');
    expect(warm.totalBudgetSec).toBe(23 * 60);
    expect(warm.hardCapSec).toBe(28 * 60);
    expect(buildRoundPlan('coding', { warmUp: true }).phases[0].kind).toBe('warm_up');
  });

  it('moves on to the intro after the warm-up questions', () => {
    let s = startRound(T0);
    for (let i = 0; i < 3; i++) s = exchange(warm, s, sec(i * 30)).state;
    const r = nextInterviewerTurn(warm, s, sec(100));
    expect(r.directive).toMatchObject({ kind: 'open_phase', phase: 1 });
  });

  it('grades from the interviewer turn that ended the warm-up', () => {
    let s = startRound(T0);
    expect(scoredFromTurn(warm, s)).toBeNull();
    s = interviewerTurnDone(nextInterviewerTurn(warm, s, T0).state, { index: 1, text: 'Hi?' }, T0);
    s = candidateSpoke(s);
    expect(scoredFromTurn(warm, s)).toBeNull();
    const intro = nextInterviewerTurn(warm, s, sec(200)).state; // warm-up time is up
    s = interviewerTurnDone(intro, { index: 3, text: 'Tell me about you?' }, sec(200));
    expect(scoredFromTurn(warm, s)).toBe(3);
    expect(scoredFromTurn(plan, null)).toBe(0);
  });
});
