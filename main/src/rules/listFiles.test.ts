import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { runGit } from '../runGit';

import { listFiles } from './listFiles';

let root: string;

const write = (path: string, text = '') => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const makeRepo = async (folder: string) => {
  mkdirSync(join(root, folder), { recursive: true });
  await runGit(join(root, folder), 'init', '--quiet');
};
const commit = async (folder: string) => {
  const who = ['-c', 'user.name=a', '-c', 'user.email=a@example.com'];
  await runGit(join(root, folder), 'add', '.');
  await runGit(join(root, folder), ...who, 'commit', '--quiet', '-m', 'a');
};
const list = async (folder = '') =>
  (await listFiles(join(root, folder))).toSorted();

describe('listFiles', () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'office-files-'));
  });
  afterEach(() => rmSync(root, { recursive: true, maxRetries: 5 }));

  it('leaves out what git ignores, also in repositories inside', async () => {
    await makeRepo('');
    write('.gitignore', 'secret.txt\n/dist/\n');
    write('src/a.ts');
    write('src/é ü.ts');
    write('src/gone.ts');
    write('node_modules/x/index.js');
    await commit('');
    rmSync(join(root, 'src/gone.ts'));
    for (const file of ['src/new.ts', 'src/secret.txt', 'dist/a.js']) {
      write(file);
    }
    await makeRepo('packages/inner');
    write('packages/inner/.gitignore', '*.log\n');
    write('packages/inner/b.ts');
    write('packages/inner/b.log');
    write('packages/inner/node_modules/y.js');
    const files = [
      ...['.gitignore', 'src/a.ts', 'src/new.ts', 'src/é ü.ts'],
      ...['packages/inner/.gitignore', 'packages/inner/b.ts'],
    ];
    expect(await list()).toEqual(files.toSorted());
    expect(await list('src')).toEqual(['a.ts', 'new.ts', 'é ü.ts']);
    // The same once git keeps it as a module.
    await commit('packages/inner');
    await commit('');
    expect(await list()).toEqual(files.toSorted());
  });
  it('works without git, and finds the repositories inside', async () => {
    write('notes/a.md');
    write('node_modules/x.js');
    write('shop/node_modules/x.js');
    await makeRepo('shop');
    write('shop/.gitignore', 'dist\n');
    write('shop/dist/a.js');
    write('shop/a.ts');
    symlinkSync(join(root, 'notes'), join(root, 'link'), 'junction');
    expect(await list()).toEqual([
      'notes/a.md',
      'shop/.gitignore',
      'shop/a.ts',
    ]);
  });
  it('lists a project that sits in an ignored folder', async () => {
    await makeRepo('');
    write('.gitignore', 'own\n');
    write('own/a.ts');
    expect(await list('own')).toEqual(['a.ts']);
  });
});
