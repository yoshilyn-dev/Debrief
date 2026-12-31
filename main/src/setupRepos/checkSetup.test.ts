import { describe, expect, it } from 'vitest';

import { checkSetup } from './checkSetup';
import { listPartRisks } from './listPartRisks';

const files = (all: Record<string, string>) =>
  new Map(Object.entries(all).map(([path, text]) => [path, Buffer.from(text)]));
const agent = (name: string, more = '') => `---\nname: ${name}\n${more}---\nHi`;
const A = '.claude/agents/a.md';
const B = '.claude/agents/b.md';
const check = (before: object, after: object, yours: string[] = []) =>
  checkSetup(files({ ...before }), files({ ...after }), yours);

describe('checkSetup', () => {
  it('finds a new problem with an agent', () => {
    expect(check({}, { [A]: agent('a') })).toBeNull();
    expect(check({}, { [A]: 'Hi' })).toMatch(/^\.claude\/agents\/a\.md: The /);
    const twice = { [A]: agent('a'), [B]: agent('a') };
    expect(check({ [A]: agent('a') }, twice)).toBe(
      `${B}: There is already an agent called a.`
    );
    expect(check({ [A]: agent('a') }, { [B]: agent('a') })).toBeNull();
  });

  it('does not blame what was wrong before', () => {
    expect(check({ [A]: 'Hi' }, { [A]: 'Hi', [B]: agent('b') })).toBeNull();
    expect(check({ [A]: 'Hi' }, { [A]: 'Other' })).toBeNull();
    const flow = { '.claude/office.json': '{' };
    expect(check(flow, { ...flow, [A]: agent('a') })).toBeNull();
    expect(check({}, flow)).toContain("can't be read");
  });

  it('refuses two names that Windows sees as one', () => {
    const both = { [A]: agent('a'), '.claude/agents/A.md': agent('b') };
    expect(check({ [A]: agent('a') }, both)).toContain('cannot keep both');
  });
});

describe('listPartRisks', () => {
  const list = (
    id: string,
    kind: 'agent' | 'skill' | 'rule',
    [path = '', mine = '', theirs = '']: string[]
  ) =>
    listPartRisks(
      { id, kind },
      files(mine ? { [path]: mine } : {}),
      files({ [path]: theirs })
    );

  it('warns about hooks and servers of an agent, only when they differ', () => {
    const risky = agent('a', 'hooks:\n  Stop: x\nmcpServers:\n  - y\n');
    expect(list(A, 'agent', [A, agent('a'), risky])).toHaveLength(2);
    expect(list(A, 'agent', [A, '', risky])).toHaveLength(2);
    expect(list(A, 'agent', [A, risky, `${risky} more`])).toEqual([]);
    expect(list(A, 'agent', [A, agent('a'), agent('b')])).toEqual([]);
  });

  it('warns about new and changed scripts of a skill', () => {
    const id = '.claude/skills/x';
    const script = `${id}/run.sh`;
    expect(list(id, 'skill', [script, '', 'a'])).toEqual([
      'It has new scripts that an agent can run: run.sh.',
    ]);
    expect(list(id, 'skill', [script, 'a', 'a\0'])).toEqual([
      'It has changed scripts that an agent can run: run.sh.',
    ]);
    expect(list(id, 'skill', [`${id}/a.md`, 'a', 'b'])).toEqual([]);
    expect(list('r.md', 'rule', ['r.md', 'a', '!`x`'])).toEqual([]);
  });
});
