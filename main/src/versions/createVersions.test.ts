import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createVersions } from './createVersions';

describe('createVersions', () => {
  let folder: string;
  let versions: ReturnType<typeof createVersions>;
  const path = 'C:/shop/.claude/agents/tester.md';
  const other = 'C:/shop/.claude/agents/breaker.md';
  const read = async (of: string) =>
    (await versions.list(of)).map(({ text }) => text);

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'office-versions-'));
    versions = createVersions(folder);
  });
  afterEach(() => rmSync(folder, { recursive: true }));

  it('keeps the last 20, newest first, also after a restart', async () => {
    const texts = Array.from({ length: 23 }, (_, at) => `Text ${at}`);
    for (const text of texts) await versions.keep(path, text);
    versions = createVersions(folder);
    expect(await read(path.toUpperCase())).toEqual(texts.slice(3).reverse());
    expect(await read(other)).toEqual([]);
    const [first] = await versions.list(path);
    expect(first).toEqual({
      ...{ id: expect.any(String), at: expect.any(Number), text: 'Text 22' },
    });
  });
  it('follows a rename, also to where another agent was', async () => {
    await versions.keep(path, 'Mine');
    await versions.keep(other, 'Old');
    await versions.move(path, other);
    expect(await read(other)).toEqual(['Mine']);
    expect(await read(path)).toEqual([]);
    await versions.move(path, other);
    expect(await read(other)).toEqual([]);
  });
  it('keeps the texts of a removed agent, but not for the next', async () => {
    await versions.keep(path, 'Old');
    await versions.forget(path);
    expect(await read(path)).toEqual([]);
    await versions.keep(path, 'New');
    expect(await read(path)).toEqual(['New']);
    const saved = readdirSync(join(folder, 'agent-versions')).map((file) =>
      readFileSync(join(folder, 'agent-versions', file), 'utf8')
    );
    expect(saved).toHaveLength(2);
    expect(saved.join()).toContain('"Old"');
  });
  it('deletes the texts of one file only', async () => {
    await versions.keep(path, 'Mine');
    await versions.keep(other, 'Other');
    await versions.erase(path);
    await versions.erase(path);
    expect(await read(path)).toEqual([]);
    expect(await read(other)).toEqual(['Other']);
    expect(readdirSync(join(folder, 'agent-versions'))).toHaveLength(1);
    await versions.keep(path, 'New');
    expect(await read(path)).toEqual(['New']);
  });
});
