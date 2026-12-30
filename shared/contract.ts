import { z } from 'zod';

import {
  agentFormSchema,
  agentNameSchema,
  type BoardMoodSchema,
  type BoardSchema,
  type BoardTicketSchema,
  type FileChangeSchema,
  flowSchema,
  type SetupSchema,
  type StepPageSchema,
  slugSchema,
} from './board';
import { EFFORTS } from './efforts';

export const effortSchema = z.enum(EFFORTS);
export type EffortSchema = z.infer<typeof effortSchema>;

const IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
] as const;
/** Claude accepts pictures up to 5 MB; base64 makes them a third longer. */
const MAX_IMAGE = 7_000_000;

const pathSchema = z.string().min(1).max(1000);
const chatIdSchema = z.uuid();
const imageSchema = z.object({
  type: z.enum(IMAGE_TYPES),
  data: z.string().min(1).max(MAX_IMAGE),
});
export type ImageSchema = z.infer<typeof imageSchema>;

const howSchema = z.object({
  model: z.string().min(1).max(100),
  effort: effortSchema,
});
export type HowSchema = z.infer<typeof howSchema>;

const messageSchema = howSchema.extend({
  text: z.string().max(200_000),
  images: z.array(imageSchema).max(8),
  plan: z.boolean(),
});

const projectSchema = z.object({ project: pathSchema });
const ticketPayloadSchema = projectSchema.extend({
  ticket: z.number().int().positive(),
});

export type TicketPayloadSchema = z.infer<typeof ticketPayloadSchema>;

const wishSchema = z.string().trim().min(1).max(50_000);
const choiceSchema = projectSchema.extend({
  /** Without it, the first agent picks one. A swarm takes the first that fits. */
  route: z.string().max(40).optional(),
  /** Who starts, on a route where more than one agent can. */
  agent: z.string().max(60).optional(),
  /** For every agent on it. Without them, each one uses its own. */
  model: z.string().min(1).max(100).nullish(),
  effort: effortSchema.nullish(),
});

const jobIdSchema = z.object({ id: z.uuid() });

export const MAX_SKILL_ABOUT = 1024;
export const MAX_SKILL_TEXT = 200_000;

const skillPayloadSchema = projectSchema.extend({
  scope: z.enum(['project', 'user']),
  name: z.string(),
});

const ownSkillSchema = projectSchema.extend({ name: z.string() });
const linkSchema = z.string().trim().min(1).max(1000);

const onlineSkillSchema = z.object({
  owner: z.string(),
  repo: z.string(),
  /** Seen from the repo. Empty is the repo itself, or not known yet. */
  path: z.string(),
  name: z.string(),
  about: z.string(),
  /** For `readOnline` and `addOnline`. */
  url: z.string(),
});
export type OnlineSkillSchema = z.infer<typeof onlineSkillSchema>;

const onlineReadSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('skill'),
    skill: onlineSkillSchema,
    commit: z.string(),
    /** The text is null when a file is big or not plain text. */
    files: z.array(
      z.object({
        path: z.string(),
        size: z.number(),
        text: z.string().nullable(),
      })
    ),
    warnings: z.array(z.string()),
  }),
  z.object({ kind: z.literal('list'), skills: z.array(onlineSkillSchema) }),
]);
export type OnlineReadSchema = z.infer<typeof onlineReadSchema>;

const skillSourceSchema = z.object({
  name: z.string(),
  owner: z.string(),
  repo: z.string(),
  path: z.string(),
  /** `kept` is an update you said no to. */
  state: z.enum(['current', 'update', 'kept']),
  changedByYou: z.boolean(),
  hasOld: z.boolean(),
});
export type SkillSourceSchema = z.infer<typeof skillSourceSchema>;

const sourceCheckSchema = z.object({
  sources: z.array(skillSourceSchema),
  /** Why the last check could not see everything. Empty when all is well. */
  problem: z.string(),
});
export type SourceCheckSchema = z.infer<typeof sourceCheckSchema>;

