import { describe, expect, it } from 'vitest';

import { describeCheck } from './describeCheck';

import type { SkillSourceSchema } from '~shared/contract';

const source = (state: SkillSourceSchema['state']): SkillSourceSchema => ({
  name: 'pdf',
  owner: 'anthropics',
  repo: 'skills',
  path: 'skills/pdf',
  state,
  changedByYou: false,
  hasOld: false,
});

describe('describeCheck', () => {
  it('says when there is nothing new', () => {
    const sources = [source('current'), source('kept')];
    expect(describeCheck({ sources, problem: '' })).toBe('No new updates.');
  });

  it('says when there was nothing to check', () => {
    expect(describeCheck({ sources: [], problem: '' })).toBe(
      'No skill here is linked to a source yet.'
    );
  });

  it('stays quiet about an update or a problem', () => {
    const sources = [source('current'), source('update')];
    expect(describeCheck({ sources, problem: '' })).toBe('');
    expect(describeCheck({ sources: [], problem: 'GitHub is down.' })).toBe('');
  });
});
