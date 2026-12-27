import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createDevices } from './createDevices';

describe('createDevices', () => {
  let root = '';
  let file = '';

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'office-devices-'));
    file = join(root, 'devices.json');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('knows a device by its key after a restart, and saves only the hash', async () => {
    const key = await (await createDevices(file)).add('Phone');
    expect(Buffer.from(key, 'base64url')).toHaveLength(32);
    const devices = await createDevices(file);
    const [device] = devices.list();
    expect(device).toMatchObject({ name: 'Phone', lastSeen: null });
    expect(device).not.toHaveProperty('hash');
    expect(devices.find(key)).toBe(device?.id);
    expect(devices.find(`${key}a`)).toBeUndefined();
    expect(devices.find('')).toBeUndefined();
    const saved = readFileSync(file, 'utf8');
    expect(saved).not.toContain(key);
    expect(saved).toContain(createHash('sha256').update(key).digest('hex'));
  });

  it('forgets a removed device at once, and after a restart', async () => {
    const devices = await createDevices(file);
    const key = await devices.add('Phone');
    const pad = await devices.add('Pad');
    const removed = devices.remove(devices.find(key) ?? '');
    expect(devices.find(key)).toBeUndefined();
    await removed;
    const later = await createDevices(file);
    expect(later.find(key)).toBeUndefined();
    expect(later.list()).toMatchObject([{ name: 'Pad' }]);
    expect(later.find(pad)).toBeDefined();
  });

  it('notes when a device was last here', async () => {
    const devices = await createDevices(file);
    const id = devices.find(await devices.add('Phone')) ?? '';
    devices.see(id);
    expect(devices.list()[0]?.lastSeen).toBeGreaterThan(0);
  });

  it('keeps a device on the list when its removal could not be saved', async () => {
    const devices = await createDevices(file);
    const id = devices.find(await devices.add('Phone')) ?? '';
    mkdirSync(`${file}.new`);
    await expect(devices.remove(id)).rejects.toThrow();
    expect(devices.list()).toMatchObject([{ id }]);
    await expect(devices.add('Pad')).rejects.toThrow();
    expect(devices.list()).toHaveLength(1);
  });
});
