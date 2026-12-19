import { describe, expect, it } from 'vitest';
import { interviewIdFromRoom, parseDispatchMetadata, roomNameFor } from './room';
import { chooseVoice, DEFAULT_VOICE, isVoiceKey, voiceFor } from './voices';

describe('voices', () => {
  it('has the three D4 voices with Payal as the default', () => {
    expect(DEFAULT_VOICE).toBe('payal');
    expect(voiceFor(null).name).toBe('Payal');
    expect(voiceFor('lohi').elevenLabsId).toBe('gad8DmXGyu7hwftX9JqI');
    expect(voiceFor('someone-else').key).toBe('payal');
    expect(isVoiceKey('tripti')).toBe(true);
    expect(isVoiceKey('Tripti')).toBe(false);
  });

  it('lets the voice change until the interview starts, then keeps the saved one', () => {
    expect(chooseVoice({ saved: null, requested: undefined, started: false })).toBe('payal');
    expect(chooseVoice({ saved: 'payal', requested: 'lohi', started: false })).toBe('lohi');
    expect(chooseVoice({ saved: 'tripti', requested: undefined, started: false })).toBe('tripti');
    expect(chooseVoice({ saved: 'tripti', requested: 'lohi', started: true })).toBe('tripti');
    // Started before a voice was ever saved (text interview switching to voice): pick now.
    expect(chooseVoice({ saved: null, requested: 'lohi', started: true })).toBe('lohi');
  });
});

describe('room', () => {
  const id = '5b0c5f53-2a7e-4b8e-9f43-0d6f1c2a9b11';

  it('names a fresh room per join and reads the interview id back', () => {
    expect(roomNameFor(id, 'a1b2')).toBe(`interview-${id}.a1b2`);
    expect(interviewIdFromRoom(roomNameFor(id, 'a1b2'))).toBe(id);
    expect(interviewIdFromRoom(`interview-${id}`)).toBeNull();
    expect(interviewIdFromRoom(`other-${id}.a1b2`)).toBeNull();
  });

  it('reads the interview id from dispatch metadata and rejects anything else', () => {
    expect(parseDispatchMetadata(JSON.stringify({ interviewId: id }))).toEqual({ interviewId: id });
    expect(parseDispatchMetadata('')).toBeNull();
    expect(parseDispatchMetadata('not json')).toBeNull();
    expect(parseDispatchMetadata(JSON.stringify({ interviewId: 'abc' }))).toBeNull();
  });
});