const skillUpdateSchema = z.object({
  name: z.string(),
  commit: z.string(),
  changes: z.array(
    z.object({
      path: z.string(),
      kind: z.enum(['added', 'changed', 'removed']),
      before: z.string().nullable(),
      after: z.string().nullable(),
    })
  ),
  /** What it can do that yours cannot, each in a full sentence. */
  newRisks: z.array(z.string()),
  warnings: z.array(z.string()),
  changedByYou: z.boolean(),
});
export type SkillUpdateSchema = z.infer<typeof skillUpdateSchema>;

/** An older text of an agent or a rules file, which a change replaced. */
export const agentVersionSchema = z.object({
  id: z.string(),
  at: z.number(),
  text: z.string(),
});
export type AgentVersionSchema = z.infer<typeof agentVersionSchema>;

const ownAgentSchema = projectSchema.extend({ name: agentNameSchema });
const archivedIdSchema = projectSchema.extend({ id: z.uuid() });
const trialTextSchema = z.string().trim().min(1).max(200_000);

const ruleSchema = z.object({
  /** Seen from the project, with `/`. The same text as in an agent's `reads`. */
  path: z.string(),
  /** `agents` is AGENTS.md, and `claude` is CLAUDE.md. */
  kind: z.enum(['rule', 'agents', 'claude']),
  /** Its first heading, or its description. Can be empty. */
  about: z.string(),
  /** The patterns at its top. Without any, it always counts. */
  paths: z.array(z.string()),
  /**
   * When Claude Code loads it by itself: at the `start` of every session, once
   * a file fits its `paths`, or `never`.
   */
  loads: z.enum(['start', 'paths', 'never']),
});
export type RuleSchema = z.infer<typeof ruleSchema>;

const ruleDetailSchema = ruleSchema.extend({ text: z.string() });
export type RuleDetailSchema = z.infer<typeof ruleDetailSchema>;

const ownRuleSchema = projectSchema.extend({ path: pathSchema });

