import { randomUUID } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import { createAnswer } from './createAnswer';

describe('createAnswer', () => {
  const remote = {
    read: vi.fn(() => ({ on: false })),
    turn: vi.fn(async () => undefined),
    startPairing: vi.fn(() => {
      throw new Error('Turn this on first.');
    }),
  };
  const others = ['claude', 'history', 'projects', 'chats', 'boards', 'jobs'];
  const answer = createAnswer({
    ...Object.fromEntries(others.map((name) => [name, {}])),
    remote,
  } as never);

  it('gives the result', async () => {
    expect(await answer('remote', undefined)).toEqual({
      result: { on: false },
    });
    expect(await answer('turnRemote', { on: true })).toEqual({ result: null });
    expect(remote.turn).toHaveBeenCalledWith(true);
    const looking = await answer('phoneLooking', { looking: true });
    expect(looking).toEqual({ result: null });
  });

  it('says what went wrong', async () => {
    expect(await answer('startPairing', undefined)).toEqual({
      error: { message: 'Turn this on first.' },
    });
  });

  it.each([
    ...(['saveAgentFile', 'listAgentVersions'] as const),
    ...(['keepAgentVersion'] as const),
    ...(['listSkills', 'readSkill', 'createSkill'] as const),
    ...(['pickSkillFolder', 'addSkill', 'removeSkill'] as const),
    ...(['addOnline', 'checkUpdates', 'readUpdate', 'applyUpdate'] as const),
    ...(['keepMine', 'restoreOld', 'linkSource'] as const),
    ...(['listRules', 'readRule', 'createRule', 'saveRule'] as const),
    ...(['removeRule', 'listRuleVersions', 'keepRuleVersion'] as const),
    ...(['countRuleMatches', 'listMcpServers'] as const),
    ...(['archiveAgent', 'listArchivedAgents'] as const),
    ...(['restoreArchivedAgent', 'deleteArchivedAgent'] as const),
    ...(['startTrial'] as const),
  ])('refuses %s in a project you do not trust', async (name) => {
    const refuse = async () => {
      throw new Error('Say you trust it.');
    };
    // Without `skills` and the dialog, anything after the check fails.
    const strict = createAnswer({
      ...{ claude: {}, history: {}, chats: {}, boards: {}, jobs: {}, remote },
      projects: { check: refuse },
    } as never);
    const skill = { project: 'C:\\shop', scope: 'project', name: 'pixels' };
    const link = { url: 'https://github.com/a/b', commit: 'a'.repeat(40) };
    const rule = { path: 'AGENTS.md', patterns: ['src/**'] };
    const texts = { about: 'Hi', before: 'Hi', text: 'Hi' };
    const archived = { id: randomUUID(), mascot: 'builder' };
    const all = { ...skill, ...link, ...rule, ...texts, ...archived };
    const reply = await strict(name, all);
    expect(reply).toEqual({ error: { message: 'Say you trust it.' } });
  });

  it('starts a test chat with the saved agent and its skills', async () => {
    const agent = { name: 'tester', skills: ['pixels'] };
    const skills = { text: 'Skill', missed: [] };
    const startTrial = vi.fn(async () => ({ chatId: 'x' }));
    const write = vi.fn(async () => skills);
    const own = createAnswer({
      ...{ claude: {}, history: {}, boards: {}, jobs: {}, remote },
      projects: { check: async () => undefined },
      agents: { find: async () => agent },
      ...{ skills: { write }, chats: { startTrial } },
    } as never);
    const project = 'C:\\shop';
    const asked = { project, name: 'tester', text: ' Hi ' };
    expect(await own('startTrial', asked)).toEqual({ result: { chatId: 'x' } });
    expect(write).toHaveBeenCalledWith(project, project, ['pixels']);
    const given = { project, agent, skills, text: 'Hi' };
    expect(startTrial).toHaveBeenCalledWith(given);
    const empty = await own('startTrial', { ...asked, text: '  ' });
    expect(empty).toHaveProperty('error');
  });

  it('does nothing with a payload that does not fit', async () => {
    remote.turn.mockClear();
    const reply = await answer('turnRemote', { on: 'yes' });
    expect(reply).toHaveProperty('error');
    expect(remote.turn).not.toHaveBeenCalled();
  });
});
