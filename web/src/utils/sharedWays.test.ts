import { describe, expect, it } from 'vitest';

import {
  collectShared,
  describeSharedPart,
  readSharedDraft,
  readSharedWay,
} from './sharedWays';

const part = {
  id: '.claude/agents/reviewer.md',
  here: true,
  there: true,
  risks: [] as string[],
  clashes: false,
};
const risky = { ...part, id: 'risky', risks: ['It runs a command.'] };
const gone = { ...part, id: 'gone', there: false };
const clash = { ...part, id: 'clash', clashes: true };

describe('readSharedWay', () => {
  it('brings in what only the shared branch changed', () => {
    expect(readSharedWay(part, true, {})).toBe('bring');
    expect(readSharedWay({ ...part, here: false }, true, {})).toBe('bring');
  });
  it('keeps yours with risks, or when it is removed there', () => {
    expect(readSharedWay(risky, true, {})).toBe('keep');
    expect(readSharedWay(gone, true, {})).toBe('keep');
    expect(readSharedWay({ ...gone, clashes: true }, true, {})).toBe('keep');
  });
  it('lets you choose with a clash, also with risks', () => {
    expect(readSharedWay(clash, true, {})).toBe('choose');
    expect(readSharedWay({ ...risky, clashes: true }, true, {})).toBe('choose');
  });
  it('lets you choose everything without a common history', () => {
    expect(readSharedWay(part, false, {})).toBe('choose');
    expect(readSharedWay(gone, false, {})).toBe('choose');
  });
  it('takes what you chose', () => {
    expect(readSharedWay(part, true, { [part.id]: 'keep' })).toBe('keep');
    expect(readSharedWay(clash, false, { clash: 'bring' })).toBe('bring');
  });
});

describe('collectShared', () => {
  it('has a choice for every part, and counts the open ones', () => {
    expect(collectShared([part, risky, clash], true, {})).toEqual({
      choices: { [part.id]: 'bring', risky: 'keep' },
      brought: [part],
      open: 1,
    });
    expect(collectShared([risky, clash], true, { clash: 'bring' })).toEqual({
      choices: { risky: 'keep', clash: 'bring' },
      brought: [clash],
      open: 0,
    });
  });
  it('leaves out a choice for a part that is gone', () => {
    expect(collectShared([part], true, { old: 'keep' }).choices).toEqual({
      [part.id]: 'bring',
    });
  });
});

describe('readSharedDraft', () => {
  const draft = {
    commit: 'a',
    sharedCommit: 'b',
    choices: { clash: 'bring' as const },
    message: 'chore: mine',
  };
  it('keeps what you chose for the same commits', () => {
    expect(readSharedDraft({ commit: 'a', sharedCommit: 'b' }, draft)).toBe(
      draft
    );
  });
  it('starts again when either branch has a new commit', () => {
    for (const pair of [
      { commit: 'c', sharedCommit: 'b' },
      { commit: 'a', sharedCommit: 'c' },
    ]) {
      expect(readSharedDraft(pair, draft)).toEqual({
        ...pair,
        choices: {},
        message: null,
      });
    }
  });
});

describe('describeSharedPart', () => {
  it('says that bringing in a removed part deletes it', () => {
    for (const isRelated of [true, false]) {
      expect(describeSharedPart(gone, isRelated)).toContain(
        'it is deleted in your branch too'
      );
    }
    expect(describeSharedPart({ ...gone, clashes: true }, true)).toContain(
      'you changed it'
    );
  });
  it('explains a clash', () => {
    expect(describeSharedPart(clash, true)).toContain('Both branches changed');
    expect(describeSharedPart({ ...clash, here: false }, true)).toContain(
      'puts it back'
    );
  });
  it('is silent when there is nothing to know', () => {
    expect(describeSharedPart(part, true)).toBe('');
    expect(describeSharedPart(clash, false)).toBe('');
  });
});
