import { describe, expect, it } from 'vitest';
import { classifyUtterance, hasForeignScript, normalizeTranscript, turnAction } from './fillers';

describe('normalizeTranscript', () => {
  it('writes common Hindi fillers in Latin script', () => {
    expect(normalizeTranscript('अच्छा, मतलब I used Redis')).toBe('acha, matlab I used Redis');
    expect(normalizeTranscript('हाँ')).toBe('haan');
    expect(normalizeTranscript('एक सेकंड, let me think')).toBe('ek second, let me think');
    expect(normalizeTranscript('ठीक है।')).toBe('theek hai.');
  });

  it('transliterates other Devanagari words instead of leaving them', () => {
    expect(normalizeTranscript('यह काम')).toMatch(/^[a-z ]+$/);
  });

  it('drops words in other scripts (Scribe guessing Arabic for a short sound or an echo)', () => {
    // Real STT output from interviews 045a1426 and 7d18f811 (19 Dec).
    expect(normalizeTranscript('طيب.')).toBe('');
    expect(normalizeTranscript('نعم.')).toBe('');
    expect(normalizeTranscript('بعد')).toBe('');
    expect(normalizeTranscript('So I used طيب Redis')).toBe('So I used Redis');
    expect(normalizeTranscript('Привет, okay')).toBe('okay');
    expect(normalizeTranscript('अच्छा, نعم I used Redis')).toBe('acha, I used Redis');
    expect(hasForeignScript('طيب.')).toBe(true);
    expect(hasForeignScript('café, naïve, O(1) → done')).toBe(false);
    expect(hasForeignScript('हाँ, I used Redis')).toBe(false);
  });

  it('leaves English untouched', () => {
    expect(normalizeTranscript('A HashMap gives O(1) lookups.')).toBe(
      'A HashMap gives O(1) lookups.',
    );
  });
});

describe('classifyUtterance', () => {
  it.each([
    ['', 'empty'],
    ['...', 'empty'],
    ['umm', 'thinking'],
    ['Hmmm...', 'thinking'],
    ['acha, ek second', 'thinking'],
    ['मतलब', 'thinking'],
    ['let me think', 'thinking'],
    ['haan', 'backchannel'],
    ['हाँ हाँ', 'backchannel'],
    ['Okay.', 'backchannel'],
    ['mm-hmm', 'backchannel'],
    ['uh-huh', 'backchannel'],
    ['Yeah, right.', 'backchannel'],
    ['theek hai', 'backchannel'],
    ['hmm okay got it', 'backchannel'],
    ['wait', 'speech'],
    ['No, that is not what I meant', 'speech'],
    ['haan, so I used a heap', 'speech'],
    ['acha matlab the index is on user_id', 'speech'],
    ['Okay so basically', 'speech'],
    // Real STT output (19 Dec): Arabic guesses for short sounds and "hmm" spellings.
    ['طيب.', 'empty'],
    ['نعم.', 'empty'],
    ['بعد', 'empty'],
    ['hamma.', 'thinking'],
    ['Hamm.', 'thinking'],
    ['hmmm', 'thinking'],
    ['Hmn.', 'thinking'],
    ['हम।', 'thinking'],
    ['हम्म, हम्म।', 'thinking'],
    ['Mm-hmm.', 'backchannel'],
    ['mhm', 'backchannel'],
    ['Mhmm.', 'backchannel'],
    ['mmhmm', 'backchannel'],
    ['Mm hmm.', 'backchannel'],
    ['mm-hm', 'backchannel'],
    ['Hmm-mm.', 'backchannel'],
    ['Uh-huh.', 'backchannel'],
    ['okay.', 'backchannel'],
    ['Aha.', 'backchannel'],
    ['And I am from JCRC University from Jaipur. hamma.', 'speech'],
    ['hum log ne Redis use kiya', 'speech'],
  ])('%j → %s', (text, kind) => {
    expect(classifyUtterance(text)).toBe(kind);
  });
});

describe('turnAction', () => {
  it('ignores backchannels and fillers while the interviewer speaks', () => {
    expect(turnAction('haan', true)).toBe('drop');
    expect(turnAction('okay okay', true)).toBe('drop');
    expect(turnAction('acha', true)).toBe('drop');
    expect(turnAction('matlab', true)).toBe('drop');
    expect(turnAction('Mm-hmm.', true)).toBe('drop');
  });

  it('lets a real interruption through while the interviewer speaks', () => {
    expect(turnAction('wait, can you repeat that', true)).toBe('pass');
    expect(turnAction('sorry', true)).toBe('pass');
  });

  it('never barges in or answers with another script', () => {
    for (const text of ['طيب.', 'نعم.', 'بعد']) {
      expect(turnAction(text, true)).toBe('drop');
      expect(turnAction(text, false)).toBe('drop');
    }
  });

  it('holds a backchannel or filler alone while the interviewer listens', () => {
    // 7d18f811 turn 10: "Mm-hmm." was saved as a full answer.
    expect(turnAction('Mm-hmm.', false)).toBe('hold');
    expect(turnAction('okay.', false)).toBe('hold');
    expect(turnAction('haan', false)).toBe('hold');
    expect(turnAction('hamma.', false)).toBe('hold');
    expect(turnAction('umm', false)).toBe('hold');
    expect(turnAction('ek second', false)).toBe('hold');
  });

  it('passes real answers while the interviewer listens', () => {
    expect(turnAction('So, my, my name is Ritik Modi.', false)).toBe('pass');
    expect(turnAction('haan, so I used a heap', false)).toBe('pass');
  });
});
