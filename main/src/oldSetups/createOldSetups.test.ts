import { randomUUID } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createOldSetups } from './createOldSetups';

const GONE = 'This setup is no longer in the list.';
const DAMAGED =
  'The copy of this setup is damaged, so you cannot go back to it.';
const BACKEND = '.claude/agents/backend.md';
const RULE = '.claude/rules/api/server.md';
const SKILL = '.claude/skills/price-list/SKILL.md';
const LOCAL = '.claude/settings.local.json';
const FIRST = {
  'AGENTS.md': 'Rules',
  [BACKEND]: 'Backend\r\n',
  [RULE]: 'Server',
  '.claude/office.json': '{}',
  [LOCAL]: 'mine',
  '.claude/.setup-backup/old.md': 'backup',
  '.claude/skills/price-list/node_modules/a/index.js': 'package',
  'src/index.ts': 'code',
};

let root: string;
let project: string;
let data: string;
let old: ReturnType<typeof createOldSetups>;

const put = (path: string, text: string | Buffer) => {
  mkdirSync(dirname(join(project, path)), { recursive: true });
  writeFileSync(join(project, path), text);
};
const drop = (path: string) => rmSync(join(project, path));
const readAll = (folder = project) =>
  Object.fromEntries(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map(({ parentPath, name }) => join(parentPath, name))
      .sort()
      .map((file) => [file, readFileSync(file, 'latin1')])
  );
const listFile = () => join(data, 'old-setups/list.json');
const readList = () => JSON.parse(readFileSync(listFile(), 'utf8'));
const countCopies = () => readdirSync(join(data, 'old-setups')).length - 1;
const whys = async () => (await old.list(project)).map(({ why }) => why);
const newest = async () => (await old.list(project))[0]?.id ?? '';
const keepOne = async (name?: string) => {
  await old.keep(project, name);
  return newest();
};
/** One changed, one added, one deleted. */
const changeAll = () => {
  put(BACKEND, 'Other');
  put(SKILL, 'New');
  drop(RULE);
};

