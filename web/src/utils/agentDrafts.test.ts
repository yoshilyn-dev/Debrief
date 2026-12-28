import { beforeEach, describe, expect, it, vi } from 'vitest';

import { agentDrafts } from './agentDrafts';

import type { AgentSchema } from '~shared/board';

const agent: AgentSchema = {
  ...{ name: 'bob', model: 'inherit', effort: null, may: ['read'] },
  ...{ skills: ['a'], reads: [], job: 'Build.', description: '' },
  ...{ scope: 'project', source: '', path: '' },
};
const read = (of = agent) => agentDrafts.read('p', of);

beforeEach(() => {
  const saved = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
    removeItem: (key: string) => saved.delete(key),
  });
});

describe('agentDrafts', () => {
  it('keeps only what you changed, for that project', () => {
    agentDrafts.write('p', agent, { ...agent, job: 'Test.' });
    expect(read()).toEqual({ job: 'Test.' });
    expect(agentDrafts.read('other', agent)).toBeNull();
    agentDrafts.write('p', agent, null);
    expect(read()).toBeNull();
  });
  it('does not undo a skill that was put on meanwhile', () => {
    agentDrafts.write('p', agent, { ...agent, skills: ['a', 'b'] });
    expect(agentDrafts.addSkill('p', 'bob', 'new')).toBe(true);
    expect(agentDrafts.addSkill('p', 'bob', 'new')).toBe(false);
    const saved = { ...agent, skills: ['a', 'new'] };
    expect(read(saved)).toEqual({ skills: ['a', 'b', 'new'] });
    agentDrafts.removeSkill('p', 'bob', 'new');
    expect(read()).toEqual({ skills: ['a', 'b'] });
  });
  it('makes no draft of a skill when you typed something else', () => {
    agentDrafts.write('p', agent, { ...agent, job: 'Test.' });
    agentDrafts.addSkill('p', 'bob', 'new');
    expect(read()).toEqual({ job: 'Test.' });
  });
  it('tells everybody who shows them', () => {
    const listener = vi.fn();
    const stop = agentDrafts.subscribe(listener);
    agentDrafts.write('p', agent, { ...agent, job: 'Test.' });
    stop();
    agentDrafts.write('p', agent, null);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
