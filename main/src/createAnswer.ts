import { join } from 'node:path';

import { z } from 'zod';

import type { createAgents } from './agents/createAgents';
import type { createArchive } from './agents/createArchive';
import { GEMINI_FOLDER } from './antigravity/geminiFolder';
import type { createBoards } from './board/createBoards';
import type { createSetup } from './board/createSetup';
import type { createAsks } from './chats/createAsks';
import type { createChats } from './chats/createChats';
import type { createHistory } from './chats/createHistory';
import { CLAUDE_FOLDER } from './claude/claudeFolder';
import type { createMakers } from './createMakers';
import type { createNotices } from './createNotices';
import type { createJobs } from './jobs/createJobs';
import type { createTerminals } from './jobs/createTerminals';
import type { createOldSetups } from './oldSetups/createOldSetups';
import type { createChanges } from './projects/createChanges';
import type { createProjects } from './projects/createProjects';
import { findRepos } from './projects/findRepos';
import type { createRemote } from './remote/createRemote';
import { countMatches } from './rules/countMatches';
import type { createRules } from './rules/createRules';
import { listFiles } from './rules/listFiles';
import { RULES } from './rules/listRuleFiles';
import type { createSetupRepos } from './setupRepos/createSetupRepos';
import type { createOnline } from './skills/createOnline';
import type { createSkills } from './skills/createSkills';
import type { createSources } from './skills/createSources';
import { createUsage } from './usage/createUsage';
import type { createTranscriber } from './voice/createTranscriber';

import {
  type Reply,
  type RequestName,
  type RequestPayload,
  type RequestResult,
  requestSchemas,
  type VersionSchema,
} from '~shared/contract';
import { nameAgent } from '~shared/nameAgent';

type Handlers = {
  [N in RequestName]: (
    payload: RequestPayload<N>
  ) => RequestResult[N] | Promise<RequestResult[N]>;
};

type Props = {
  claude: Awaited<ReturnType<typeof createMakers>>;
  history: ReturnType<typeof createHistory>;
  projects: ReturnType<typeof createProjects>;
  changes: ReturnType<typeof createChanges>;
  chats: ReturnType<typeof createChats>;
  asks: ReturnType<typeof createAsks>;
  agents: ReturnType<typeof createAgents>;
  archive: ReturnType<typeof createArchive>;
  setup: ReturnType<typeof createSetup>;
  oldSetups: ReturnType<typeof createOldSetups>;
  setupRepos: ReturnType<typeof createSetupRepos>;
  skills: ReturnType<typeof createSkills>;
  rules: ReturnType<typeof createRules>;
  online: ReturnType<typeof createOnline>;
  sources: ReturnType<typeof createSources>;
  boards: ReturnType<typeof createBoards>;
  jobs: ReturnType<typeof createJobs>;
  terminals: ReturnType<typeof createTerminals>;
  notices: Awaited<ReturnType<typeof createNotices>>;
  transcribe: ReturnType<typeof createTranscriber>;
  findVersion: () => Promise<VersionSchema>;
  restart: () => Promise<void>;
  /** Null when you closed it without choosing. */
  chooseFolder: () => Promise<string | null>;
  chooseSkillFolder: () => Promise<string | null>;
  remote: ReturnType<typeof createRemote>;
};

const explain = (error: unknown) => {
  if (error instanceof z.ZodError) return z.prettifyError(error);
  return error instanceof Error ? error.message : String(error);
};

const nothing = async (work: unknown) => {
  await work;
  return null;
};