export const requestSchemas = {
  appVersion: z.undefined(),
  restart: z.undefined(),
  account: z.undefined(),
  signIn: z.undefined(),
  models: z.undefined(),

  listProjects: z.undefined(),
  addProject: z.undefined(),
  removeProject: z.object({ path: pathSchema }),
  projectDetail: z.object({ path: pathSchema }),
  trustProject: z.object({ path: pathSchema }),

  listRepos: projectSchema,
  projectChanges: projectSchema,
  commitProject: projectSchema.extend({
    /** Seen from the project, as `projectChanges` gives them. */
    paths: z.array(pathSchema).min(1),
    message: z.string().trim().min(1).max(5000),
  }),
  pushProject: projectSchema,

  listChats: z.undefined(),
  openChats: z.undefined(),
  readChat: z.object({ chatId: chatIdSchema }),
  readReplay: z.object({ chatIds: z.array(chatIdSchema).max(500) }),
  startChat: messageSchema.extend({
    project: pathSchema,
    agent: z.string().max(100).optional(),
  }),
  sendMessage: messageSchema.extend({ chatId: chatIdSchema }),
  setChatModel: howSchema.extend({ chatId: chatIdSchema }),
  setChatPlan: z.object({ chatId: chatIdSchema, plan: z.boolean() }),
  stopChat: z.object({ chatId: chatIdSchema }),
  listCommands: z.object({ project: pathSchema }),

  /** A chat with one agent that only reads. It is never saved. */
  startTrial: ownAgentSchema.extend({ text: trialTextSchema }),
  sendTrial: z.object({ chatId: chatIdSchema, text: trialTextSchema }),
  closeTrial: z.object({ chatId: chatIdSchema }),

  answerAsk: z.object({
    askId: z.uuid(),
    choice: z.enum(['once', 'always', 'no']),
    note: z.string().max(10_000).optional(),
    answers: z.record(z.string(), z.string().max(10_000)).optional(),
  }),

  readSetup: projectSchema,
  saveFlow: projectSchema.extend({ flow: flowSchema }),
  /** Without `was` the agent is new. With it, only the given fields change. */
  saveAgent: projectSchema.extend({
    was: agentNameSchema.optional(),
    agent: agentFormSchema.partial(),
  }),
  /** The mascot is the look you see, which can come from its step. */
  archiveAgent: ownAgentSchema.extend({ mascot: z.string().max(40) }),
  /** Newest first. */
  listArchivedAgents: projectSchema,
  restoreArchivedAgent: archivedIdSchema,
  /** Also deletes its saved history. */
  deleteArchivedAgent: archivedIdSchema,
  /** Writes the whole md file, but only when it still says `before`. */
  saveAgentFile: ownAgentSchema.extend({
    before: z.string(),
    text: z.string(),
  }),
  /** Newest first. */
  listAgentVersions: ownAgentSchema,
  /** Keeps a text you did not save, and leaves the file alone. */
  keepAgentVersion: ownAgentSchema.extend({ text: z.string() }),
  startTeam: projectSchema,

  listSkills: projectSchema,
  readSkill: skillPayloadSchema,
  /** `createSkills` checks the rest, and says in plain words what is wrong. */
  createSkill: projectSchema.extend({
    name: z.string(),
    about: z.string(),
    text: z.string(),
  }),
  /** Writes SKILL.md, but only when it still says `before`. */
  saveSkill: skillPayloadSchema.extend({
    before: z.string(),
    text: z.string(),
  }),
  pickSkillFolder: projectSchema,
  /** Adds the folder you picked last. The page never sends a path. */
  addSkill: projectSchema,
  removeSkill: skillPayloadSchema,

  /** The rules of the project, AGENTS.md and CLAUDE.md, when they exist. */
  listRules: projectSchema,
  readRule: ownRuleSchema,
  /** The name has no `.md`. `createRules` says what is wrong with one. */
  createRule: projectSchema.extend({ name: z.string().trim() }),
  /** Writes the whole md file, but only when it still says `before`. */
  saveRule: ownRuleSchema.extend({ before: z.string(), text: z.string() }),
  /** Also takes it out of "Read first" of every agent. */
  removeRule: ownRuleSchema,
  /** Newest first. */
  listRuleVersions: ownRuleSchema,
  /** Keeps a text you did not save, and leaves the file alone. */
  keepRuleVersion: ownRuleSchema.extend({ text: z.string() }),
  countRuleMatches: projectSchema.extend({
    patterns: z.array(z.string().max(1000)).max(500),
  }),
  /** Outside tools that an agent may get, in this project or everywhere. */
  listMcpServers: projectSchema,

  listOnline: z.undefined(),
  searchOnline: z.object({ query: z.string().trim().max(200) }),
  readOnline: z.object({ url: linkSchema }),
  /** Adds the commit that `readOnline` showed, also when there is a newer one. */
  addOnline: projectSchema.extend({
    url: linkSchema,
    commit: z.string().regex(/^[0-9a-f]{40}$/),
  }),
  /** Asks GitHub at most once an hour, unless you `asked` for it. */
  checkUpdates: projectSchema.extend({ asked: z.boolean().optional() }),
  readUpdate: ownSkillSchema,
  /** Applies what `readUpdate` showed. Your own changes need `replace`. */
  applyUpdate: ownSkillSchema.extend({ replace: z.boolean().optional() }),
  keepMine: ownSkillSchema,
  restoreOld: ownSkillSchema,
  linkSource: ownSkillSchema.extend({ url: linkSchema }),

  listBoards: z.undefined(),
  readBoard: projectSchema,
  listTickets: projectSchema.extend({
    step: slugSchema,
    offset: z.number().int().min(0),
    limit: z.number().int().min(1).max(50),
  }),
  readTicket: ticketPayloadSchema,
  pauseBoard: projectSchema.extend({ paused: z.boolean() }),
  continueBoard: projectSchema,
  createTicket: choiceSchema.extend({ text: wishSchema }),
  /**
   * Several copies of your words, or of a ticket nobody started. The ticket
   * brings its own route and the rest.
   */
  startSwarm: choiceSchema
    .extend({
      agents: z.number().int().min(2).max(5),
      text: wishSchema.optional(),
      ticket: ticketPayloadSchema.shape.ticket.optional(),
    })
    .refine(
      ({ text, ticket }) => (text === undefined) !== (ticket === undefined),
      {
        error: 'A swarm needs either a text or a ticket.',
      }
    ),
  messageTicket: ticketPayloadSchema.extend({ text: wishSchema }),
  passTicket: ticketPayloadSchema,
  retryTicket: ticketPayloadSchema,
  stopTicket: ticketPayloadSchema,
  ticketChanges: ticketPayloadSchema,
  mergeTicket: ticketPayloadSchema,
  discardTicket: ticketPayloadSchema,

  listScripts: projectSchema,
  listJobs: z.undefined(),
  startJob: projectSchema.extend({
    /** Seen from the project. Empty is the project itself. */
    folder: z.string().max(500),
    command: z.string().trim().min(1).max(5000),
  }),
  stopJob: jobIdSchema,
  removeJob: jobIdSchema,
  readOutput: jobIdSchema,

  runInTerminal: projectSchema.extend({
    command: z.string().trim().min(1).max(5000),
  }),
  readTerminal: projectSchema,
  stopTerminal: projectSchema,
  restartTerminal: projectSchema,
  openInVscode: projectSchema,

  usage: z.undefined(),

  notices: z.undefined(),
  setNotices: z.object({ on: z.boolean() }),

  remote: z.undefined(),
  turnRemote: z.object({ on: z.boolean() }),
  startPairing: z.undefined(),
  removeDevice: z.object({ id: z.uuid() }),
  /** The phone page is in front, so that device needs no notification. */
  phoneLooking: z.object({ looking: z.boolean() }),

  transcribe: z.object({
    audio: z.instanceof(Float32Array),
    hints: z.array(z.string().max(60)).max(60),
  }),
};

