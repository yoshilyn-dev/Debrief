import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { z } from 'zod';

import { createStore } from '../createStore';

import { type AgentVersionSchema, agentVersionSchema } from '~shared/contract';

const MOST = 20;

/** Small letters, as Windows does not tell them apart. */
const toKey = (path: string) => resolve(path).toLowerCase();

/** The older texts of agents and rules. Never in the project. */
export const createVersions = (folder: string) => {
  /** From the path of a file to its id, which stays when it is renamed. */
  const ids = createStore(
    join(folder, 'agent-ids.json'),
    z.record(z.string(), z.uuid()),
    {}
  );
  const openStore = (id: string) =>
    createStore(
      join(folder, 'agent-versions', `${id}.json`),
      z.array(agentVersionSchema),
      []
    );
  const stores = new Map<string, ReturnType<typeof openStore>>();
  /** One for each id, as it puts the changes of its file in a row. */
  const open = (id: string) => {
    const store = stores.get(id) ?? openStore(id);
    stores.set(id, store);
    return store;
  };

  /** Newest first. */
  const list = async (path: string): Promise<AgentVersionSchema[]> => {
    const id = (await ids.read())[toKey(path)];
    return id ? open(id).read() : [];
  };

  const keep = async (path: string, text: string) => {
    const key = toKey(path);
    let id = (await ids.read())[key];
    if (!id) {
      await ids.change((all) => {
        id = all[key] ?? randomUUID();
        return { ...all, [key]: id };
      });
    }
    if (!id) return;
    const version = { id: randomUUID(), at: Date.now(), text };
    await open(id).change((all) =>
      // A save that failed after this left the same text here.
      all[0]?.text === text ? all : [version, ...all].slice(0, MOST)
    );
  };

  const move = (from: string, to: string) =>
    ids.change(({ [toKey(from)]: id, [toKey(to)]: _, ...others }) =>
      id ? { ...others, [toKey(to)]: id } : others
    );

  /** The texts stay, but the next agent in this place starts without them. */
  const forget = async (path: string) => {
    if (!(await ids.read())[toKey(path)]) return;
    await ids.change(({ [toKey(path)]: _, ...others }) => others);
  };

  /** Also deletes the texts. */
  const erase = async (path: string) => {
    const id = (await ids.read())[toKey(path)];
    if (!id) return;
    await rm(join(folder, 'agent-versions', `${id}.json`), { force: true });
    stores.delete(id);
    await forget(path);
  };

  return { list, keep, move, forget, erase };
};
