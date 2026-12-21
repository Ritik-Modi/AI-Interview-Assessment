import { describe, expect, it } from 'vitest';
import {
  assessReply,
  buildRoundPlan,
  candidateSpoke,
  checkIdle,
  IDLE_RULES,
  interviewerCut,
  interviewerTurnDone,
  MAX_HOLDS,
  nextIdleInSec,
  nextInterviewerTurn,
  pickFundamentals,
  questionGist,
  realWords,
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
    // "Node.js" is not a sentence end.
    expect(questionGist('Nice. Why Node.js and PostgreSQL for that SaaS?')).toBe(
      'Why Node.js and PostgreSQL for that SaaS?',
    );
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

// Replies from interviews 7d18f811 and 045a1426 (19 Dec).
const CUT =
  'Got it, thanks. How did you enforce tenant isolation at the database level--did you use …';
const ANSWER =
  'We keep each college in its own tenant, every table has a college_id column, and every query filters on it through one repository layer, so nothing can leak.';
const HALF =
  'So We embedded the student, uh, records into the college-specific, uh, college-specific jo-- so the user can only read data that is from that college or related to that college and have any foreign key.';

describe('reply rules', () => {
  const reply = (text: string, lastInterviewerText: string | null = 'What did you build?') => ({
    text,
    lastInterviewerText,
  });

  it('counts fillers, backchannels and single words as non-answers', () => {
    for (const t of ['Mm-hmm.', 'طيب.', 'بعد', 'Okay.', 'Haan haan.', 'Umm', '', 'No.']) {
      expect(assessReply(reply(t), 'project'), t).toEqual({
        kind: 'non_answer',
        hold: 'non_answer',
      });
    }
    expect(realWords('Mm-hmm, okay so the cache')).toEqual(['so', 'the', 'cache']);
  });

  it('in wrap-up a one-word reply is an answer to "any questions?"', () => {
    expect(assessReply(reply('No.'), 'wrap_up').hold).toBeNull();
    expect(assessReply(reply('Mm-hmm.'), 'wrap_up').hold).toBe('non_answer');
  });

  it('marks short or trailing-off answers shallow', () => {
    expect(assessReply(reply('I used Postgres.'), 'project').kind).toBe('shallow');
    expect(assessReply(reply(HALF), 'project').kind).toBe('shallow');
    expect(assessReply(reply(`${ANSWER} I am not sure about the rest`), 'project').kind).toBe(
      'shallow',
    );
    expect(assessReply(reply(ANSWER), 'project')).toEqual({ kind: 'answer', hold: null });
  });

  it('spots an interviewer turn cut off before its question finished', () => {
    expect(interviewerCut(CUT)).toBe('cut_off');
    expect(interviewerCut('Got it. In the Campus …')).toBe('cut_off');
    expect(interviewerCut('(interrupted before speaking)')).toBe('unheard');
    // Cut after the question mark: the question was heard.
    expect(interviewerCut('How did you scale it? Take your …')).toBe('cut_off');
    expect(interviewerCut('Nice. How did you scale it? …')).toBeNull();
    expect(interviewerCut('How did you scale it?')).toBeNull();
    expect(interviewerCut(null)).toBeNull();
    // A cut-off question holds even when the reply is a real answer.
    expect(assessReply(reply(ANSWER, CUT), 'project').hold).toBe('cut_off');
  });
});

describe('holds', () => {
  /** The round in project 1 after its first question. */
  function inProject() {
    let s = exchange(plan, startRound(T0), T0).state;
    s = exchange(plan, s, sec(20)).state;
    s = exchange(plan, s, sec(40)).state; // project 1, q1
    expect(s).toMatchObject({ phase: 1, questionsInPhase: 1 });
    return s;
  }

  it('a non-answer repeats the question and uses none of the budget', () => {
    const s = inProject();
    const r = nextInterviewerTurn(plan, s, sec(50), {
      text: 'Mm-hmm.',
      lastInterviewerText: 'What did you build?',
    });
    expect(r.directive).toMatchObject({
      kind: 'hold',
      reason: 'non_answer',
      phase: 1,
      question: 'What did you build?',
      questionsLeft: 3,
    });
    expect(r.state).toMatchObject({ phase: 1, questionsInPhase: 1, holds: 1 });
    // The repeat replaces the question in the list instead of adding one.
    const done = interviewerTurnDone(
      r.state,
      { index: 9, text: 'Take your time. What did you build first?' },
      sec(52),
    );
    expect(done.questions).toHaveLength(s.questions.length);
    expect(done.questions.at(-1)).toMatchObject({
      text: 'What did you build first?',
      turn: s.questions.at(-1)!.turn,
    });
    // A real answer afterwards continues as normal and clears the hold.
    const next = nextInterviewerTurn(plan, candidateSpoke(done), sec(80), {
      text: ANSWER,
      lastInterviewerText: 'Take your time. What did you build first?',
    });
    expect(next.directive).toMatchObject({
      kind: 'continue',
      phase: 1,
      questionsLeft: 2,
      probe: false,
    });
    expect(next.state.holds).toBe(0);
  });

  it('a cut-off question is asked again before moving on, even at the end of a phase', () => {
    let s = inProject();
    for (let i = 0; i < 3; i++) s = exchange(plan, s, sec(60 + i * 10)).state; // q2–q4
    expect(s.questionsInPhase).toBe(4);
    const r = nextInterviewerTurn(plan, s, sec(100), { text: ANSWER, lastInterviewerText: CUT });
    expect(r.directive).toMatchObject({ kind: 'hold', reason: 'cut_off', phase: 1 });
  });

  it(`stops holding after ${MAX_HOLDS} turns in a row`, () => {
    let s = inProject();
    for (let i = 0; i < MAX_HOLDS; i++) {
      const r = nextInterviewerTurn(plan, s, sec(50 + i * 5), {
        text: 'Okay.',
        lastInterviewerText: 'Q?',
      });
      expect(r.directive.kind).toBe('hold');
      s = candidateSpoke(
        interviewerTurnDone(r.state, { index: 10 + i, text: 'Q?' }, sec(51 + i * 5)),
      );
    }
    const r = nextInterviewerTurn(plan, s, sec(70), { text: 'Okay.', lastInterviewerText: 'Q?' });
    expect(r.directive.kind).toBe('continue');
  });

  it('does not hold when the round is over time', () => {
    const s = inProject();
    const r = nextInterviewerTurn(plan, s, sec(18 * 60), {
      text: 'Mm-hmm.',
      lastInterviewerText: CUT,
    });
    expect(r.directive).toMatchObject({ kind: 'open_phase', phase: 5 });
  });

  it('states saved before holds existed still work', () => {
    const old: RoundState = { ...inProject() };
    delete old.holds;
    delete old.probedPhase;
    const r = nextInterviewerTurn(plan, old, sec(50), {
      text: 'Hmm.',
      lastInterviewerText: 'Q?',
    });
    expect(r.state.holds).toBe(1);
  });
});

describe('follow-ups on shallow answers', () => {
  function atLastProjectQuestion() {
    let s = exchange(plan, startRound(T0), T0).state;
    s = exchange(plan, s, sec(20)).state;
    for (let i = 0; i < 4; i++) s = exchange(plan, s, sec(40 + i * 20)).state;
    expect(s).toMatchObject({ phase: 1, questionsInPhase: 4 });
    return s;
  }

  it('a half-finished answer to the last question gets one follow-up before the topic closes', () => {
    const s = atLastProjectQuestion();
    const r = nextInterviewerTurn(plan, s, sec(130), { text: HALF, lastInterviewerText: 'Q?' });
    expect(r.directive).toMatchObject({ kind: 'continue', phase: 1, probe: true });
    expect(r.state.probedPhase).toBe(1);
    // Only one extra per phase.
    const s2 = candidateSpoke(
      interviewerTurnDone(r.state, { index: 20, text: 'Can you finish that?' }, sec(132)),
    );
    const r2 = nextInterviewerTurn(plan, s2, sec(150), {
      text: 'So the user only reads it.',
      lastInterviewerText: 'Can you finish that?',
    });
    expect(r2.directive).toMatchObject({ kind: 'open_phase', phase: 2 });
  });

  it('a full answer closes the topic as before', () => {
    const r = nextInterviewerTurn(plan, atLastProjectQuestion(), sec(130), {
      text: ANSWER,
      lastInterviewerText: 'Q?',
    });
    expect(r.directive).toMatchObject({ kind: 'open_phase', phase: 2 });
  });

  it('asks for a follow-up mid-topic too', () => {
    let s = exchange(plan, startRound(T0), T0).state;
    s = exchange(plan, s, sec(20)).state;
    s = exchange(plan, s, sec(40)).state;
    const r = nextInterviewerTurn(plan, s, sec(60), {
      text: 'I used Postgres for it.',
      lastInterviewerText: 'Q?',
    });
    expect(r.directive).toMatchObject({ kind: 'continue', probe: true, questionsLeft: 2 });
  });

  it('no follow-up in wrap-up or when the round is over time', () => {
    const s = atLastProjectQuestion();
    const r = nextInterviewerTurn(plan, s, sec(18 * 60), { text: HALF, lastInterviewerText: 'Q?' });
    expect(r.directive).toMatchObject({ kind: 'open_phase', phase: 5 });
  });
});
