import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createProjectFinder } from './createProjectFinder';

const looked = vi.hoisted(() => vi.fn());
vi.mock('node:fs/promises', async (load) => {
  const real = await load<typeof import('node:fs/promises')>();
  const access = (path: string) => {
    looked(path);
    return real.access(path);
  };
  return { ...real, access };
});

const findAll = async (...cwds: string[]) =>
  cwds.map(await createProjectFinder(cwds));

let folder: string;
let shop: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'office-finder-'));
  shop = join(folder, 'shop');
  mkdirSync(join(shop, '.git'), { recursive: true });
});
afterEach(() => rmSync(folder, { recursive: true }));

it('counts a subfolder for the project it is in', async () => {
  const found = await findAll(shop, join(shop, 'web', 'src'));
  expect(found).toEqual([shop, shop]);
});

it('counts the copy of a ticket for its project', async () => {
  const plain = join(folder, 'plain');
  const copy = join('.claude', 'worktrees', 'office-1', 'web');
  const found = await findAll(join(shop, copy), join(plain, copy));
  expect(found).toEqual([shop, plain]);
});

it('keeps a folder without git as it is, also when it is gone', async () => {
  const gone = join(folder, 'gone', 'src');
  expect(await findAll(gone)).toEqual([gone]);
});

it('sees one folder in two spellings', async () => {
  const found = await findAll('Q:\\Notes', 'q:\\notes');
  expect(found).toEqual(['Q:\\Notes', 'Q:\\Notes']);
});

it('counts a folder in Linux as its own project, without a look', async () => {
  const linux = '\\\\wsl.localhost\\x\\y';
  const copy = `${linux}\\.claude\\worktrees\\office-1`;
  looked.mockClear();
  const found = await findAll(linux, copy, `${linux}\\web`);
  expect(found).toEqual([linux, linux, `${linux}\\web`]);
  expect(looked).not.toHaveBeenCalled();
});
