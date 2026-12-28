import { join } from 'node:path';

import { z } from 'zod';

import type { createBoards } from './board/createBoards';
import type { createSetup } from './board/createSetup';
import type { createAsks } from './chats/createAsks';
import type { createChats } from './chats/createChats';
import type { createHistory } from './chats/createHistory';
import { CLAUDE_FOLDER } from './claude/claudeFolder';
import type { createClaude } from './claude/createClaude';
import type { createNotices } from './createNotices';
import type { createJobs } from './jobs/createJobs';
import type { createTerminals } from './jobs/createTerminals';
import type { createChanges } from './projects/createChanges';
import type { createProjects } from './projects/createProjects';
import { findRepos } from './projects/findRepos';
import type { createRemote } from './remote/createRemote';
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

type Handlers = {
  [N in RequestName]: (
    payload: RequestPayload<N>
  ) => RequestResult[N] | Promise<RequestResult[N]>;
};

type Props = {
  claude: ReturnType<typeof createClaude>;
  history: ReturnType<typeof createHistory>;
  projects: ReturnType<typeof createProjects>;
  changes: ReturnType<typeof createChanges>;
  chats: ReturnType<typeof createChats>;
  asks: ReturnType<typeof createAsks>;
  setup: ReturnType<typeof createSetup>;
  skills: ReturnType<typeof createSkills>;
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
  const { changes, asks, setup, skills, boards, jobs } = props;
  const { terminals, notices, online, sources } = props;
  const setUp = async (project: string, work: () => Promise<unknown>) => {
    await projects.check(project);
    await work();
    return nothing(boards.refresh(project));
  };
  const readUsage = createUsage({
    folder: join(CLAUDE_FOLDER, 'projects'),
    askLimits: claude.usage,
  });
  const handlers: Handlers = {
    appVersion: props.findVersion,
    restart: () => nothing(props.restart()),
    account: claude.account,
    signIn: claude.signIn,
    models: claude.models,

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
    answerAsk: (answer) => nothing(asks.answer(answer)),

    readSetup: async ({ project }) => {
      await projects.check(project);
      return setup.read(project);
    },
    saveFlow: ({ project, flow }) =>
      setUp(project, () => setup.saveFlow(project, flow)),
    saveAgent: ({ project, agent, was }) =>
      setUp(project, () => setup.saveAgent(project, agent, was)),
    deleteAgent: ({ project, name }) =>
      setUp(project, () => setup.removeAgent(project, name)),
    startTeam: ({ project }) => setUp(project, () => setup.startTeam(project)),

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
    removeSkill: (skill) => setUp(skill.project, () => skills.remove(skill)),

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
    pauseBoard: (choice) => nothing(boards.pause(choice)),
    continueBoard: ({ project }) => nothing(boards.goPast(project)),
    createTicket: boards.create,
    startSwarm: boards.startSwarm,
    messageTicket: (message) => nothing(boards.message(message)),
    passTicket: (ticket) => nothing(boards.pass(ticket)),
    retryTicket: (ticket) => nothing(boards.retry(ticket)),
    stopTicket: (ticket) => nothing(boards.stop(ticket)),
    ticketChanges: boards.listChanges,
    mergeTicket: (ticket) => nothing(boards.merge(ticket)),
    discardTicket: (ticket) => nothing(boards.discard(ticket)),

    listScripts: ({ project }) => jobs.listScripts(project),
    listJobs: jobs.list,
    startJob: jobs.start,
    stopJob: ({ id }) => nothing(jobs.stop(id)),
    removeJob: ({ id }) => nothing(jobs.remove(id)),
    readOutput: ({ id }) => jobs.read(id),

    runInTerminal: (work) => nothing(terminals.run(work)),
    readTerminal: ({ project }) => terminals.read(project),
    stopTerminal: ({ project }) => nothing(terminals.stop(project)),
    restartTerminal: ({ project }) => nothing(terminals.restart(project)),
    openInVscode: ({ project }) => nothing(terminals.openInVscode(project)),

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
