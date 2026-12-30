import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { z } from 'zod';

import type { createSetup } from '../board/createSetup';
import { createStore } from '../createStore';
import type { createVersions } from '../versions/createVersions';

import type { createAgents } from './createAgents';
import { putBackPlaces } from './putBackPlaces';

import { flowSchema, type RouteSchema } from '~shared/board';
import type { ArchivedAgentSchema } from '~shared/contract';
import { removeBlock } from '~shared/routes/removeBlock';
import { toBlockId } from '~shared/routes/toBlockId';

const placesSchema = z.object({
  steps: flowSchema.shape.steps,
  before: flowSchema.shape.routes,
  after: flowSchema.shape.routes,
});

const recordSchema = z.object({
  id: z.uuid(),
  /** Small letters, as Windows does not tell them apart. */
  project: z.string(),
  name: z.string(),
  path: z.string(),
  source: z.string(),
  mascot: z.string(),
  at: z.number(),
  /** Null for older records, and when unreadable: one bad record would hide all. */
  places: placesSchema.nullable().catch(null),
});

type Props = {
  folder: string;
  agents: Pick<ReturnType<typeof createAgents>, 'find' | 'list'>;
  setup: Pick<ReturnType<typeof createSetup>, 'readFlow' | 'saveFlow'>;
  versions: ReturnType<typeof createVersions>;
};

const toKey = (project: string) => resolve(project).toLowerCase();

const isTaken = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'EEXIST';

/** Agents you took off the team, whole. Never in the project. */
export const createArchive = (props: Props) => {
  const { folder, agents, setup, versions } = props;
  /** Newest first. */
  const store = createStore(
    join(folder, 'archived-agents.json'),
    z.array(recordSchema),
    []
  );
  /** Only a key for its versions. There is no such file. */
  const toPlace = (id: string) => join(folder, 'archived-agents', `${id}.md`);

  const find = async (project: string, id: string) => {
    const record = (await store.read()).find(
      (one) => one.id === id && one.project === toKey(project)
    );
    if (record) return record;
    throw new Error('This agent is no longer in the archive.');
  };

  const drop = (id: string) =>
    store.change((all) => all.filter((one) => one.id !== id));

  const list = async (project: string): Promise<ArchivedAgentSchema[]> =>
    (await store.read())
      .filter((one) => one.project === toKey(project))
      .map(({ id, name, mascot, at }) => ({ id, name, mascot, at }));

  const add = async (project: string, name: string, mascot: string) => {
    const { path, scope, source } = await agents.find(project, name);
    if (scope === 'user') {
      throw new Error('Every project uses this agent, so it stays.');
    }
    const flow = await setup.readFlow(project);
    const isHere = ({ agent }: { agent: string }) => agent === name;
    const leave = (route: RouteSchema) =>
      route.blocks.filter(isHere).map(toBlockId).reduce(removeBlock, route);
    const before = flow.routes.filter(({ blocks }) => blocks.some(isHere));
    const places = { steps: flow.steps, before, after: before.map(leave) };
    const id = randomUUID();
    const record = {
      ...{ id, project: toKey(project), name, path, source, mascot },
      ...{ at: Date.now(), places },
    };
    await store.change((all) => [record, ...all]);
    let isMoved = false;
    try {
      await versions.move(path, toPlace(id));
      isMoved = true;
      await rm(path);
    } catch (error) {
      if (isMoved) await versions.move(toPlace(id), path);
      await drop(id);
      throw error;
    }
    // Otherwise the next agent with that name would get its looks.
    const { [name]: _, ...mascots } = flow.mascots;
    const routes = flow.routes.map(leave);
    await setup.saveFlow(project, { ...flow, routes, mascots });
  };

  const restore = async (project: string, id: string) => {
    const record = await find(project, id);
    const { name, path, source, mascot, places } = record;
    const all = await agents.list(project);
    if (all.some((agent) => agent.name === name)) {
      throw new Error(
        `There is already an agent called ${name}. Rename or archive that one first.`
      );
    }
    if (existsSync(path)) throw new Error(`${path} is already there.`);
    let isMoved = false;
    let leftOut: string[] = [];
    try {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, source, { flag: 'wx' });
      await versions.move(toPlace(id), path);
      isMoved = true;
      const flow = await setup.readFlow(project);
      const mascots = { ...flow.mascots, [name]: mascot };
      const back = places && putBackPlaces(flow, name, places);
      leftOut = back?.leftOut ?? [];
      const routes = back?.routes ?? flow.routes;
      await setup.saveFlow(project, { ...flow, routes, mascots });
      await drop(id);
    } catch (error) {
      if (isTaken(error)) throw new Error(`${path} is already there.`);
      if (isMoved) await versions.move(path, toPlace(id));
      await rm(path, { force: true });
      throw error;
    }
    return { name, leftOut };
  };

  const remove = async (project: string, id: string) => {
    await find(project, id);
    await versions.erase(toPlace(id));
    await drop(id);
  };

  return { list, add, restore, remove };
};