export type RequestName = keyof typeof requestSchemas;
export type RequestPayload<N extends RequestName> = z.infer<
  (typeof requestSchemas)[N]
>;

export type ModelSchema = {
  id: string;
  name: string;
  about: string;
  efforts: EffortSchema[];
};

export type ProjectSchema = {
  path: string;
  name: string;
  branch: string | null;
  changed: number | null;
  lastUsed: number | null;
  /** False until you say so. Git and Claude settings inside can run programs. */
  trusted: boolean;
};

export type ProjectDetailSchema = ProjectSchema & {
  entries: string[];
};

export type RepoSchema = {
  /** Seen from the project. Empty is the project itself. */
  folder: string;
  changed: number;
};

export type ProjectChangesSchema = {
  files: FileChangeSchema[];
  /** Null when git is not on a branch. */
  branch: string | null;
  hasRemote: boolean;
  isRepo: boolean;
};

export type ChatSummarySchema = {
  id: string;
  title: string;
  first: string;
  project: string;
  projectName: string;
  startedAt: number | null;
  lastUsed: number;
};

export type OpenChatSchema = {
  id: string;
  title: string;
  project: string;
  busy: boolean;
  asking: boolean;
};

/** What an agent said in one saved chat. */
export type SpokenSchema = {
  chatId: string;
  /** Its file is gone, or can't be read. */
  missing: boolean;
  lines: { id: string; at: number; text: string }[];
};

export type ArchivedAgentSchema = {
  id: string;
  name: string;
  mascot: string;
  /** When it was archived, in ms. */
  at: number;
};

export type SkillScope = z.infer<typeof skillPayloadSchema>['scope'];

export type SkillSchema = {
  /** The name of its folder, and what agents list in `skills`. */
  name: string;
  scope: SkillScope;
  /** Empty when there is none. */
  about: string;
  /** What is wrong with it, in a short sentence. Empty when all is well. */
  note: string;
  /** False only when the other folder has the same name, and that one is used. */
  counts: boolean;
  /** False without a SKILL.md: Claude Code does not see it then. */
  isSkill: boolean;
  /** The agents that have it. Empty when it does not count. */
  users: string[];
};

/** The path is seen from the folder of the skill, with `/`. */
export type SkillFileSchema = { path: string; size: number };

export type SkillDetailSchema = SkillSchema & {
  /** The text is null when a file is big or not plain text. */
  files: (SkillFileSchema & { text: string | null })[];
  warnings: string[];
};