/** Answers the window and paired phones. A phone may ask for less. */
export const createAnswer = (props: Props) => {
  const { claude, history, projects, chats, transcribe, remote } = props;
  const { changes, asks, agents, setup, skills, boards, jobs } = props;
  const { terminals, notices, online, sources, rules, archive } = props;
  const { oldSetups, setupRepos } = props;
  /** With a reason, `work` only happens when the setup was kept. */
  const keepFirst = async <T>(
    project: string,
    work: () => Promise<T>,
    why?: string
  ) => {
    await projects.check(project);
    if (why) await oldSetups.keepBefore(project, why);
    else await oldSetups.keepDaily(project);
    return work();
  };
  const refreshAfter = async <T>(
    project: string,
    work: () => Promise<T>,
    why?: string
  ) => {
    const result = await keepFirst(project, work, why);
    await boards.refresh(project);
    return result;
  };
  const setUp = (project: string, work: () => Promise<unknown>, why?: string) =>
    nothing(refreshAfter(project, work, why));
  const readUsage = createUsage({
    folder: join(CLAUDE_FOLDER, 'projects'),
    askLimits: claude.usage,
    gemini: {
      folder: GEMINI_FOLDER,
      listTalks: claude.listTalks,
      askLimits: claude.geminiLimits,
    },
  });
  const handlers: Handlers = {
    appVersion: props.findVersion,
    restart: () => nothing(props.restart()),
    account: claude.account,
    geminiAccount: claude.geminiAccount,
    connect: claude.connect,
    cancelConnect: (which) => nothing(claude.cancelConnect(which)),
    models: claude.models,
    antigravity: claude.antigravity,
    turnAntigravity: ({ on }) => nothing(claude.turnAntigravity(on)),
    setUsualModel: ({ model }) => nothing(claude.setUsualModel(model)),

    listProjects: projects.list,
    addProject: async () => {
      const folder = await props.chooseFolder();
      return folder ? projects.add(folder) : null;
    },
    removeProject: ({ path }) => nothing(projects.remove(path)),
    projectDetail: ({ path }) => projects.detail(path),
    trustProject: ({ path }) => nothing(projects.trust(path)),

    listRepos: async ({ project }) => {
      await projects.check(project);
      return findRepos(project);
    },
    projectChanges: async ({ project }) => {
      await projects.check(project);
      return changes.list(project);
    },
    commitProject: async (work) => {
      await projects.check(work.project);
      return changes.commit(work);
    },
    pushProject: async ({ project }) => {
      await projects.check(project);
      return changes.push(project);
    },

    listChats: async () => {
      const all = await history.list();
      return all.filter(
        ({ id }) => !chats.isSameChat(id) && !boards.isTicketChat(id)
      );
    },
    openChats: chats.listOpen,
    readChat: ({ chatId }) => chats.read(chatId),
    readReplay: async ({ chatIds }) => ({
      chats: await Promise.all(chatIds.map(history.readSaid)),
    }),
    startChat: chats.start,
    sendMessage: (message) => nothing(chats.send(message)),
    setChatModel: ({ chatId, ...how }) => nothing(chats.setHow(chatId, how)),
    setChatPlan: ({ chatId, plan }) => nothing(chats.setPlan(chatId, plan)),
    stopChat: ({ chatId }) => nothing(chats.stop(chatId)),
    listCommands: async ({ project }) => {
      await projects.check(project);
      return claude.commands(project);
    },
    startTrial: async ({ project, name, text }) => {
      await projects.check(project);
      const agent = await agents.find(project, name);
      const written = await skills.write(project, project, agent.skills);
      const usual = agent.model === 'inherit' ? await claude.findUsual() : null;
      const model = usual ?? agent.model;
      return chats.startTrial({
        ...{ project, agent: { ...agent, model }, skills: written, text },
      });
    },
    sendTrial: (message) => nothing(chats.sendTrial(message)),
    closeTrial: ({ chatId }) => nothing(chats.closeTrial(chatId)),
    answerAsk: (answer) => nothing(asks.answer(answer)),

    readSetup: async ({ project }) => {
      await projects.check(project);
      return setup.read(project);
    },
    saveFlow: async ({ project, flow }) => {
      await projects.check(project);
      const left = new Set(flow.routes.map(({ id }) => id));
      const gone = (await setup.readFlow(project)).routes
        .filter(({ id }) => !left.has(id))
        .map(({ name }) => name)
        .join(', ');
      const why = gone ? `Before removing the workflow ${gone}` : undefined;
      return setUp(project, () => setup.saveFlow(project, flow), why);
    },
    saveAgent: ({ project, agent, was }) =>
      setUp(project, () => setup.saveAgent(project, agent, was)),
    archiveAgent: ({ project, name, mascot }) =>
      setUp(
        project,
        () => archive.add(project, name, mascot),
        `Before archiving ${nameAgent(name)}`
      ),
    listArchivedAgents: async ({ project }) => {
      await projects.check(project);
      return archive.list(project);
    },
    restoreArchivedAgent: ({ project, id }) =>
      refreshAfter(project, () => archive.restore(project, id)),
    deleteArchivedAgent: ({ project, id }) =>
      setUp(project, () => archive.remove(project, id)),
    saveAgentFile: (file) =>
      refreshAfter(file.project, () => setup.saveAgentFile(file)),
    listAgentVersions: async ({ project, name }) => {
      await projects.check(project);
      return agents.listVersions(project, name);
    },
    keepAgentVersion: async ({ project, name, text }) => {
      await projects.check(project);
      return nothing(agents.keepVersion(project, name, text));
    },
    startTeam: ({ project }) =>
      setUp(project, async () =>
        setup.startTeam(project, await claude.findTeamHow())
      ),

    listOldSetups: async ({ project }) => {
      await projects.check(project);
      return oldSetups.list(project);
    },
    keepSetup: async ({ project, name }) => {
      await projects.check(project);
      return nothing(oldSetups.keep(project, name));
    },
    readOldSetup: async ({ project, id }) => {
      await projects.check(project);
      return { changes: await oldSetups.read(project, id) };
    },
    restoreOldSetup: async ({ project, id }) => {
      await projects.check(project);
      return nothing(
        boards.rest(project, () => oldSetups.restore(project, id))
      );
    },
    deleteOldSetup: async ({ project, id }) => {
      await projects.check(project);
      return nothing(oldSetups.remove(project, id));
    },

    lookAtRepo: ({ url }) => setupRepos.lookAt(url),
    linkSetupRepo: async ({ project, ...place }) => {
      await projects.check(project);
      return nothing(setupRepos.link(project, place));
    },
    unlinkSetupRepo: async ({ project }) => {
      await projects.check(project);
      return nothing(setupRepos.unlink(project));
    },
    readSetupRepo: async ({ project }) => {
      await projects.check(project);
      return setupRepos.read(project);
    },
    checkSetupRepo: async ({ project, asked }) => {
      await projects.check(project);
      return setupRepos.check(project, asked);
    },
    readSetupItem: async ({ project, id }) => {
      await projects.check(project);
      return setupRepos.readItem(project, id);
    },
    sendSetup: async ({ project, ...wish }) => {
      await projects.check(project);
      return setupRepos.send(project, wish);
    },
    takeSetup: async ({ project, ...wish }) => {
      await projects.check(project);
      return nothing(
        boards.rest(project, () => setupRepos.take(project, wish))
      );
    },
    readFromShared: async ({ project }) => {
      await projects.check(project);
      return setupRepos.readShared(project);
    },
    bringFromShared: async ({ project, ...wish }) => {
      await projects.check(project);
      return setupRepos.bring(project, wish);
    },
    startSetupBranch: async ({ project, ...place }) => {
      await projects.check(project);
      return nothing(setupRepos.startBranch(project, place));
    },

    listSkills: async ({ project }) => {
      await projects.check(project);
      return skills.list(project);
    },
    readSkill: async (skill) => {
      await projects.check(skill.project);
      return skills.read(skill);
    },
    createSkill: (skill) => setUp(skill.project, () => skills.create(skill)),
    saveSkill: (skill) => setUp(skill.project, () => skills.save(skill)),
    pickSkillFolder: async ({ project }) => {
      await projects.check(project);
      const folder = await props.chooseSkillFolder();
      return folder ? skills.pick(project, folder) : null;
    },
    addSkill: ({ project }) => setUp(project, () => skills.add(project)),
    removeSkill: (skill) =>
      setUp(
        skill.project,
        () => skills.remove(skill),
        `Before removing the skill ${skill.name}`
      ),

    listRules: async ({ project }) => {
      await projects.check(project);
      return rules.list(project);
    },
    readRule: async ({ project, path }) => {
      await projects.check(project);
      return rules.read(project, path);
    },
    createRule: ({ project, name }) =>
      refreshAfter(project, () => rules.create(project, name)),
    saveRule: (rule) => refreshAfter(rule.project, () => rules.save(rule)),
    removeRule: ({ project, path }) =>
      setUp(
        project,
        () => rules.remove(project, path),
        `Before removing the rules file ${path.replace(`${RULES}/`, '')}`
      ),
    listRuleVersions: async ({ project, path }) => {
      await projects.check(project);
      return rules.listVersions(project, path);
    },
    keepRuleVersion: async ({ project, path, text }) => {
      await projects.check(project);
      return nothing(rules.keepVersion(project, path, text));
    },
    countRuleMatches: async ({ project, patterns }) => {
      await projects.check(project);
      return countMatches(await listFiles(project), patterns);
    },
    listMcpServers: async ({ project }) => {
      await projects.check(project);
      return claude.servers(project);
    },

    listOnline: () => online.list(),
    searchOnline: ({ query }) => online.search(query),
    readOnline: ({ url }) => online.read(url),
    addOnline: ({ project, url, commit }) =>
      setUp(project, () => online.add(project, url, commit)),
    checkUpdates: async ({ project, asked }) => {
      await projects.check(project);
      return sources.check(project, asked);
    },
    readUpdate: async ({ project, name }) => {
      await projects.check(project);
      return sources.read(project, name);
    },
    applyUpdate: ({ project, name, replace }) =>
      setUp(project, () => sources.apply(project, name, replace)),
    keepMine: async ({ project, name }) => {
      await projects.check(project);
      return nothing(sources.keep(project, name));
    },
    restoreOld: ({ project, name }) =>
      setUp(project, () => sources.restore(project, name)),
    linkSource: async ({ project, name, url }) => {
      await projects.check(project);
      return nothing(sources.link(project, name, url));
    },

    listBoards: boards.list,
    readBoard: ({ project }) => boards.read(project),
    listTickets: boards.listTickets,
    readTicket: boards.readTicket,
    pauseBoard: (choice) => {
      const work = () => boards.pause(choice);
      return nothing(choice.paused ? work() : keepFirst(choice.project, work));
    },
    continueBoard: ({ project }) =>
      nothing(keepFirst(project, () => boards.goPast(project))),
    createTicket: (wish) => keepFirst(wish.project, () => boards.create(wish)),
    startSwarm: (wish) =>
      keepFirst(wish.project, () => boards.startSwarm(wish)),
    messageTicket: (message) =>
      nothing(keepFirst(message.project, () => boards.message(message))),
    passTicket: (ticket) =>
      nothing(keepFirst(ticket.project, () => boards.pass(ticket))),
    retryTicket: (ticket) =>
      nothing(keepFirst(ticket.project, () => boards.retry(ticket))),
    stopTicket: (ticket) => nothing(boards.stop(ticket)),
    ticketChanges: boards.listChanges,
    mergeTicket: (ticket) =>
      nothing(keepFirst(ticket.project, () => boards.merge(ticket))),
    discardTicket: (ticket) => nothing(boards.discard(ticket)),

    listScripts: ({ project }) => jobs.listScripts(project),
    listJobs: jobs.list,
    startJob: jobs.start,
    stopJob: ({ id }) => nothing(jobs.stop(id)),
    removeJob: ({ id }) => nothing(jobs.remove(id)),
    readOutput: ({ id }) => jobs.read(id),
    openInVscode: (place) => nothing(jobs.openInVscode(place)),
    readBranch: jobs.readBranch,

    runInTerminal: (work) => nothing(terminals.run(work)),
    readTerminal: ({ project }) => terminals.read(project),
    stopTerminal: ({ project }) => nothing(terminals.stop(project)),
    restartTerminal: ({ project }) => nothing(terminals.restart(project)),

    usage: () => readUsage(),

    notices: () => ({ on: notices.isOn() }),
    setNotices: ({ on }) => nothing(notices.turn(on)),

    remote: remote.read,
    turnRemote: ({ on }) => nothing(remote.turn(on)),
    startPairing: remote.startPairing,
    removeDevice: ({ id }) => nothing(remote.removeDevice(id)),
    // Only `createRemote` knows which device says this.
    phoneLooking: () => null,

    transcribe: async ({ audio, hints }) => ({
      text: await transcribe(audio, hints),
    }),
  };

  return async <N extends RequestName>(
    name: N,
    payload: unknown
  ): Promise<Reply<RequestResult[N]>> => {
    try {
      const parsed = requestSchemas[name].parse(payload);
      return { result: await handlers[name](parsed as RequestPayload<N>) };
    } catch (error) {
      return { error: { message: explain(error) } };
    }
  };
};
