import { describe, expect, it } from 'vitest';

import {
  needsReading,
  nextWay,
  readWay,
  type SetupWay,
  splitByWay,
} from './setupWays';

import type { SetupPartSchema } from '~shared/contract';

const createPart = (
  changes: Partial<SetupPartSchema> = {}
): SetupPartSchema => ({
  id: '.claude/agents/reviewer.md',
  kind: 'agent',
  name: 'reviewer',
  state: 'mine',
  here: true,
  there: true,
  seen: 'one',
  risks: [],
  ...changes,
});
const mine = createPart();
const theirs = createPart({ state: 'theirs' });
const both = createPart({ state: 'both' });
const risky = createPart({ state: 'theirs', risks: ['It runs a command.'] });

/** Where a part is after each click, from the start. */
const click = (part: SetupPartSchema, times: number) => {
  const ways: SetupWay[] = [readWay(part, {})];
  for (let index = 0; index < times; index += 1) {
    ways.push(nextWay(part, ways[index] ?? 'skip'));
  }
  return ways;
};

describe('readWay', () => {
  it('starts with the side that changed', () => {
    expect(readWay(mine, {})).toBe('send');
    expect(readWay(theirs, {})).toBe('take');
    expect(readWay(both, {})).toBe('choose');
  });
  it('sends or takes over a new part', () => {
    expect(readWay(createPart({ there: false }), {})).toBe('send');
    expect(readWay(createPart({ state: 'theirs', here: false }), {})).toBe(
      'take'
    );
  });
  it('leaves a deleted part and one with risks alone', () => {
    expect(readWay(createPart({ here: false }), {})).toBe('skip');
    expect(readWay(createPart({ state: 'theirs', there: false }), {})).toBe(
      'skip'
    );
    expect(readWay(risky, {})).toBe('skip');
  });
  it('lets you choose when both sides changed, also when one is deleted', () => {
    expect(readWay({ ...both, here: false }, {})).toBe('choose');
    expect(readWay({ ...both, risks: risky.risks }, {})).toBe('choose');
  });
  it('forgets your choice once the part changed', () => {
    const ways = { [mine.id]: { seen: 'one', way: 'skip' as const } };
    expect(readWay(mine, ways)).toBe('skip');
    expect(readWay({ ...mine, seen: 'two' }, ways)).toBe('send');
  });
});

describe('nextWay', () => {
  it('goes back and forth when one side changed', () => {
    expect(click(mine, 2)).toEqual(['send', 'skip', 'send']);
    expect(click(theirs, 2)).toEqual(['take', 'skip', 'take']);
    expect(click(risky, 2)).toEqual(['skip', 'take', 'skip']);
    expect(click(createPart({ here: false }), 1)).toEqual(['skip', 'send']);
  });
  it('waits for the side panel when both sides changed', () => {
    expect(nextWay(both, 'choose')).toBe('choose');
    expect(nextWay(both, 'send')).toBe('take');
    expect(nextWay(both, 'take')).toBe('skip');
    expect(nextWay(both, 'skip')).toBe('send');
  });
});

it('asks you to read risks and what changed on both sides', () => {
  expect(needsReading(both, 'choose')).toBe(true);
  expect(needsReading(risky, 'take')).toBe(true);
  expect(needsReading(risky, 'skip')).toBe(false);
  expect(needsReading(theirs, 'take')).toBe(false);
});

it('splits the parts, without the ones that wait', () => {
  const parts = [mine, theirs, both, risky].map((part, index) => ({
    ...part,
    id: String(index),
  }));
  const { send, take } = splitByWay(parts, {
    2: { seen: 'one', way: 'take' },
  });
  expect(send.map(({ id }) => id)).toEqual(['0']);
  expect(take.map(({ id }) => id)).toEqual(['1', '2']);
});
