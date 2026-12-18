import { describe, expect, it } from 'vitest';
import { pickProblems } from './pick-problems';

const p = (id: string) => ({ id });
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe('pickProblems', () => {
  it('prefers unseen problems from the first pool', () => {
    const out = pickProblems({ pools: [[p('a'), p('b')], [p('c')]], seenOldestFirst: [], count: 2 });
    expect(ids(out).sort()).toEqual(['a', 'b']);
  });

  it('falls through to later pools for unseen problems', () => {
    const out = pickProblems({ pools: [[p('a')], [p('a'), p('c')]], seenOldestFirst: ['a'], count: 1 });
    expect(ids(out)).toEqual(['c']);
  });

  it('reuses seen problems, oldest first, when nothing unseen is left', () => {
    const out = pickProblems({
      pools: [[p('a'), p('b'), p('c')]],
      seenOldestFirst: ['b', 'c', 'a'],
      count: 2,
    });
    expect(ids(out)).toEqual(['b', 'c']);
  });

  it('mixes unseen first, then the oldest seen', () => {
    const out = pickProblems({ pools: [[p('a'), p('b')]], seenOldestFirst: ['a'], count: 2 });
    expect(ids(out)).toEqual(['b', 'a']);
  });

  it('never returns excluded or duplicate ids', () => {
    const out = pickProblems({
      pools: [[p('a'), p('b')], [p('a'), p('b')]],
      seenOldestFirst: ['a'],
      exclude: ['b'],
      count: 3,
    });
    expect(ids(out)).toEqual(['a']);
  });

  it('returns nothing for an empty bank', () => {
    expect(pickProblems({ pools: [[]], seenOldestFirst: ['x'], count: 2 })).toEqual([]);
  });
});