export type PickedSkillSchema = { name: string; files: SkillFileSchema[] };

export type CommandSchema = { name: string; about: string; hint: string };

export type ScriptFolderSchema = {
  folder: string;
  scripts: { name: string; does: string; command: string }[];
};

/** A command that you started yourself. */
export type JobSchema = RequestPayload<'startJob'> & {
  id: string;
  state: 'running' | 'done' | 'failed' | 'stopped';
  code: number | null;
  startedAt: number;
  endedAt: number | null;
};

/** The one shell of a project, where `cd` carries over to the next command. */
export type TerminalSchema = {
  /** The last lines, and `dropped` is how many came before them. */
  lines: string[];
  dropped: number;
  /** A shell is alive. */
  isOpen: boolean;
  /** A command is running in it. */
  isBusy: boolean;
  /** Seen from the project. Empty is the project itself. */
  folder: string;
};

/** The way in for paired phones. */
export type RemoteSchema = {
  on: boolean;
  /** Where a phone opens Debrief. Null while it is off. */
  address: string | null;
  /** What you have to do before it can be turned on. Empty when all is well. */
  problem: string;
  devices: {
    id: string;
    name: string;
    pairedAt: number;
    lastSeen: number | null;
  }[];
};

type SpanSchema = {
  /** From 0 to 100. */
  used: number;
  until: number;
};

export type UsageSchema = {
  limits: { five: SpanSchema | null; week: SpanSchema | null };
  /** 30 local days, today last. The day is written as 2026-12-25. */
  days: { day: string; tokens: number; projects: Record<string, number> }[];
  /** Over the same 30 days, biggest first. */
  models: { model: string; tokens: number }[];
};

export type VersionSchema = {
  version: string;
  /** A newer build than the one that is open. */
  next: { id: string; version: string } | null;
  mood: 'asking' | 'working' | 'background' | 'quiet';
};

export type ChatItem = { id: string } & (
  | { kind: 'you'; text: string; images: number }
  | { kind: 'claude'; text: string }
  | {
      kind: 'step';
      label: string;
      detail: string;
      state: 'running' | 'done' | 'failed' | 'stopped';
      output?: string;
      change?: { before: string; after: string };
    }
  | { kind: 'note'; text: string }
);

export type QuestionSchema = {
  question: string;
  header: string;
  multiSelect: boolean;
  options: { label: string; description: string }[];
};

export type AskSchema = { id: string } & (
  | {
      kind: 'permission';
      title: string;
      detail: string;
      about: string;
      always: string | null;
    }
  | { kind: 'question'; questions: QuestionSchema[] }
  | { kind: 'plan'; plan: string }
);

/** What Claude Code says it is really running with, not what was asked for. */
export type RunningWith = { model: string; effort: EffortSchema | null };

export type ChatState = {
  id: string;
  project: string;
  title: string;
  items: ChatItem[];
  live: string;
  busy: boolean;
  asks: AskSchema[];
  running: RunningWith | null;
  plan: boolean;
};

export type OfficeEvent = { seq: number; chatId: string } & (
  | { kind: 'started' }
  | { kind: 'running'; data: RunningWith }
  | { kind: 'text'; data: { text: string } }
  | { kind: 'item'; data: ChatItem }
  | { kind: 'elsewhere'; data: { items: ChatItem[] } }
  | { kind: 'ask'; data: AskSchema }
  | { kind: 'answered'; data: { askId: string } }
  | { kind: 'title'; data: { title: string } }
  | { kind: 'plan'; data: { plan: boolean } }
  | { kind: 'ended'; data: { stopped: boolean; problem?: string } }
  | { kind: 'closed'; data: { problem?: string } }
);

