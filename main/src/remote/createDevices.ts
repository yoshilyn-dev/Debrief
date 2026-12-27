import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { z } from 'zod';

import { createStore } from '../createStore';

import type { RemoteSchema } from '~shared/contract';

const savedSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    pairedAt: z.number(),
    lastSeen: z.number().nullable(),
    /** Of its key. The key itself is only on the device. */
    hash: z.string(),
  })
);

const SAVE_AFTER = 60_000;

const toHash = (key: string) => createHash('sha256').update(key).digest('hex');

export const createDevices = async (file: string) => {
  const store = createStore(file, savedSchema, []);
  let devices = await store.read();
  let seenSavedAt = 0;

  const save = () => store.change(() => devices);
  const drop = (id: string) => {
    devices = devices.filter((device) => device.id !== id);
  };

  return {
    list: (): RemoteSchema['devices'] =>
      devices.map(({ hash: _, ...device }) => device),
    /** Gives the key, which can't be read again later. */
    add: async (name: string) => {
      const key = randomBytes(32).toString('base64url');
      const device = {
        id: randomUUID(),
        name,
        pairedAt: Date.now(),
        lastSeen: null,
        hash: toHash(key),
      };
      devices = [...devices, device];
      try {
        await save();
      } catch (error) {
        drop(device.id);
        throw error;
      }
      return key;
    },
    find: (key: string) => {
      const hash = toHash(key);
      return devices.find((device) => device.hash === hash)?.id;
    },
    see: (id: string) => {
      const now = Date.now();
      devices = devices.map((device) =>
        device.id === id ? { ...device, lastSeen: now } : device
      );
      if (now - seenSavedAt < SAVE_AFTER) return;
      seenSavedAt = now;
      save().catch(console.error);
    },
    remove: async (id: string) => {
      const device = devices.find((each) => each.id === id);
      if (!device) return;
      drop(id);
      try {
        await save();
      } catch (error) {
        // It would be back after a restart, so it has to stay on the list.
        devices = [...devices, device];
        throw error;
      }
    },
  };
};
