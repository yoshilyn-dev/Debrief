import { describe, expect, it } from 'vitest';

import { describeRuleRemoval } from './describeRuleRemoval';

const path = '.claude/rules/a.md';
const bob = { name: 'bob', scope: 'project' } as const;
const list = (...agents: { name: string; scope: 'project' | 'user' }[]) =>
  agents.map((agent) => ({ ...agent, reads: [path] }));

describe('describeRuleRemoval', () => {
  it('names the agents that read it', () => {
    expect(describeRuleRemoval(list(bob), path)).toBe(
      'Bob reads it first, and will stop doing that. The file goes to the Recycle Bin.'
    );
    const two = list(bob, { name: 'code-checker', scope: 'project' });
    expect(describeRuleRemoval(two, path)).toContain(
      'Bob and Code checker read'
    );
  });
  it('says when nobody does', () => {
    expect(describeRuleRemoval(list(bob), 'AGENTS.md')).toBe(
      'No agent reads it first. The file goes to the Recycle Bin.'
    );
  });
  it('says which ones all projects share', () => {
    const two = list(bob, { name: 'ann', scope: 'user' });
    expect(describeRuleRemoval(two, path)).toContain('share Ann, so');
  });
});
