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
  it('keeps the text of a file apart, and only while it is changed', () => {
    const draft = { before: 'old', text: 'new' };
    agentDrafts.write('p', agent, { ...agent, job: 'Test.' });
    agentDrafts.writeFile('p', 'bob', draft);
    expect(agentDrafts.readFile('p', 'bob')).toEqual(draft);
    expect(agentDrafts.readFile('other', 'bob')).toBeNull();
    agentDrafts.writeFile('p', 'bob', { before: 'old', text: 'old' });
    expect(agentDrafts.readFile('p', 'bob')).toBeNull();
    expect(read()).toEqual({ job: 'Test.' });
  });
  it('gives both drafts to the new name', () => {
    const draft = { before: 'old', text: 'new' };
    agentDrafts.write('p', agent, { ...agent, job: 'Test.' });
    agentDrafts.writeFile('p', 'bob', draft);
    agentDrafts.rename('p', 'bob', 'ann');
    expect(read()).toBeNull();
    expect(agentDrafts.readFile('p', 'bob')).toBeNull();
    expect(read({ ...agent, name: 'ann' })).toEqual({ job: 'Test.' });
    expect(agentDrafts.readFile('p', 'ann')).toEqual(draft);
  });
  it('takes a change of "Read first" along, so a draft can still be saved', () => {
    const path = '.claude/rules/a.md';
    const old = { name: 'bob', source: '---\nname: bob\n---\n\nBuild.\n' };
    const now = {
      name: 'bob',
      source: `${old.source}\nRead first:\n- ${path}\n`,
    };
    agentDrafts.write('p', agent, { ...agent, reads: ['b.md'] });
    const text = old.source.replace('Build', 'Test');
    agentDrafts.writeFile('p', 'bob', { before: old.source, text });

    agentDrafts.followReads('p', old, now, { path, isOff: false });
    expect(read()).toEqual({ reads: ['b.md', path] });
    expect(agentDrafts.readFile('p', 'bob')).toEqual({
      before: now.source,
      text: now.source.replace('Build', 'Test'),
    });

    agentDrafts.followReads('p', now, old, { path, isOff: true });
    expect(read()).toEqual({ reads: ['b.md'] });
    expect(agentDrafts.readFile('p', 'bob')).toEqual({
      before: old.source,
      text,
    });
  });
  it('still asks when the file changed before that', () => {
    const was = { name: 'bob', source: 'disk' };
    const now = { name: 'bob', source: 'disk 2' };
    agentDrafts.writeFile('p', 'bob', { before: 'older', text: 'mine' });
    agentDrafts.followReads('p', was, now, { path: 'a.md', isOff: true });
    expect(agentDrafts.readFile('p', 'bob')?.before).toBe('older');
  });
});