export type RequestResult = {
  appVersion: VersionSchema;
  restart: null;
  account: { plan: string | null };
  signIn: { plan: string | null };
  models: { models: ModelSchema[]; start: HowSchema };
  listProjects: ProjectSchema[];
  addProject: ProjectSchema | null;
  removeProject: null;
  projectDetail: ProjectDetailSchema;
  trustProject: null;
  listRepos: RepoSchema[];
  projectChanges: ProjectChangesSchema;
  commitProject: { commit: string };
  pushProject: { branch: string };
  listChats: ChatSummarySchema[];
  openChats: OpenChatSchema[];
  /** Apply only events with a higher `seq` on top of this. */
  readChat: { chat: ChatState; seq: number };
  readReplay: { chats: SpokenSchema[] };
  startChat: { chatId: string };
  sendMessage: null;
  setChatModel: null;
  setChatPlan: null;
  stopChat: null;
  listCommands: CommandSchema[];
  startTrial: { chatId: string };
  sendTrial: null;
  closeTrial: null;
  answerAsk: null;
  readSetup: SetupSchema;
  saveFlow: null;
  saveAgent: null;
  archiveAgent: null;
  listArchivedAgents: ArchivedAgentSchema[];
  restoreArchivedAgent: { name: string; leftOut: string[] };
  deleteArchivedAgent: null;
  /** Not saved when the file changed on `disk` since you started. */
  saveAgentFile: { saved: true; name: string } | { saved: false; disk: string };
  listAgentVersions: AgentVersionSchema[];
  keepAgentVersion: null;
  startTeam: null;
  listSkills: SkillSchema[];
  readSkill: SkillDetailSchema;
  createSkill: null;
  saveSkill: null;
  /** Null when you closed it without choosing. */
  pickSkillFolder: PickedSkillSchema | null;
  addSkill: null;
  removeSkill: null;
  listRules: RuleSchema[];
  readRule: RuleDetailSchema;
  createRule: { path: string };
  /** Not saved when the file changed on `disk` since you started. */
  saveRule: { saved: true } | { saved: false; disk: string };
  removeRule: null;
  listRuleVersions: AgentVersionSchema[];
  keepRuleVersion: null;
  /** In the order of `patterns`. The total has each file once. */
  countRuleMatches: { counts: number[]; total: number };
  /** Only names. What is in their settings stays there. */
  listMcpServers: string[];
  listOnline: OnlineSkillSchema[];
  searchOnline: OnlineSkillSchema[];
  readOnline: OnlineReadSchema;
  addOnline: null;
  checkUpdates: SourceCheckSchema;
  readUpdate: SkillUpdateSchema;
  applyUpdate: null;
  keepMine: null;
  restoreOld: null;
  linkSource: null;
  listBoards: BoardMoodSchema[];
  readBoard: BoardSchema;
  listTickets: StepPageSchema;
  /** Null when it is no longer on the board. */
  readTicket: (BoardTicketSchema & { asks: BoardSchema['asks'] }) | null;
  pauseBoard: null;
  continueBoard: null;
  createTicket: { ticket: number };
  startSwarm: { tickets: number[] };
  messageTicket: null;
  passTicket: null;
  retryTicket: null;
  stopTicket: null;
  ticketChanges: FileChangeSchema[];
  mergeTicket: null;
  discardTicket: null;
  listScripts: ScriptFolderSchema[];
  listJobs: JobSchema[];
  startJob: { id: string };
  stopJob: null;
  removeJob: null;
  /** The last lines, and how many came before them. */
  readOutput: { lines: string[]; dropped: number };
  runInTerminal: null;
  readTerminal: TerminalSchema;
  stopTerminal: null;
  restartTerminal: null;
  openInVscode: null;
  usage: UsageSchema;
  notices: { on: boolean };
  setNotices: null;
  remote: RemoteSchema;
  turnRemote: null;
  /** The code is after `#`, so it never lands in a log. */
  startPairing: { url: string; until: number };
  removeDevice: null;
  phoneLooking: null;
  transcribe: { text: string };
};

export type Reply<T> = { result: T } | { error: { message: string } };

export type OfficeBridge = {
  request: <N extends RequestName>(
    name: N,
    payload: RequestPayload<N>
  ) => Promise<Reply<RequestResult[N]>>;
  onEvent: (listener: (event: OfficeEvent) => void) => () => void;
  onBoard: (listener: (board: BoardSchema) => void) => () => void;
  onOpenTicket: (listener: (ticket: TicketPayloadSchema) => void) => () => void;
};
