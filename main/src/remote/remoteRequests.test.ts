import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createRemoteAnswer } from './remoteRequests';

import { type RequestName, requestSchemas } from '~shared/contract';

const SHOP = 'C:\\work\\shop';
const BLOG = 'C:\\work\\blog';
const ALLOWED: RequestName[] = [
  ...(['listProjects', 'listBoards', 'readBoard', 'listTickets'] as const),
  ...(['readTicket', 'ticketChanges', 'usage', 'models'] as const),
  ...(['answerAsk', 'createTicket', 'messageTicket', 'passTicket'] as const),
  ...(['retryTicket', 'stopTicket', 'pauseBoard'] as const),
  ...(['continueBoard', 'mergeTicket', 'phoneLooking'] as const),
  ...(['listChats', 'openChats', 'readChat', 'startChat'] as const),
  ...(['sendMessage', 'stopChat'] as const),
];
const MINE = { id: 'mine', project: 'c:/WORK/shop/' };
const OTHER = { id: 'other', project: BLOG };
const ASKS: Record<string, string> = { shop: SHOP, blog: BLOG };

describe('createRemoteAnswer', () => {
  const answer = vi.fn();
  const ask = createRemoteAnswer({
    answer,
    listTrusted: async () => [SHOP],
    findAsking: (askId) => ASKS[askId],
  });

  beforeEach(() => {
    answer.mockReset().mockImplementation(async (name: RequestName) => ({
      result:
        name === 'listBoards' || name === 'listChats' || name === 'openChats'
          ? [OTHER, MINE]
          : null,
    }));
  });

  it('passes on exactly the requests on the list', async () => {
    const payload = {
      ...{ project: SHOP, chatId: 'mine', askId: 'shop', choice: 'once' },
    };
    for (const name of [...Object.keys(requestSchemas), 'toString', '']) {
      await ask(name, payload);
    }
    const passed = new Set(answer.mock.calls.map(([name]) => name));
    expect([...passed].toSorted()).toEqual(ALLOWED.toSorted());
  });

  it.each(['remote', 'turnRemote', 'startPairing', 'removeDevice'])(
    'never lets a phone use %s',
    async (name) => {
      expect(await ask(name, undefined)).toHaveProperty('error');
      expect(answer).not.toHaveBeenCalled();
    }
  );

  it.each([
    ...['saveAgentFile', 'listAgentVersions', 'keepAgentVersion'],
    ...['listSkills', 'readSkill', 'createSkill', 'saveSkill'],
    ...['pickSkillFolder', 'addSkill', 'removeSkill'],
    ...['listOnline', 'searchOnline', 'readOnline', 'addOnline'],
    ...['checkUpdates', 'readUpdate', 'applyUpdate', 'keepMine'],
    ...['restoreOld', 'linkSource'],
    ...['listRules', 'readRule', 'createRule', 'saveRule', 'removeRule'],
    ...['listRuleVersions', 'keepRuleVersion', 'countRuleMatches'],
    ...['listMcpServers'],
    ...['antigravity', 'turnAntigravity', 'setUsualModel'],
    ...['geminiAccount', 'connect', 'cancelConnect', 'usageLimits'],
    ...['archiveAgent', 'listArchivedAgents', 'restoreArchivedAgent'],
    ...['deleteArchivedAgent', 'startTrial', 'sendTrial', 'closeTrial'],
    ...['listOldSetups', 'keepSetup', 'readOldSetup', 'restoreOldSetup'],
    ...['deleteOldSetup', 'lookAtRepo', 'linkSetupRepo', 'unlinkSetupRepo'],
    ...['readSetupRepo', 'checkSetupRepo', 'readSetupItem', 'sendSetup'],
    ...['takeSetup', 'startSetupBranch', 'readFromShared', 'bringFromShared'],
    ...['setChatModel', 'setChatPlan', 'listCommands', 'readReplay'],
  ])('never lets a phone use %s, also in a project you trust', async (name) => {
    expect(requestSchemas).toHaveProperty(name);
    const skill = { project: SHOP, scope: 'project', name: 'pixels' };
    const rule = { path: 'AGENTS.md', patterns: ['src/**'] };
    const maker = 'antigravity';
    const texts = { maker, about: 'Hi', before: 'Hi', text: 'Hi' };
    const link = { url: 'https://github.com/a/b', branch: 'main' };
    const setup = { ...link, shared: null, id: 'AGENTS.md' };
    const payload = {
      ...{ ...skill, ...rule, ...texts, ...setup, chatId: 'mine' },
    };
    expect(await ask(name, payload)).toHaveProperty('error');
    expect(answer).not.toHaveBeenCalled();
  });

  it('refuses projects you did not add or trust', async () => {
    const refused = [BLOG, `${SHOP}\\src`, 'C:\\work', '\\\\evil\\share', ''];
    for (const project of refused) {
      const reply = await ask('createTicket', { project, text: 'Hi' });
      expect(reply).toHaveProperty('error');
    }
    expect(await ask('readBoard', undefined)).toHaveProperty('error');
    expect(answer).not.toHaveBeenCalled();
  });

  it('uses your spelling of the folder, and keeps the rest', async () => {
    const payload = { project: 'c:/WORK/shop/', ticket: 3, text: 'Hi' };
    await ask('messageTicket', payload);
    expect(answer).toHaveBeenCalledWith('messageTicket', {
      ...payload,
      project: SHOP,
    });
  });

  it('only gives the boards of projects you trust', async () => {
    const boards = [
      { project: SHOP, working: 1, yours: 0 },
      { project: BLOG, working: 0, yours: 1 },
    ];
    answer.mockResolvedValue({ result: boards });
    expect(await ask('listBoards', undefined)).toEqual({ result: [boards[0]] });
  });

  it('takes "once" and "no", but not "always"', async () => {
    const say = (askId: string, choice: string) =>
      ask('answerAsk', { askId, choice });
    expect(await say('shop', 'always')).toHaveProperty('error');
    expect(answer).not.toHaveBeenCalled();
    await say('shop', 'once');
    await say('shop', 'no');
    expect(answer).toHaveBeenCalledTimes(2);
  });

  it('refuses answers nobody waits for, or for a project you do not trust', async () => {
    const say = (askId: string) => ask('answerAsk', { askId, choice: 'once' });
    expect(await say('unknown')).toEqual({
      error: { message: 'Nobody is waiting for this answer.' },
    });
    expect(await say('blog')).toEqual({
      error: { message: 'Add this project on the computer and trust it.' },
    });
    expect(answer).not.toHaveBeenCalled();
  });

  it.each(['listChats', 'openChats'])(
    'only gives %s of projects you trust, in your spelling',
    async (name) => {
      const result = [{ ...MINE, project: SHOP }];
      expect(await ask(name, undefined)).toEqual({ result });
    }
  );

  it.each(['readChat', 'sendMessage', 'stopChat'])(
    'refuses %s for a chat that is not in the list',
    async (name) => {
      for (const chatId of ['other', 'unknown']) {
        expect(await ask(name, { chatId, text: 'Hi', images: [] })).toEqual({
          error: { message: 'This chat is not available on your phone.' },
        });
      }
      expect(await ask(name, undefined)).toHaveProperty('error');
      expect(answer.mock.calls.every(([each]) => each === 'listChats')).toBe(
        true
      );
    }
  );

  it('never lets a phone choose the model, plan or agent of a chat', async () => {
    const words = { text: 'Hi', images: [] };
    const how = { model: 'opus', effort: 'max', plan: false, agent: 'tester' };
    await ask('sendMessage', { chatId: 'mine', ...words, ...how });
    expect(answer).toHaveBeenLastCalledWith('sendMessage', {
      ...{ chatId: 'mine', ...words },
    });
    await ask('startChat', { project: MINE.project, ...words, ...how });
    expect(answer).toHaveBeenLastCalledWith('startChat', {
      ...{ project: SHOP, ...words },
    });
    expect(await ask('startChat', { project: BLOG, ...words })).toEqual({
      error: { message: 'Add this project on the computer and trust it.' },
    });
  });
});
