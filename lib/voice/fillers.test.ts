import { describe, expect, it } from 'vitest';
import { classifyUtterance, normalizeTranscript, shouldPassToTurnTaking } from './fillers';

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
  ])('%j → %s', (text, kind) => {
    expect(classifyUtterance(text)).toBe(kind);
  });
});

describe('shouldPassToTurnTaking', () => {
  it('ignores backchannels while the interviewer speaks', () => {
    expect(shouldPassToTurnTaking('haan', true)).toBe(false);
    expect(shouldPassToTurnTaking('okay okay', true)).toBe(false);
    expect(shouldPassToTurnTaking('acha', true)).toBe(false);
  });

  it('lets a real interruption through while the interviewer speaks', () => {
    expect(shouldPassToTurnTaking('wait, can you repeat that', true)).toBe(true);
    expect(shouldPassToTurnTaking('sorry', true)).toBe(true);
  });

  it('treats "haan" and "okay" as answers while the interviewer listens', () => {
    expect(shouldPassToTurnTaking('haan', false)).toBe(true);
    expect(shouldPassToTurnTaking('okay', false)).toBe(true);
  });

  it('never ends a turn on a thinking filler alone', () => {
    expect(shouldPassToTurnTaking('umm', false)).toBe(false);
    expect(shouldPassToTurnTaking('ek second', false)).toBe(false);
    expect(shouldPassToTurnTaking('matlab', true)).toBe(false);
  });
});
