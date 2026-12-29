import { existsSync } from 'node:fs';
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import type { createVersions } from '../versions/createVersions';

import { USUAL_TEAM } from './usualTeam';

import { checkAgentFile } from '~shared/agents/checkAgentFile';
import { followDescription } from '~shared/agents/followDescription';
import { readAgent } from '~shared/agents/readAgent';
import { writeAgent } from '~shared/agents/writeAgent';
import {
  type AgentFormSchema,
  type AgentSchema,
  agentFormSchema,
  agentNameSchema,
  type BlockSchema,
  type FlowSchema,
} from '~shared/board';
import type { RequestPayload, RequestResult } from '~shared/contract';

type Team = Pick<FlowSchema, 'mascots'> & { places: BlockSchema[] };

const save = async (path: string, text: string) => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(`${path}.new`, text);
  await rename(`${path}.new`, path);
};

export const createAgents = (
  userFolder: string,
  /** Gets the old text of each file that changes. */
  versions?: ReturnType<typeof createVersions>
) => {
  const readFolder = async (
    folder: string,
    scope: AgentSchema['scope']
  ): Promise<AgentSchema[]> => {
    const files = await readdir(folder, { recursive: true }).catch(() => []);
    const paths = files.filter((file) => file.endsWith('.md')).sort();
    const agents = await Promise.all(
      paths.map(async (file) => {
        const path = join(folder, file);
        const source = await readFile(path, 'utf8');
        const { tools, denied, servers, inline, maxTurns, ...agent } =
          readAgent(source);
        return { ...agent, scope, source, path };
      })
    );
    return agents.filter(({ name }) => agentNameSchema.safeParse(name).success);
  };

  const list = async (project: string) => {
    const [own, yours] = await Promise.all([
      readFolder(join(project, '.claude', 'agents'), 'project'),
      readFolder(join(userFolder, 'agents'), 'user'),
    ]);
    const all = new Map<string, AgentSchema>();
    for (const agent of [...own, ...yours]) {
      if (!all.has(agent.name)) all.set(agent.name, agent);
    }
    return [...all.values()];
  };

  const find = async (project: string, name: string) => {
    const agent = (await list(project)).find((each) => each.name === name);
    if (agent) return agent;
    throw new Error(`There is no agent called ${name} in this project.`);
  };

  /** A file named after its agent gets the new name too. */
  const replace = async (old: AgentSchema, name: string, text: string) => {
    const isNamedAfter = basename(old.path) === `${old.name}.md`;
    const path = isNamedAfter
      ? join(dirname(old.path), `${name}.md`)
      : old.path;
    const isMoved = path !== old.path;
    if (isMoved && existsSync(path)) {
      throw new Error(`${path} is already there.`);
    }
    if (text !== old.source) await versions?.keep(old.path, old.source);
    await save(path, text);
    if (!isMoved) return;
    await rm(old.path);
    await versions?.move(old.path, path);
  };

  const saveOne = async (
    project: string,
    change: Partial<AgentFormSchema>,
    was?: string
  ) => {
    const old = was && (await find(project, was));
    const form = agentFormSchema.parse({ ...(old || {}), ...change });
    const all = await list(project);
    const isTaken = all.some(({ name }) => name === form.name);
    if (form.name !== was && isTaken) {
      throw new Error(`There is already an agent called ${form.name}.`);
    }
    if (!old) {
      const path = join(project, '.claude', 'agents', `${form.name}.md`);
      if (existsSync(path)) throw new Error(`${path} is already there.`);
      // An older agent in this place can have left its versions.
      await versions?.forget(path);
      return save(path, writeAgent('', form));
    }
    await replace(old, form.name, writeAgent(old.source, form));
  };

  const saveFile = async (
    payload: RequestPayload<'saveAgentFile'>
  ): Promise<RequestResult['saveAgentFile']> => {
    const { project, name, before, text } = payload;
    const all = await list(project);
    const old = await find(project, name);
    if (old.source !== before) return { saved: false, disk: old.source };
    if (text === before) return { saved: true, name };
    const others = all.map((each) => each.name).filter((one) => one !== name);
    const problem = checkAgentFile(text, others);
    if (problem) throw new Error(problem);
    const next = readAgent(text).name;
    await replace(old, next, followDescription(before, text));
    return { saved: true, name: next };
  };

  const listVersions = async (project: string, name: string) =>
    versions?.list((await find(project, name)).path) ?? [];

  const keepVersion = async (project: string, name: string, text: string) =>
    versions?.keep((await find(project, name)).path, text);

  const remove = async (project: string, name: string) => {
    const { path, scope } = await find(project, name);
    if (scope === 'user') {
      throw new Error('Every project uses this agent, so it stays.');
    }
    await rm(path);
    await versions?.forget(path);
  };

  const startTeam = async (project: string): Promise<Team> => {
    const all = await list(project);
    const team: Team = { places: [], mascots: {} };
    for (const { fits, step, mascot, ...form } of USUAL_TEAM) {
      const known = all.find(({ name }) => fits.test(name))?.name;
      if (!known) await saveOne(project, form);
      const agent = known ?? form.name;
      team.places.push({ agent, step });
      team.mascots[agent] = mascot;
    }
    return team;
  };

  return {
    ...{ list, find, save: saveOne, saveFile, remove, startTeam },
    ...{ listVersions, keepVersion },
  };
};
