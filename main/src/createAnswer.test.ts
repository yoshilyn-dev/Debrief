import { randomUUID } from 'node:crypto';

import { beforeEach, describe, expect, it, vi } from 'vitest';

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
    ...(['startTrial', 'listOldSetups', 'keepSetup'] as const),
    ...(['readOldSetup', 'restoreOldSetup', 'deleteOldSetup'] as const),
    ...(['linkSetupRepo', 'unlinkSetupRepo', 'readSetupRepo'] as const),
    ...(['checkSetupRepo', 'readSetupItem', 'sendSetup'] as const),
    ...(['takeSetup', 'startSetupBranch', 'readFromShared'] as const),
    'bringFromShared' as const,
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
    const branches = { branch: 'main', shared: null };
    const rule = { path: 'AGENTS.md', patterns: ['src/**'] };
    const texts = { about: 'Hi', before: 'Hi', text: 'Hi' };
    const parts = { ids: ['AGENTS.md'], alsoTake: [], mine: 'a' };
    const shared = { choices: {}, sharedCommit: 'a'.repeat(40) };
    const sending = { ...parts, message: 'Hi', from: 'main', ...shared };
    const archived = { id: randomUUID(), mascot: 'builder' };
    const all = {
      ...{ ...skill, ...link, ...branches, ...rule, ...texts, ...archived },
      ...sending,
    };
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

  it.each([
    ['antigravity/Fake', 'antigravity/Fake'],
    [null, 'inherit'],
  ])(
    'tries an agent without a model with the default %s',
    async (usual, model) => {
      const startTrial = vi.fn(async () => ({ chatId: 'x' }));
      const own = createAnswer({
        ...{ history: {}, boards: {}, jobs: {}, remote, chats: { startTrial } },
        claude: { findUsual: async () => usual },
        projects: { check: async () => undefined },
        agents: { find: async () => ({ name: 'tester', model: 'inherit' }) },
        skills: { write: async () => ({ text: '', missed: [] }) },
      } as never);
      await own('startTrial', {
        project: 'C:\\shop',
        name: 'tester',
        text: 'Hi',
      });
      expect(startTrial).toHaveBeenCalledWith(
        expect.objectContaining({ agent: { name: 'tester', model } })
      );
    }
  );

  describe('keeping the setup first', () => {
    const project = 'C:\\shop';
    const order: string[] = [];
    const step = (name: string) =>
      vi.fn(async (..._: unknown[]) => {
        order.push(name);
      });
    const act = step('act');
    const oldSetups = {
      keepBefore: vi.fn(async (_: string, why: string) => {
        order.push(why);
      }),
      ...{ keepDaily: step('daily'), restore: step('restore') },
    };
    const setupRepos = {
      ...{ take: step('take'), send: step('send'), bring: step('bring') },
    };
    const routes = [
      { id: 'feature', name: 'Feature' },
      { id: 'quick-fix', name: 'Quick fix' },
    ];
    const flow = {
      steps: [{ id: 'todo', name: 'To do', kind: 'split' }],
      ...{ mascots: {}, mostRuns: 2, mostTokens: 100_000, atOnce: 1 },
      ...{ pauseAt: 80, bring: [], routes: [] },
    };
    const own = createAnswer({
      ...{ claude: {}, history: {}, chats: {}, jobs: {}, remote, oldSetups },
      setupRepos,
      projects: { check: step('check') },
      archive: { add: act },
      rules: { remove: act },
      skills: { remove: act },
      setup: { readFlow: async () => ({ routes }), saveFlow: act },
      boards: {
        ...{ refresh: async () => undefined, read: act, list: act },
        ...{ create: act, startSwarm: act, message: act, pass: act },
        ...{ retry: act, merge: act, goPast: act, pause: act, stop: act },
        rest: async (_: string, work: () => Promise<unknown>) => {
          order.push('rest');
          return work();
        },
      },
    } as never);
    beforeEach(() => {
      order.length = 0;
    });

    it.each([
      [
        'archiveAgent',
        { name: 'backend', mascot: 'x' },
        'Before archiving Backend',
      ],
      [
        'removeRule',
        { path: '.claude/rules/server.md' },
        'Before removing the rules file server.md',
      ],
      [
        'removeSkill',
        { scope: 'user', name: 'price-list' },
        'Before removing the skill price-list',
      ],
      ['saveFlow', { flow }, 'Before removing the workflow Feature, Quick fix'],
    ] as const)('says why before %s', async (name, payload, why) => {
      expect(await own(name, { project, ...payload })).toEqual({
        result: null,
      });
      expect(order.slice(-2)).toEqual([why, 'act']);
      act.mockClear();
      oldSetups.keepBefore.mockRejectedValueOnce(new Error('Full.'));
      expect(await own(name, { project, ...payload })).toEqual({
        error: { message: 'Full.' },
      });
      expect(act).not.toHaveBeenCalled();
    });

    it.each([
      ['createTicket', { text: 'Hi' }],
      ['startSwarm', { text: 'Hi', agents: 2 }],
      ['messageTicket', { ticket: 1, text: 'Hi' }],
      ['passTicket', { ticket: 1 }],
      ['retryTicket', { ticket: 1 }],
      ['mergeTicket', { ticket: 1 }],
      ['continueBoard', {}],
      ['pauseBoard', { paused: false }],
    ] as const)('does the daily one before %s', async (name, payload) => {
      expect(await own(name, { project, ...payload })).toHaveProperty('result');
      expect(order).toEqual(['check', 'daily', 'act']);
    });

    it('does not keep one for reading or pausing', async () => {
      await own('readBoard', { project });
      await own('listBoards', undefined);
      await own('pauseBoard', { project, paused: true });
      await own('stopTicket', { project, ticket: 1 });
      expect(order).toEqual(['act', 'act', 'act', 'act']);
    });

    it('takes over while the board rests, and sends without that', async () => {
      const commit = 'a'.repeat(40);
      const wish = { ids: ['AGENTS.md'], commit, mine: 'b' };
      const asked = { project, ...wish };
      expect(await own('takeSetup', asked)).toEqual({ result: null });
      expect(order).toEqual(['check', 'rest', 'take']);
      expect(setupRepos.take).toHaveBeenCalledWith(project, wish);
      order.length = 0;
      await own('sendSetup', { ...asked, alsoTake: [], message: ' Hi ' });
      expect(order).toEqual(['check', 'send']);
      const sent = { ...wish, alsoTake: [], message: 'Hi' };
      expect(setupRepos.send).toHaveBeenCalledWith(project, sent);
    });

    it('brings in without resting the board, and only with real choices', async () => {
      const commit = 'a'.repeat(40);
      const choices = { 'AGENTS.md': 'bring' };
      const wish = { choices, message: 'Hi', commit, sharedCommit: commit };
      const wrong = { ...wish, choices: { 'AGENTS.md': 'maybe' } };
      expect(await own('bringFromShared', { project, ...wrong })).toEqual({
        error: expect.anything(),
      });
      expect(order).toEqual([]);
      await own('bringFromShared', { project, ...wish });
      expect(order).toEqual(['check', 'bring']);
      expect(setupRepos.bring).toHaveBeenCalledWith(project, wish);
    });

    it('goes back while the board rests', async () => {
      const id = randomUUID();
      expect(await own('restoreOldSetup', { project, id })).toEqual({
        result: null,
      });
      expect(order).toEqual(['check', 'rest', 'restore']);
    });
  });

  it('does nothing with a payload that does not fit', async () => {
    remote.turn.mockClear();
    const reply = await answer('turnRemote', { on: 'yes' });
    expect(reply).toHaveProperty('error');
    expect(remote.turn).not.toHaveBeenCalled();
  });
});