describe('createOldSetups', () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'office-setups-'));
    project = join(root, 'shop');
    data = join(root, 'data');
    mkdirSync(project);
    old = createOldSetups(data);
    for (const [path, text] of Object.entries(FIRST)) put(path, text);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    rmSync(root, { recursive: true, force: true });
  });

  it('keeps only the setup, byte for byte', async () => {
    const bytes = Buffer.from([0, 255, 13, 10]);
    put('.claude/hooks/a.bin', bytes);
    const copy = join(data, 'old-setups', await keepOne());
    const paths = Object.keys(readAll(copy)).map((file) =>
      file.slice(copy.length + 1).replaceAll('\\', '/')
    );
    expect(paths.toSorted()).toEqual(
      [
        ...['AGENTS.md', BACKEND, RULE],
        ...['.claude/office.json', '.claude/hooks/a.bin'],
      ].toSorted()
    );
    expect(readFileSync(join(copy, '.claude/hooks/a.bin'))).toEqual(bytes);
  });
  it('shows what differs, and goes back to exactly that', async () => {
    const id = await keepOne();
    const before = readAll();
    expect(await old.read(project, id)).toEqual([]);
    changeAll();
    const changed = readAll();
    expect(await old.read(project, id)).toEqual([
      { path: BACKEND, kind: 'changed', before: 'Other', after: 'Backend\n' },
      { path: RULE, kind: 'added', before: null, after: 'Server' },
      { path: SKILL, kind: 'removed', before: 'New', after: null },
    ]);
    await old.restore(project, id);
    expect(readAll()).toEqual(before);
    expect(await whys()).toEqual(['Before going back', 'Kept by you']);
    expect(readList().marks).toEqual([]);
    await old.restore(project, await newest());
    expect(readAll()).toEqual(changed);
  });
  it('does nothing when it is the same already', async () => {
    const id = await keepOne();
    const before = readAll(root);
    await old.restore(project, id);
    expect(readAll(root)).toEqual(before);
  });
  it('works in a project without a .claude folder', async () => {
    rmSync(join(project, '.claude'), { recursive: true });
    drop('AGENTS.md');
    const id = await keepOne();
    put(BACKEND, 'New');
    await old.restore(project, id);
    expect(existsSync(join(project, '.claude'))).toBe(false);
    expect(readFileSync(join(project, 'src/index.ts'), 'utf8')).toBe('code');
    await old.restore(project, await newest());
    expect(readFileSync(join(project, BACKEND), 'utf8')).toBe('New');
  });
  it('does not keep the same twice, but gives it the name', async () => {
    const id = await keepOne();
    put(BACKEND, 'Other');
    await keepOne();
    put(BACKEND, 'Backend\r\n');
    await old.keep(project, 'Good');
    expect(await old.list(project)).toHaveLength(2);
    expect((await old.list(project))[0]).toMatchObject({ id, name: 'Good' });
    await old.keepBefore(project, 'Before archiving Backend');
    expect((await old.list(project))[0]).toMatchObject({
      ...{ id, name: 'Good', why: 'Before archiving Backend' },
    });
    expect(countCopies()).toBe(2);
  });
  it('keeps ten without a name, and all with one', async () => {
    const named = await keepOne('Good');
    for (let nth = 1; nth <= 11; nth += 1) {
      put(BACKEND, `${nth}`);
      await old.keep(project);
    }
    const all = await old.list(project);
    expect(all).toHaveLength(11);
    expect(all.at(-1)?.id).toBe(named);
    expect(countCopies()).toBe(11);
    await expect(old.remove(project, all[0]?.id ?? '')).rejects.toThrow(
      'Only a setup with a name can be deleted.'
    );
    await old.remove(project, named);
    expect(await old.list(project)).toHaveLength(10);
    expect(countCopies()).toBe(10);
  });
  it('goes back to the tenth, which falls off while doing so', async () => {
    const id = await keepOne();
    const before = readAll();
    for (let nth = 1; nth <= 9; nth += 1) {
      put(BACKEND, `${nth}`);
      await old.keep(project);
    }
    put(BACKEND, 'Last');
    await old.restore(project, id);
    expect(readAll()).toEqual(before);
    await expect(old.read(project, id)).rejects.toThrow(GONE);
  });
  it('keeps one a day by itself, and never throws', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 9) });
    await old.keepDaily(project);
    put(BACKEND, 'Other');
    await old.keepDaily(project);
    expect(await whys()).toEqual(['First change of the day']);
    vi.setSystemTime(new Date(2027, 0, 2, 9));
    await old.keepBefore(project, 'Before archiving Backend');
    put(BACKEND, 'Third');
    await old.keepDaily(project);
    expect(await whys()).toHaveLength(2);
    vi.setSystemTime(new Date(2027, 0, 3, 9));
    const log = vi.spyOn(console, 'error').mockReturnValue();
    renameSync(join(data, 'old-setups'), join(data, 'away'));
    writeFileSync(join(data, 'old-setups'), 'in the way');
    await old.keepDaily(project);
    expect(log).toHaveBeenCalled();
    await expect(old.keepBefore(project, 'x')).rejects.toThrow(
      /^Nothing was changed, as/
    );
  });
  it('puts everything back when a file cannot be written', async () => {
    const id = await keepOne();
    changeAll();
    // By now the added skill is gone already.
    chmodSync(join(project, BACKEND), 0o444);
    const before = readAll();
    await expect(old.restore(project, id)).rejects.toThrow(
      /^Nothing was changed: /
    );
    expect(readAll()).toEqual(before);
    expect(readList().marks).toEqual([]);
    chmodSync(join(project, BACKEND), 0o666);
  });
  it('undoes a going back that the app was closed in', async () => {
    const id = await keepOne();
    changeAll();
    const before = readAll();
    const kept = await keepOne();
    const saved = readList();
    const mark = { project, id: kept, paths: [BACKEND, RULE, SKILL] };
    writeFileSync(listFile(), JSON.stringify({ ...saved, marks: [mark] }));
    drop(SKILL);
    put(BACKEND, 'Back');
    put(RULE, 'Server');
    // Not one of the marked ones, so it stays.
    put('CLAUDE.md', 'Later');
    old = createOldSetups(data);
    await old.recover();
    expect(readAll()).toEqual({
      ...before,
      [join(project, 'CLAUDE.md')]: 'Later',
    });
    expect(readList().marks).toEqual([]);
    expect(await old.read(project, id)).not.toEqual([]);
  });
  it('keeps newer work before it undoes an old going back', async () => {
    const id = await keepOne();
    const marks = [{ project, id, paths: [BACKEND] }];
    writeFileSync(listFile(), JSON.stringify({ ...readList(), marks }));
    put(BACKEND, 'Newer');
    await old.recover();
    expect(readAll()[join(project, BACKEND)]).toBe(FIRST[BACKEND]);
    expect(await whys()).toContain(
      'Before undoing a change that stopped halfway'
    );
    await old.restore(project, await newest());
    expect(readAll()[join(project, BACKEND)]).toBe('Newer');
  });

  it('leaves the mark when it cannot recover, or the project is gone', async () => {
    const id = await keepOne();
    const gone = join(root, 'gone');
    const marks = [
      { project: gone, id, paths: [BACKEND] },
      { project, id: randomUUID(), paths: [BACKEND] },
    ];
    writeFileSync(listFile(), JSON.stringify({ ...readList(), marks }));
    const log = vi.spyOn(console, 'error').mockReturnValue();
    await old.recover();
    expect(log).toHaveBeenCalledTimes(1);
    expect(existsSync(gone)).toBe(false);
    expect(readList().marks).toEqual(marks);
  });
  it('refuses a link or a folder in the way', async () => {
    const id = await keepOne();
    const rules = join(project, '.claude/rules');
    renameSync(rules, join(root, 'rules'));
    symlinkSync(join(root, 'rules'), rules, 'junction');
    put(BACKEND, 'Other');
    let before = readAll(root);
    await expect(old.restore(project, id)).rejects.toThrow(
      'Nothing was changed: .claude/rules is a link.'
    );
    expect(readAll(root)).toEqual(before);
    rmSync(rules);
    mkdirSync(join(project, RULE), { recursive: true });
    before = readAll(root);
    await expect(old.restore(project, id)).rejects.toThrow(
      `Nothing was changed: ${RULE} is not a file.`
    );
    expect(readAll(root)).toEqual(before);
  });
  it('never follows a link while keeping', async () => {
    const outside = join(root, 'outside');
    renameSync(join(project, '.claude'), outside);
    symlinkSync(outside, join(project, '.claude'), 'junction');
    const copy = join(data, 'old-setups', await keepOne());
    expect(Object.keys(readAll(copy))).toEqual([join(copy, 'AGENTS.md')]);
  });
  it('refuses a damaged copy, and keeps that setup whole again', async () => {
    const id = await keepOne('Good');
    rmSync(join(data, 'old-setups', id, BACKEND));
    put(RULE, 'Other');
    const before = readAll(root);
    await expect(old.restore(project, id)).rejects.toThrow(DAMAGED);
    expect(readAll(root)).toEqual(before);
    put(RULE, 'Server');
    const next = await keepOne();
    expect(next).not.toBe(id);
    expect(await old.list(project)).toHaveLength(1);
    expect((await old.list(project))[0]?.name).toBe('Good');
    expect(await old.read(project, next)).toEqual([]);
  });
  it('keeps the list of each project apart', async () => {
    const id = await keepOne('Good');
    const blog = join(root, 'blog');
    mkdirSync(blog);
    expect(await old.list(blog)).toEqual([]);
    for (const act of [old.read, old.restore, old.remove]) {
      await expect(act(blog, id)).rejects.toThrow(GONE);
      await expect(act(project, randomUUID())).rejects.toThrow(GONE);
    }
    expect(await old.list(project.toUpperCase())).toHaveLength(1);
  });
  it('says setup when it is too much', async () => {
    mkdirSync(join(project, '.claude/skills/big'), { recursive: true });
    for (let nth = 0; nth < 2001; nth += 1) {
      writeFileSync(join(project, '.claude/skills/big', `${nth}`), '');
    }
    await expect(old.keep(project)).rejects.toThrow(
      'This setup has more than 2000 files.'
    );
    expect(await old.list(project)).toEqual([]);
  }, 20_000);
});
