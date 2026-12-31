import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAgents } from '../agents/createAgents';
import { createOldSetups } from '../oldSetups/createOldSetups';
import { runGit } from '../runGit';

import { createSetupRepos } from './createSetupRepos';

/** Runs around each use of Git in a copy, to break it off. */
let around: (args: string[], run: () => Promise<Buffer>) => Promise<Buffer>;
vi.mock('../runGit', async (importOriginal) => {
  const real = await importOriginal<typeof import('../runGit')>();
  const readGitBytes: typeof real.readGitBytes = (...all) =>
    around(all[2], () => real.readGitBytes(...all));
  return { ...real, readGitBytes };
});

const HOUR = 60 * 60_000;
const OFFLINE = 'https://127.0.0.1:1/x';
const BACKEND = '.claude/agents/backend.md';
const RULE = '.claude/rules/api/server.md';
const SKILL = '.claude/skills/price-list';
const SETUP = {
  'AGENTS.md': 'Rules\n',
  [BACKEND]: 'Backend\n',
  [RULE]: 'Server\n',
  [`${SKILL}/SKILL.md`]: 'Prices\n',
};

let root: string;
let project: string;
let work: string;
let hub: string;
let data: string;
let url: string;
let repos: ReturnType<typeof createSetupRepos>;
let old: ReturnType<typeof createOldSetups>;
const readVisibility = vi.fn(async () => 'public' as const);

const put = (folder: string, files: Record<string, string | Buffer>) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
};
const drop = (folder: string, path: string) =>
  rmSync(join(folder, path), { recursive: true });
const git = (...args: string[]) => runGit(work, ...args);
/** Only what is in the index already. */
const save = async (branch: string) => {
  await git('commit', '--quiet', '--allow-empty', '-m', 'chore: work');
  await git('push', '--quiet', '--force', hub, `HEAD:refs/heads/${branch}`);
};
const push = async (
  files: Record<string, string | Buffer> = {},
  branch = 'main'
) => {
  put(work, files);
  await git('add', '-A');
  await save(branch);
};
const readAll = (folder: string) =>
  Object.fromEntries(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map(({ parentPath, name }) => join(parentPath, name))
      .map((file) => [file, readFileSync(file, 'latin1')])
  );
const linksFile = () => join(data, 'setup-links.json');
const readLinks = () =>
  existsSync(linksFile()) ? JSON.parse(readFileSync(linksFile(), 'utf8')) : {};
const listCopies = () => {
  const folder = join(data, 'setup-repos');
  return existsSync(folder) ? readdirSync(folder) : [];
};
const link = (branch = 'main', shared: string | null = null) =>
  repos.link(project, { url, branch, shared });
const states = async () =>
  Object.fromEntries(
    (await repos.read(project))?.parts.map(({ id, state }) => [id, state]) ?? []
  );
const checkStates = async () => {
  await repos.check(project, true);
  return states();
};
/** As if the repo cannot be reached any more. */
const goOffline = () =>
  writeFileSync(
    linksFile(),
    readFileSync(linksFile(), 'utf8').replaceAll(url, OFFLINE)
  );

describe('createSetupRepos', { timeout: 60_000 }, () => {
  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'office-repos-'));
    [project, work, hub, data] = ['shop', 'work', 'hub.git', 'data'].map(
      (name) => join(root, name)
    ) as [string, string, string, string];
    for (const folder of [project, work, hub]) mkdirSync(folder);
    url = pathToFileURL(hub).href;
    await runGit(hub, 'init', '--bare', '--quiet', '-b', 'main');
    await git('init', '--quiet', '-b', 'main');
    await git('config', 'user.name', 'Test');
    await git('config', 'user.email', 'test@example.com');
    await git('config', 'core.autocrlf', 'false');
    await git('config', 'core.ignorecase', 'false');
    await git('config', 'core.protectNTFS', 'false');
    readVisibility.mockClear();
    around = (_, run) => run();
    old = createOldSetups(data);
    repos = createSetupRepos({
      ...{ folder: data, github: { readVisibility }, allowFile: true },
      ...{ agents: createAgents(join(root, 'user')), oldSetups: old },
    });
    put(project, SETUP);
  });
  afterEach(() => {
    vi.useRealTimers();
    rmSync(root, { recursive: true, force: true });
  });

  it('looks at an empty repo, one with only code, and one with setups', async () => {
    const about = { url, visibility: 'unknown', branches: [] };
    expect(await repos.lookAt(url)).toMatchObject({ ...about, kind: 'empty' });
    await push({ 'src/index.ts': 'code' });
    expect(await repos.lookAt(url)).toEqual({
      ...{ ...about, kind: 'none', main: 'main' },
    });
    const deep = { '.claude/agents/more/a.md': 'Deep' };
    await push({ ...SETUP, ...deep }, 'setup/anna');
    expect(await repos.lookAt(url)).toEqual({
      ...{ ...about, kind: 'setups', main: 'main' },
      branches: [{ name: 'setup/anna', agents: 1 }],
    });
    expect(listCopies()).toEqual([]);
    expect(readVisibility).not.toHaveBeenCalled();
  });

  it('refuses a local address unless a test allows it', async () => {
    await push(SETUP);
    const strict = createSetupRepos({
      folder: data,
      github: { readVisibility },
      ...{ agents: createAgents(join(root, 'user')), oldSetups: old },
    });
    const place = { url, branch: 'main', shared: null };
    await expect(strict.lookAt(url)).rejects.toThrow('Use the https address');
    await expect(strict.link(project, place)).rejects.toThrow(
      'Use the https address'
    );
    expect(existsSync(data)).toBe(false);
  });

  it('tells who changed what since both were the same', async () => {
    await push(SETUP);
    await link();
    expect(await repos.read(project)).toMatchObject({
      ...{ url, branch: 'main', shared: null, visibility: 'unknown' },
      ...{ problem: '', isEmpty: false, parts: [] },
    });
    put(project, { [BACKEND]: 'Mine\n', [`${SKILL}/SKILL.md`]: 'Mine\n' });
    drop(project, 'AGENTS.md');
    drop(work, RULE);
    await push({
      ...{ [`${SKILL}/SKILL.md`]: 'Theirs\n', '.claude/hooks/a.js': 'a' },
      ...{ 'CLAUDE.md': 'Hi' },
    });
    await repos.check(project, true);
    const one = { here: true, there: true };
    const all = (await repos.read(project))?.parts ?? [];
    expect(all.map(({ risks }) => risks.length)).toEqual([0, 0, 0, 1, 0, 0]);
    expect(new Set(all.map(({ seen }) => seen)).size).toBe(6);
    expect(all.map(({ risks, seen, ...part }) => part)).toEqual([
      { id: BACKEND, kind: 'agent', name: 'backend', state: 'mine', ...one },
      {
        ...{ id: RULE, kind: 'rule', name: 'api/server.md', state: 'theirs' },
        ...{ here: true, there: false },
      },
      { id: SKILL, kind: 'skill', name: 'price-list', state: 'both', ...one },
      {
        ...{ id: '.claude/hooks', kind: 'hooks', name: 'hooks' },
        ...{ state: 'theirs', here: false, there: true },
      },
      {
        ...{ id: 'AGENTS.md', kind: 'agents', name: 'AGENTS.md' },
        ...{ state: 'mine', here: false, there: true },
      },
      {
        ...{ id: 'CLAUDE.md', kind: 'claude', name: 'CLAUDE.md' },
        ...{ state: 'theirs', here: false, there: true },
      },
    ]);
    expect(await repos.readItem(project, BACKEND)).toEqual({
      state: 'mine',
      changes: [
        {
          ...{ path: BACKEND, kind: 'changed' },
          ...{ before: 'Backend\n', after: 'Mine\n' },
        },
      ],
    });
    expect(await repos.readItem(project, RULE)).toEqual({
      state: 'theirs',
      changes: [
        { path: RULE, kind: 'removed', before: 'Server\n', after: null },
      ],
    });
    expect(await repos.readItem(project, SKILL)).toMatchObject({
      ...{ state: 'both', changes: [{ before: 'Mine\n', after: 'Theirs\n' }] },
    });
    expect(await repos.readItem(project, 'nothing')).toEqual({
      ...{ state: 'same', changes: [] },
    });
  });

  it('warns about a script next to the skills, new and changed', async () => {
    const script = '.claude/skills/shared.sh';
    const listRisks = async () =>
      (await repos.check(project, true))?.parts.map(({ id, risks }) => [
        ...[id, risks],
      ]);
    await push({ ...SETUP, [script]: 'echo a\n' });
    await link();
    expect(await listRisks()).toEqual([
      [script, ['It has new scripts that an agent can run: shared.sh.']],
    ]);
    put(project, { [script]: 'echo a\n' });
    expect(await listRisks()).toEqual([]);
    await push({ [script]: 'echo b\n' });
    expect(await listRisks()).toEqual([
      [script, ['It has changed scripts that an agent can run: shared.sh.']],
    ]);
  });

  it('knows less when they were never the same', async () => {
    drop(project, RULE);
    await push({ [RULE]: 'Server\n', 'AGENTS.md': 'Other\n' });
    await link();
    expect(await states()).toEqual({
      ...{ [BACKEND]: 'mine', [SKILL]: 'mine' },
      ...{ [RULE]: 'theirs', 'AGENTS.md': 'both' },
    });
  });

  it('forgets a part that is gone on both sides', async () => {
    await push(SETUP);
    await link();
    await repos.read(project);
    drop(project, RULE);
    drop(work, RULE);
    await push();
    expect(await checkStates()).toEqual({});
    put(project, { [RULE]: 'New\n' });
    await push({ [RULE]: 'Newer\n' });
    expect(await checkStates()).toEqual({ [RULE]: 'both' });
  });

  it('does not care about line ends, except in other files', async () => {
    await push({ ...SETUP, '.claude/hooks/a.bin': Buffer.from([0, 13, 10]) });
    put(project, {
      ...{ [BACKEND]: 'Backend\r\n', [`${SKILL}/a.md`]: 'New\r\n' },
      ...{ [`${SKILL}/SKILL.md`]: 'Prices\r\n' },
      '.claude/hooks/a.bin': Buffer.from([0, 10]),
    });
    await link();
    expect(await states()).toEqual({
      ...{ [SKILL]: 'both', '.claude/hooks': 'both' },
    });
    const { changes } = await repos.readItem(project, SKILL);
    expect(changes).toEqual([
      {
        ...{ path: `${SKILL}/a.md`, kind: 'removed' },
        ...{ before: 'New\n', after: null },
      },
    ]);
    // Remembered with one line end, and still known with the other.
    put(project, { [BACKEND]: 'Backend\n' });
    await push({ [BACKEND]: 'Theirs\n' });
    expect(await checkStates()).toMatchObject({ [BACKEND]: 'theirs' });
  });

  it('says that there is nothing yet, until the branch is there', async () => {
    await link('mine');
    const mine = Array.from({ length: 4 }, () => ({
      ...{ state: 'mine', here: true, there: false, risks: [] },
    }));
    expect(await repos.read(project)).toMatchObject({
      ...{ isEmpty: true, parts: mine, problem: '', commit: null },
    });
    await push({ 'src/index.ts': 'code' }, 'mine');
    expect(await repos.check(project, true)).toMatchObject({
      ...{ isEmpty: true, parts: mine, problem: '' },
      commit: await git('rev-parse', 'HEAD'),
    });
    await push(SETUP, 'mine');
    expect(await repos.check(project, true)).toMatchObject({
      ...{ isEmpty: false, parts: [], problem: '' },
    });
  });

  it('keeps what it knew when the branch is gone', async () => {
    await push({ 'a.ts': 'code' });
    await push({ ...SETUP, 'AGENTS.md': 'Other\n' }, 'mine');
    await link('mine');
    await runGit(hub, 'update-ref', '-d', 'refs/heads/mine');
    const gone =
      'The branch mine is gone from this repo. Choose another branch.';
    expect(await repos.check(project, true)).toMatchObject({
      ...{ problem: gone, isEmpty: false, parts: [{ id: 'AGENTS.md' }] },
    });
    await expect(link('mine', 'main')).rejects.toThrow(gone);
    await link();
    expect(await repos.read(project)).toMatchObject({
      ...{ branch: 'main', problem: '' },
    });
  });

  it('keeps what it knew without internet, and says so', async () => {
    await push({ ...SETUP, 'AGENTS.md': 'Other\n' });
    await link();
    const before = await repos.read(project);
    goOffline();
    const after = await repos.check(project, true);
    expect(after).toEqual({
      ...{ ...before, url: OFFLINE },
      problem:
        'This repo could not be reached, so this is how it was last time.',
    });
    expect(await repos.read(project)).toEqual(after);
  });

  it('saves nothing when linking fails, and the older link stays', async () => {
    const place = { url: OFFLINE, branch: 'main', shared: null };
    await expect(repos.link(project, place)).rejects.toThrow('online?');
    await expect(repos.lookAt(OFFLINE)).rejects.toThrow('online?');
    expect([readLinks(), listCopies()]).toEqual([{}, []]);
    await push(SETUP);
    await link();
    const before = [readLinks(), listCopies()];
    await expect(repos.link(project, place)).rejects.toThrow('online?');
    await expect(link('a b')).rejects.toThrow(
      'A branch cannot have the name a b.'
    );
    await expect(link('main', '--x..y')).rejects.toThrow('cannot have');
    await expect(link('main', 'main')).rejects.toThrow('another shared');
    expect([readLinks(), listCopies()]).toEqual(before);
  });

  it('goes online once an hour, or when asked', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_000 * HOUR });
    await push(SETUP);
    await link();
    await repos.read(project);
    await push({ [BACKEND]: 'Theirs\n' });
    vi.setSystemTime(1_001 * HOUR - 1);
    expect((await repos.check(project))?.parts).toEqual([]);
    expect((await repos.check(project, true))?.parts).toHaveLength(1);
    await push({ [RULE]: 'Theirs\n' });
    expect((await repos.check(project))?.parts).toHaveLength(1);
    vi.setSystemTime(1_002 * HOUR);
    expect(await repos.check(project)).toMatchObject({
      ...{ lookedAt: 1_002 * HOUR, parts: [{}, {}] },
    });
  });

  it('counts a failed check for the hour as well', async () => {
    await push(SETUP);
    await link();
    goOffline();
    await repos.check(project, true);
    writeFileSync(
      linksFile(),
      readFileSync(linksFile(), 'utf8').replaceAll(OFFLINE, url)
    );
    expect((await repos.check(project))?.problem).not.toBe('');
    expect((await repos.check(project, true))?.problem).toBe('');
  });

  it('remembers more with another shared branch than with another branch', async () => {
    await push(SETUP);
    await push(SETUP, 'other');
    await link();
    await repos.read(project);
    const [copy] = listCopies();
    put(project, { [BACKEND]: 'Mine\n' });
    await link('main', 'team');
    expect(listCopies()).toEqual([copy]);
    expect((await repos.read(project))?.shared).toBe('team');
    expect(await states()).toEqual({ [BACKEND]: 'mine' });
    await link('other');
    expect(listCopies()).toHaveLength(1);
    expect(listCopies()).not.toEqual([copy]);
    expect(await states()).toEqual({ [BACKEND]: 'both' });
  });

  it('changes no file in the project or repo, nor another link', async () => {
    const blog = join(root, 'blog');
    put(blog, { 'AGENTS.md': 'Blog\n' });
    await push(SETUP);
    const places = [project, blog, hub];
    const before = places.map(readAll);
    await repos.link(blog, { url, branch: 'main', shared: null });
    await repos.read(blog);
    const other = readLinks();
    await link();
    await repos.check(project, true);
    await link('new');
    expect(listCopies()).toHaveLength(1);
    await link();
    expect(listCopies()).toHaveLength(2);
    await repos.unlink(project);
    expect(await repos.read(project)).toBeNull();
    expect(await repos.check(project, true)).toBeNull();
    expect(readLinks()).toEqual(other);
    expect(listCopies()).toHaveLength(1);
    expect(places.map(readAll)).toEqual(before);
  });

  it('has one copy after a check, and none when the link went away', async () => {
    await push(SETUP);
    await link();
    await push({ [BACKEND]: 'Theirs\n' });
    await repos.check(project, true);
    expect(listCopies()).toHaveLength(1);
    await push({ [BACKEND]: 'Newer\n' });
    const checking = repos.check(project, true);
    await repos.unlink(project);
    expect(await checking).toBeNull();
    expect([readLinks(), listCopies()]).toEqual([{}, []]);
  });

  it('makes a damaged copy again', async () => {
    await push({ ...SETUP, 'AGENTS.md': 'Other\n' });
    await link();
    const [copy = ''] = listCopies();
    rmSync(join(data, 'setup-repos', copy), { recursive: true, force: true });
    expect(await repos.read(project)).toMatchObject({
      ...{ parts: [], isEmpty: false },
      problem: expect.stringContaining('Press "Check now"'),
    });
    await expect(repos.readItem(project, 'AGENTS.md')).rejects.toThrow(
      'Press "Check now"'
    );
    expect(await repos.check(project, true)).toMatchObject({
      ...{ parts: [{ id: 'AGENTS.md' }], problem: '' },
    });
    expect(listCopies()).toHaveLength(1);
  });

  it.each([
    ['120000', `${SKILL}/b`, `This setup has a link in it: ${SKILL}/b.`],
    ['120000', '.claude/hooks', 'This setup has a link in it: .claude/hooks.'],
    ['160000', `${SKILL}/b`, `This setup has another repo in it: ${SKILL}/b.`],
    [
      '100644',
      '.claude/rules/con.md',
      'This setup has a file with an unsafe name: .claude/rules/con.md.',
    ],
    [
      '100644',
      '.claude/agents/Backend.md',
      'Windows cannot keep both .claude/agents/Backend.md and .claude/agents/backend.md, so this setup cannot be used.',
    ],
  ])('refuses %s %s in a branch', async (mode, path, reason) => {
    await push(SETUP);
    const sha = await git(
      'rev-parse',
      `HEAD${mode === '160000' ? '' : ':AGENTS.md'}`
    );
    const info = `${mode},${sha},${path}`;
    await git('update-index', '--add', '--cacheinfo', info);
    await save('bad');
    await expect(link('bad')).rejects.toThrow(reason);
    expect([readLinks(), listCopies()]).toEqual([{}, []]);
    // Later, the last good one stays.
    await link();
    await save('main');
    expect(await repos.check(project, true)).toMatchObject({
      ...{ problem: reason, parts: [] },
    });
    expect(listCopies()).toHaveLength(1);
  });

  it('skips packages, and anything outside the setup', async () => {
    await push({
      ...SETUP,
      ...{ [`${SKILL}/node_modules/a/x.js`]: 'package' },
      ...{ '.claude/settings.local.json': '{}', 'src/a.ts': 'code' },
    });
    await link();
    expect(await states()).toEqual({});
  });

  it('lets through that the project is over the limits', async () => {
    await push(SETUP);
    await link();
    const many = Array.from({ length: 2001 }, (_, nth) => [
      ...[`${SKILL}/${nth}`, ''],
    ]);
    put(project, Object.fromEntries(many));
    await expect(repos.read(project)).rejects.toThrow('more than 2000 files');
  });

  describe('sending and taking over', () => {
    const TESTER = '.claude/agents/tester.md';
    const FLOW = '.claude/office.json';
    const CHANGED = /^Something changed since you looked/;
    const MOVED = /^The branch got something new/;
    const agent = (name: string) => `---\nname: ${name}\n---\nWork.\n`;
    const flow = (name: string) => {
      const id = `doing/${name}`;
      const wire = { when: 'done', ask: false, most: 3 };
      const route = {
        ...{ id: 'feature', name: 'Feature', about: '' },
        blocks: [{ step: 'doing', agent: name }],
        wires: [
          { ...wire, from: 'start', to: id },
          { ...wire, from: id, to: 'done' },
        ],
      };
      return JSON.stringify({
        steps: [{ id: 'doing', name: 'Doing', kind: 'build' }],
        ...{ routes: [route], mascots: {}, mostRuns: 10 },
        ...{ mostTokens: 1_000_000, atOnce: 2, pauseAt: 80, bring: [] },
      });
    };
    const BOTH = {
      ...{ 'AGENTS.md': 'Rules\n', [BACKEND]: agent('backend') },
      ...{ [RULE]: 'Server\n', [`${SKILL}/SKILL.md`]: 'Prices\n' },
    };
    const readFile = (path: string) =>
      readFileSync(join(project, path), 'latin1');
    const inHub = (...args: string[]) => runGit(hub, ...args);
    const readHub = (path: string, branch = 'main') =>
      inHub('show', `${branch}:${path}`);
    const listHub = async (branch = 'main') =>
      (await inHub('ls-tree', '-r', '--name-only', branch)).split('\n').sort();
    const readRefs = () => inHub('for-each-ref');
    const look = async () => {
      const repo = await repos.read(project);
      if (!repo) throw new Error('No link.');
      return repo;
    };
    const send = async (
      ids: string[],
      more: Partial<Parameters<typeof repos.send>[1]> = {}
    ) => {
      const { commit, mine } = await look();
      const wish = { ids, alsoTake: [], message: 'chore: setup', commit, mine };
      return repos.send(project, { ...wish, agreed: true, ...more });
    };
    const take = async (ids: string[], more = {}) => {
      const { commit, mine } = await look();
      const seen = { commit: commit ?? '', mine };
      return repos.take(project, { ids, ...seen, ...more });
    };
    const readEverything = async () => [
      ...[readAll(project), await readRefs(), readLinks()],
      ...[listCopies(), await old.list(project)],
    ];
    const refuseAll = () =>
      writeFileSync(join(hub, 'hooks/pre-receive'), '#!/bin/sh\nexit 1\n');
    const changeLinks = (change: (link: Record<string, unknown>) => void) => {
      const links = readLinks();
      Object.values<Record<string, unknown>>(links).forEach(change);
      writeFileSync(linksFile(), JSON.stringify(links));
    };

    beforeEach(async () => {
      const config = join(root, 'gitconfig');
      vi.stubEnv('GIT_CONFIG_GLOBAL', config);
      vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
      // All of these would change what is sent, or run something.
      const hooks = join(root, 'hooks').replaceAll('\\', '/');
      mkdirSync(hooks);
      for (const name of ['pre-push', 'reference-transaction']) {
        const mark = `#!/bin/sh\necho ran > "${hooks}/ran"\nexit 1\n`;
        writeFileSync(join(hooks, name), mark);
      }
      writeFileSync(
        config,
        [
          ...['[user]', 'name = Änna', 'email = anna@example.com'],
          ...['[core]', `hooksPath = ${hooks}`, 'autocrlf = true'],
          ...['[commit]', 'gpgsign = true', '[push]', 'followTags = true'],
          ...['gpgSign = if-asked', '[i18n]', 'commitEncoding = ISO-8859-1'],
        ].join('\n')
      );
      rmSync(project, { recursive: true });
      put(project, BOTH);
      // These two stand for the repo and for somebody else.
      const own = join(hub, 'hooks');
      mkdirSync(own, { recursive: true });
      await runGit(hub, 'config', 'core.hooksPath', own);
      await git('config', 'core.hooksPath', join(work, '.git/hooks'));
      await git('config', 'commit.gpgsign', 'false');
      await git('config', 'push.gpgSign', 'false');
    });
    afterEach(() => {
      const hasRun = existsSync(join(root, 'hooks/ran'));
      vi.unstubAllEnvs();
      expect(hasRun).toBe(false);
    });

    it('sends the first setup to an empty repo, in one commit', async () => {
      await link('setup/anna');
      const { parts, commit, mustAgree } = await look();
      expect([commit, mustAgree, parts.length]).toEqual([null, true, 4]);
      put(project, {
        ...{ [BACKEND]: agent('backend').replaceAll('\n', '\r\n') },
        ...{ [`${SKILL}/a.bin`]: Buffer.from([0, 13, 10, 255]) },
        ...{ 'src/a.ts': 'code' },
      });
      const reply = await send([BACKEND, SKILL], { message: 'feat: Ünser' });
      const sent = await inHub('rev-parse', 'setup/anna');
      expect(reply).toEqual({ sent: true, commit: sent });
      expect(await listHub('setup/anna')).toEqual(
        [BACKEND, `${SKILL}/SKILL.md`, `${SKILL}/a.bin`].sort()
      );
      const said = await inHub('cat-file', 'commit', 'setup/anna');
      expect(said).not.toMatch(/^parent|debrief|claude|gpgsig|encoding/im);
      expect(said).toMatch(/^author Änna <anna@example.com> /m);
      expect(said).toMatch(/^committer Änna <anna@example.com> /m);
      expect(said).toMatch(/\n\nfeat: Ünser$/);
      expect(await readHub(BACKEND, 'setup/anna')).toBe(
        agent('backend').trimEnd()
      );
      const size = ['cat-file', '-s', `setup/anna:${SKILL}/a.bin`];
      expect(await inHub(...size)).toBe('4');
      const left = { [RULE]: 'mine', 'AGENTS.md': 'mine' };
      expect(await states()).toEqual(left);
      expect(await look()).toMatchObject({
        ...{ commit: sent, mustAgree: false, isEmpty: false },
      });
      const [copy = '', ...others] = listCopies();
      expect(others).toEqual([]);
      const inside = readdirSync(join(data, 'setup-repos', copy));
      expect(inside.filter((one) => one.startsWith('index'))).toEqual([]);
      expect(await checkStates()).toEqual(left);
    });

    it('leaves all other files, their mode and the history alone', async () => {
      const run = `${SKILL}/run.sh`;
      await push({ ...BOTH, 'src/a.ts': 'code\r\n', 'run.sh': 'run' });
      put(work, { [run]: 'run\n', [`${SKILL}/b.md`]: 'Same\r\n' });
      await git('add', '-A');
      await git('update-index', '--chmod=+x', run, 'run.sh');
      // Windows cannot have a file with this name.
      const sha = await git('rev-parse', 'HEAD:src/a.ts');
      const odd = `100644,${sha},src/a\\b.ts`;
      await git('update-index', '--add', '--cacheinfo', odd);
      await save('main');
      await link();
      const parent = (await look()).commit;
      put(project, {
        ...{ [run]: 'other\r\n', [`${SKILL}/b.md`]: 'Same\n' },
        ...{ [`${SKILL}/new.md`]: 'New\r\n' },
      });
      const listOthers = async () =>
        (await inHub('ls-tree', '-r', 'main'))
          .split('\n')
          .filter((line) => !line.includes(SKILL));
      const before = await listOthers();
      expect(await send([SKILL])).toMatchObject({ sent: true });
      expect(await inHub('rev-parse', 'main~1')).toBe(parent);
      const changed = await inHub('diff', '--name-status', 'main~1', 'main');
      expect(changed.split('\n')).toEqual([
        ...[`A\t${SKILL}/new.md`, `M\t${run}`],
      ]);
      expect(await inHub('ls-tree', 'main', run)).toMatch(/^100755 /);
      expect(await readHub(run)).toBe('other');
      expect(await listOthers()).toEqual(before);
    });

    it('sends nothing when the branch moved or your files changed', async () => {
      await push(BOTH);
      await link();
      put(project, { [RULE]: 'Mine\n' });
      const { mine } = await look();
      put(project, { 'AGENTS.md': 'Later\n' });
      const first = await readRefs();
      const changed = { sent: false, why: expect.stringMatching(CHANGED) };
      expect(await send([RULE], { mine })).toEqual(changed);
      expect(await send([RULE], { commit: null })).toEqual(changed);
      expect(await send([RULE, BACKEND])).toEqual(changed);
      expect(await send([RULE], { alsoTake: ['AGENTS.md'] })).toEqual(changed);
      expect(await send([RULE], { alsoTake: [RULE] })).toEqual(changed);
      expect(await readRefs()).toBe(first);
      await push({ 'src/a.ts': 'code' });
      const before = await readEverything();
      const moved = { sent: false, why: expect.stringMatching(MOVED) };
      expect(await send([RULE])).toEqual(moved);
      expect(await readEverything()).toEqual(before);
      await repos.check(project, true);
      await inHub('update-ref', '-d', 'refs/heads/main');
      expect(await send([RULE])).toEqual(moved);
      expect(await readRefs()).toBe('');
    });

    it('sends nothing when the branch moves during the push', async () => {
      await push(BOTH);
      await link();
      put(project, { [RULE]: 'Mine\n' });
      await repos.read(project);
      const links = readLinks();
      around = async (args, run) => {
        if (args.includes('push')) await push({ 'src/a.ts': 'code' });
        return run();
      };
      expect(await send([RULE])).toEqual({
        ...{ sent: false, why: expect.stringMatching(MOVED) },
      });
      expect(await listHub()).toContain('src/a.ts');
      expect(await readHub(RULE)).toBe('Server');
      expect(readLinks()).toEqual(links);
    });

    it('looks first when a push breaks off', async () => {
      await push(BOTH);
      await link();
      put(project, { [RULE]: 'Mine\n' });
      await repos.read(project);
      const before = [readLinks(), await readRefs()];
      const breakOff = async () => {
        throw new Error('fatal: the remote end hung up unexpectedly');
      };
      around = (args, run) => (args.includes('push') ? breakOff() : run());
      await expect(send([RULE])).rejects.toThrow(
        'Nothing was sent. Git could not send to this repo: the remote end hung up unexpectedly'
      );
      let isPushed = false;
      around = (args, run) => {
        isPushed ||= args.includes('push');
        return isPushed ? breakOff() : run();
      };
      await expect(send([RULE])).rejects.toThrow('could not see if it arrived');
      expect([readLinks(), await readRefs()]).toEqual(before);
      around = async (args, run) => {
        const said = await run();
        return args.includes('push') ? breakOff() : said;
      };
      const reply = await send([RULE]);
      const commit = await inHub('rev-parse', 'main');
      expect(reply).toEqual({ sent: true, commit });
      expect(await states()).toEqual({});
    });

    it('says why the repo refused it, and drops a first copy', async () => {
      await link('mine');
      refuseAll();
      const before = await readEverything();
      await expect(send([RULE])).rejects.toThrow(
        'Nothing was sent. The repo refused it: pre-receive hook declined.'
      );
      expect(await readEverything()).toEqual(before);
      around = async (args, run) => {
        if (!args.includes('push')) return run();
        throw new Error(
          "remote: Permission to a/b.git denied to anna.\nfatal: unable to access 'https://a.com/b/': The requested URL returned error: 403"
        );
      };
      await expect(send([RULE])).rejects.toThrow('You may not write');
      expect(await readEverything()).toEqual(before);
    });

    it('sends nothing before you agree, or without a Git name', async () => {
      await link('mine');
      const before = await readEverything();
      expect(await send([RULE], { agreed: undefined })).toMatchObject({
        ...{ sent: false, why: expect.stringContaining('Agree to that') },
      });
      vi.stubEnv('GIT_CONFIG_GLOBAL', join(root, 'none'));
      await expect(send([RULE])).rejects.toThrow('git config --global');
      expect(await readEverything()).toEqual(before);
      await runGit(project, 'init', '--quiet');
      await runGit(project, 'config', 'user.name', 'Only here');
      await runGit(project, 'config', 'user.email', 'here@example.com');
      expect(await send([RULE])).toMatchObject({ sent: true });
      const show = ['log', '-1', '--format=%an %ce', 'mine'];
      expect(await inHub(...show)).toBe('Only here here@example.com');
      await link('other');
      expect((await look()).mustAgree).toBe(false);
      changeLinks((one) => {
        one.url = OFFLINE;
      });
      await link('other');
      expect((await look()).mustAgree).toBe(true);
    });

    it('does not have to ask for a private repo, also with an old link', async () => {
      await push(BOTH);
      await link();
      changeLinks((one) => {
        delete one.agreed;
        one.visibility = 'private';
      });
      expect((await look()).mustAgree).toBe(false);
      put(project, { [RULE]: 'Mine\n' });
      const reply = await send([RULE], { agreed: undefined });
      expect(reply).toMatchObject({ sent: true });
    });

    it('does not bring back a link that you removed during the push', async () => {
      await link('mine');
      around = async (args, run) => {
        if (args.includes('push')) await repos.unlink(project);
        return run();
      };
      expect(await send([RULE])).toMatchObject({ sent: true });
      expect([readLinks(), listCopies()]).toEqual([{}, []]);
      expect(await listHub('mine')).toEqual([RULE]);
    });

    it('sends and takes over a deleted part', async () => {
      await push({ ...BOTH, 'src/a.ts': 'code' });
      await link();
      await repos.read(project);
      drop(project, RULE);
      drop(work, SKILL);
      await push();
      await repos.check(project, true);
      const reply = await send([RULE], { alsoTake: [SKILL] });
      if (!reply.sent) throw new Error(reply.why);
      expect(await listHub()).toEqual(
        ['AGENTS.md', BACKEND, 'src/a.ts'].sort()
      );
      expect(existsSync(join(project, SKILL))).toBe(true);
      await take([SKILL], { commit: reply.commit });
      expect(existsSync(join(project, SKILL))).toBe(false);
      const [saved] = Object.values<{ hashes: object }>(readLinks());
      expect(Object.keys(saved?.hashes ?? {}).sort()).toEqual(
        ['AGENTS.md', BACKEND].sort()
      );
      expect(await states()).toEqual({});
    });

    it('takes over with the line ends of here, and can go back', async () => {
      const bytes = Buffer.from([0, 13, 10]);
      const extra = `${SKILL}/a.md`;
      put(project, {
        ...{ [RULE]: 'Server\r\nTwo\r\n', [extra]: 'Same\r\n' },
        [`${SKILL}/a.bin`]: Buffer.from([0, 10]),
      });
      await push({
        ...{ ...BOTH, [RULE]: 'Theirs\nTwo\n', [extra]: 'Same\n' },
        ...{ [`${SKILL}/a.bin`]: bytes, [`${SKILL}/new.md`]: 'New\r\n' },
        ...{ 'AGENTS.md': 'Not chosen\n' },
      });
      await link();
      const before = readAll(project);
      await take([RULE, SKILL]);
      expect(readFile(RULE)).toBe('Theirs\r\nTwo\r\n');
      expect(readFile(extra)).toBe('Same\r\n');
      expect(readFile(`${SKILL}/new.md`)).toBe('New\r\n');
      expect(readFile(`${SKILL}/a.bin`)).toBe(bytes.toString('latin1'));
      expect(await states()).toEqual({ 'AGENTS.md': 'both' });
      const [kept] = await old.list(project);
      expect(kept?.why).toBe('Before taking over changes');
      await old.restore(project, kept?.id ?? '');
      expect(readAll(project)).toEqual(before);
    });

    it('takes over nothing when something changed', async () => {
      await push({ ...BOTH, [RULE]: 'Theirs\n' });
      await link();
      const { mine } = await look();
      put(project, { 'AGENTS.md': 'Later\n' });
      await repos.read(project);
      const before = await readEverything();
      const commit = 'a'.repeat(40);
      await expect(take([RULE], { mine })).rejects.toThrow(CHANGED);
      await expect(take([RULE], { commit })).rejects.toThrow(CHANGED);
      await expect(take([RULE, BACKEND])).rejects.toThrow(CHANGED);
      expect(await readEverything()).toEqual(before);
    });

    it('puts the old setup back when the app closed halfway', async () => {
      await push({ ...BOTH, [RULE]: 'Theirs\n', 'AGENTS.md': 'Theirs\n' });
      await link();
      const before = readAll(project);
      await take([RULE, 'AGENTS.md']);
      // As it is on the disk between the first file and the last one.
      const list = join(data, 'old-setups/list.json');
      const saved = JSON.parse(readFileSync(list, 'utf8'));
      const paths = ['AGENTS.md', RULE];
      const marks = [{ project, id: saved.setups[0].id, paths }];
      writeFileSync(list, JSON.stringify({ ...saved, marks }));
      put(project, { 'AGENTS.md': 'Rules\n' });
      await createOldSetups(data).recover();
      expect(readAll(project)).toEqual(before);
    });

    it('refuses a workflow with an agent that is not there', async () => {
      const why = /Feature has a step for the agent tester/;
      await push({ ...BOTH, [FLOW]: flow('tester') });
      await link();
      put(project, { [RULE]: 'Mine\n' });
      await repos.read(project);
      let before = await readEverything();
      await expect(take([FLOW])).rejects.toThrow(why);
      expect(await send([RULE], { alsoTake: [FLOW] })).toMatchObject({
        ...{ sent: false, why: expect.stringMatching(why) },
      });
      expect(await readEverything()).toEqual(before);
      // One of your own is there in every project.
      put(root, { 'user/agents/tester.md': agent('tester') });
      await take([FLOW]);
      expect(readFile(FLOW)).toBe(flow('tester'));
      const BUILDER = '.claude/agents/builder.md';
      put(project, { [FLOW]: flow('builder'), [BUILDER]: agent('builder') });
      await repos.read(project);
      before = await readEverything();
      expect(await send([FLOW])).toMatchObject({
        ...{ sent: false, why: expect.stringMatching(/the agent builder/) },
      });
      expect(await readEverything()).toEqual(before);
      expect(await send([FLOW, BUILDER])).toMatchObject({ sent: true });
    });

    it('starts a branch from another one, without touching a file', async () => {
      await push({ 'src/a.ts': 'code' });
      await push({ ...BOTH, [TESTER]: agent('tester') });
      const files = readAll(project);
      const place = { url, name: 'anna', from: 'main', shared: 'main' };
      const start = (more: object) =>
        repos.startBranch(project, { ...place, ...more });
      await start({});
      const commit = await inHub('rev-parse', 'main');
      expect(await inHub('rev-parse', 'anna')).toBe(commit);
      expect(await look()).toMatchObject({ branch: 'anna', shared: 'main' });
      expect(await states()).toEqual({ [TESTER]: 'theirs' });
      expect(listCopies()).toHaveLength(1);
      expect(readAll(project)).toEqual(files);
      const before = await readEverything();
      await expect(start({})).rejects.toThrow('already a branch called anna');
      await expect(start({ name: 'b', from: 'gone' })).rejects.toThrow('gone');
      await expect(start({ name: 'main' })).rejects.toThrow('another shared');
      await expect(start({ name: 'a b' })).rejects.toThrow('cannot have');
      refuseAll();
      await expect(start({ name: 'b' })).rejects.toThrow('refused it');
      expect(await readEverything()).toEqual(before);
      rmSync(join(hub, 'hooks/pre-receive'));
      let looks = 0;
      around = async (args, run) => {
        looks += args.includes('ls-remote') ? 1 : 0;
        if (looks > 1) throw new Error('fatal: gone');
        return run();
      };
      await expect(start({ name: 'b' })).rejects.toThrow(
        'The branch b is made, but it could not be linked.'
      );
      expect((await look()).branch).toBe('anna');
    });

    it('does not replace a file that Debrief does not see', async () => {
      await push({ ...BOTH, 'CLAUDE.md/a.md': 'Odd' });
      await link();
      put(project, { 'CLAUDE.md': 'Hi\n' });
      await repos.read(project);
      const before = await readEverything();
      await expect(send(['CLAUDE.md'])).rejects.toThrow(
        'Nothing was sent: CLAUDE.md/a.md in the repo is in the way.'
      );
      expect(await readEverything()).toEqual(before);
    });

    describe('combining the shared branch with yours', () => {
      const HOOK = '.claude/hooks/a.js';
      const LINES = 'one\ntwo\nthree\nfour\nfive\nsix\nseven\n';
      const START = {
        ...{ ...BOTH, [RULE]: LINES, 'AGENTS.md': LINES },
        ...{ 'README.md': 'Read\n', 'src/a.ts': 'code\n' },
      };
      const edit = (...changes: [string, string][]) =>
        changes.reduce((text, [from, to]) => text.replace(from, to), LINES);
      const readNews = async () => {
        const news = await repos.readShared(project);
        if (!news) throw new Error('No news.');
        return news;
      };
      const checkNews = async () => {
        const repo = await repos.check(project, true);
        expect(repo).toMatchObject({ problem: '', sharedProblem: '' });
        return repo?.news;
      };
      /** Somebody else changes this branch. */
      const change = async (
        branch: string,
        files: Record<string, string | Buffer>,
        gone: string[] = []
      ) => {
        await git('fetch', '--quiet', hub, branch);
        await git('checkout', '--quiet', '--force', '--detach', 'FETCH_HEAD');
        for (const path of gone) drop(work, path);
        await push(files, branch);
      };
      const bring = async (
        choices: Record<string, 'bring' | 'keep'>,
        more: Partial<Parameters<typeof repos.bring>[1]> = {}
      ) => {
        const { commit, sharedCommit } = await readNews();
        const wish = { choices, message: 'chore: combine', commit };
        const all = { ...wish, sharedCommit, agreed: true, ...more };
        return repos.bring(project, all);
      };
      const inCopy = (...args: string[]) =>
        runGit(join(data, 'setup-repos', listCopies()[0] ?? ''), ...args);

      beforeEach(async () => {
        await inHub('config', 'uploadpack.allowFilter', 'true');
        // Else reading would download what is missing.
        vi.stubEnv('GIT_NO_LAZY_FETCH', '1');
        // None of these may change what comes out.
        const attributes = join(root, 'attributes');
        writeFileSync(attributes, '* merge=mine\n');
        const config = join(root, 'gitconfig');
        writeFileSync(
          config,
          [
            ...[readFileSync(config, 'utf8'), '[core]'],
            `attributesFile = ${attributes.replaceAll('\\', '/')}`,
            ...['[merge]', 'default = union', 'conflictStyle = zdiff3'],
            ...['[merge "mine"]', 'driver = true'],
          ].join('\n')
        );
        await push(START);
        await push({}, 'mine');
        put(project, { [RULE]: LINES, 'AGENTS.md': LINES });
      });

      it('combines other lines, and uses the shared ones where both changed', async () => {
        const yours = {
          [RULE]: edit(['one', 'ONE']),
          'AGENTS.md': edit(['one', 'mine'], ['seven', 'SEVEN']),
        };
        put(project, yours);
        await change('mine', {
          ...yours,
          ...{ 'README.md': 'Mine\n', 'src/a.ts': 'mine\n' },
        });
        await change('main', {
          [RULE]: edit(['seven', 'SEVEN']),
          'AGENTS.md': edit(['one', 'shared']),
          ...{ 'README.md': 'Shared\n', 'src/a.ts': 'shared\n' },
        });
        await link('mine', 'main');
        const files = readAll(project);
        const main = await inHub('rev-parse', 'main');
        const mine = await inHub('rev-parse', 'mine');
        expect(await look()).toMatchObject({ news: 2, sharedProblem: '' });
        const rule = edit(['one', 'ONE'], ['seven', 'SEVEN']);
        const agents = edit(['one', 'shared'], ['seven', 'SEVEN']);
        const same = { here: true, there: true, risks: [] };
        expect(await readNews()).toEqual({
          ...{ commit: mine, sharedCommit: main, isRelated: true },
          parts: [
            {
              ...{ id: RULE, kind: 'rule', name: 'api/server.md', ...same },
              clashes: false,
              changes: [
                {
                  ...{ path: RULE, kind: 'changed', after: rule },
                  before: edit(['one', 'ONE']),
                },
              ],
            },
            {
              ...{ id: 'AGENTS.md', kind: 'agents', name: 'AGENTS.md' },
              ...{ ...same, clashes: true },
              changes: [
                {
                  ...{ path: 'AGENTS.md', kind: 'changed', after: agents },
                  before: edit(['one', 'mine'], ['seven', 'SEVEN']),
                },
              ],
            },
          ],
        });
        const reply = await bring({ [RULE]: 'bring', 'AGENTS.md': 'bring' });
        const sent = await inHub('rev-parse', 'mine');
        const show = ['log', '-1', '--encoding=UTF-8', '--format=%P|%an|%B'];
        expect(reply).toEqual({ sent: true, commit: sent });
        expect(await inHub(...show, 'mine')).toBe(
          `${mine} ${main}|Änna|chore: combine`
        );
        expect(await inHub('rev-parse', 'main')).toBe(main);
        expect(await readHub(RULE, 'mine')).toBe(rule.trimEnd());
        expect(await readHub('AGENTS.md', 'mine')).toBe(agents.trimEnd());
        expect(await readHub('README.md', 'mine')).toBe('Mine');
        expect(await readHub('src/a.ts', 'mine')).toBe('mine');
        expect(readAll(project)).toEqual(files);
        expect((await look()).news).toBe(0);
        expect(await repos.readShared(project)).toBeNull();
        expect(await states()).toEqual({
          ...{ [RULE]: 'theirs', 'AGENTS.md': 'theirs' },
        });
        expect(await checkNews()).toBe(0);
        const inside = readdirSync(
          join(data, 'setup-repos', listCopies()[0] ?? '')
        );
        expect(inside.filter((one) => /^(index|merge)-/.test(one))).toEqual([]);
      });

      it('removes and brings back whole parts', async () => {
        await change('mine', {}, [SKILL]);
        const theirs = { [`${SKILL}/SKILL.md`]: 'Newer\n', [HOOK]: 'a\n' };
        await change('main', theirs, [RULE]);
        await link('mine', 'main');
        const { parts } = await readNews();
        expect(parts).toMatchObject([
          {
            ...{ id: RULE, here: true, there: false, clashes: false },
            ...{ risks: [], changes: [{ kind: 'removed', after: null }] },
          },
          {
            ...{ id: SKILL, here: false, there: true, clashes: true },
            changes: [{ kind: 'added', after: 'Newer\n' }],
          },
          {
            ...{ id: '.claude/hooks', here: false, there: true },
            ...{ clashes: false, risks: [expect.stringMatching(/hooks/)] },
          },
        ]);
        const all = { [RULE]: 'bring', [SKILL]: 'bring' } as const;
        await bring({ ...all, '.claude/hooks': 'keep' });
        const paths = ['AGENTS.md', BACKEND, `${SKILL}/SKILL.md`];
        expect(await listHub('mine')).toEqual(
          [...paths, 'README.md', 'src/a.ts'].sort()
        );
      });

      it('takes a file as a whole when it is binary or gone on one side', async () => {
        const [bin, gone] = [`${SKILL}/a.bin`, `${SKILL}/b.md`];
        const run = `${SKILL}/run.sh`;
        const bytes = (nth: number) => Buffer.from([0, 13, 10, nth]);
        await change('main', { [bin]: bytes(1), [gone]: 'Old\n' });
        await git('push', '--quiet', '--force', hub, 'HEAD:refs/heads/mine');
        await change('mine', { [bin]: bytes(2), [gone]: 'Mine\n' });
        await change('main', { [bin]: bytes(3), [run]: 'run\r\n' }, [gone]);
        await git('update-index', '--chmod=+x', run);
        await save('main');
        await link('mine', 'main');
        expect((await readNews()).parts).toMatchObject([
          { id: SKILL, clashes: true },
        ]);
        await bring({ [SKILL]: 'bring' });
        const [ours, theirs] = await Promise.all(
          ['mine', 'main'].map((one) => inHub('ls-tree', '-r', one, SKILL))
        );
        expect(ours).toBe(theirs);
        expect(await inHub('ls-tree', 'mine', run)).toMatch(/^100755 /);
      });

      it('does not ask again about a kept part, until it changes again', async () => {
        await change('main', { [RULE]: edit(['one', 'ONE']) });
        await link('mine', 'main');
        const tree = await inHub('rev-parse', 'mine^{tree}');
        expect(await bring({ [RULE]: 'keep' })).toMatchObject({ sent: true });
        expect(await inHub('rev-parse', 'mine^{tree}')).toBe(tree);
        expect(await inHub('rev-parse', 'mine^2')).toBe(
          await inHub('rev-parse', 'main')
        );
        expect(await checkNews()).toBe(0);
        await change('main', { 'src/a.ts': 'newer\n' });
        expect(await checkNews()).toBe(0);
        await change('main', { [RULE]: edit(['one', 'ONE'], ['six', 'SIX']) });
        expect(await checkNews()).toBe(1);
        await bring({ [RULE]: 'bring' });
        expect(await readHub(RULE, 'mine')).toBe(
          edit(['six', 'SIX']).trimEnd()
        );
      });

      it('combines nothing without a common commit', async () => {
        await git('checkout', '--quiet', '--orphan', 'other');
        drop(work, SKILL);
        await push({ [RULE]: edit(['one', 'ONE']), [HOOK]: 'a\n' });
        await link('mine', 'main');
        const news = await readNews();
        expect(news.isRelated).toBe(false);
        expect(news.parts).toMatchObject([
          { id: RULE, clashes: true, changes: [{ kind: 'changed' }] },
          { id: SKILL, clashes: true, there: false },
          { id: '.claude/hooks', clashes: true, here: false },
        ]);
        await bring({
          ...{ [RULE]: 'bring', [SKILL]: 'bring', '.claude/hooks': 'keep' },
        });
        expect(await listHub('mine')).toEqual(
          ['AGENTS.md', BACKEND, RULE, 'README.md', 'src/a.ts'].sort()
        );
        expect(await checkNews()).toBe(0);
      });

      it('sends nothing when a branch moved, or the choices do not fit', async () => {
        await change('main', { [RULE]: 'New\n' });
        await link('mine', 'main');
        await look();
        const one = { [RULE]: 'bring' } as const;
        const before = await readEverything();
        const changed = { sent: false, why: expect.stringMatching(CHANGED) };
        const other = 'a'.repeat(40);
        expect(await bring({})).toEqual(changed);
        expect(await bring({ ...one, [SKILL]: 'keep' })).toEqual(changed);
        expect(await bring({ [SKILL]: 'keep' })).toEqual(changed);
        expect(await bring(one, { commit: other })).toEqual(changed);
        expect(await bring(one, { sharedCommit: other })).toEqual(changed);
        expect(await bring(one, { agreed: undefined })).toMatchObject({
          ...{ sent: false, why: expect.stringContaining('Agree to that') },
        });
        expect(await readEverything()).toEqual(before);
        const moved = { sent: false, why: expect.stringMatching(MOVED) };
        for (const branch of ['main', 'mine']) {
          await change(branch, { 'src/a.ts': `${branch}\n` });
          const refs = await readRefs();
          expect(await bring(one)).toEqual(moved);
          expect(await readRefs()).toBe(refs);
          expect(await checkNews()).toBe(1);
        }
        refuseAll();
        await expect(bring(one)).rejects.toThrow('The repo refused it');
        around = async (args, run) => {
          if (!args.includes('push')) return run();
          throw new Error('fatal: The requested URL returned error: 403');
        };
        await expect(bring(one)).rejects.toThrow('You may not write');
      });

      it('sends nothing when it would be broken after combining', async () => {
        const TEAM = { [FLOW]: flow('tester'), [TESTER]: agent('tester') };
        await change('main', TEAM);
        await link('mine', 'main');
        const refs = await readRefs();
        expect(await bring({ [FLOW]: 'bring', [TESTER]: 'keep' })).toEqual({
          sent: false,
          why: expect.stringMatching(/a step for the agent tester/),
        });
        expect(await readRefs()).toBe(refs);
        const all = { [FLOW]: 'bring', [TESTER]: 'bring' } as const;
        expect(await bring(all)).toMatchObject({ sent: true });
        await change('mine', { [TESTER]: `${agent('tester')}Mine\n` });
        await change('main', {
          [TESTER]: agent('tester').replace('name: tester', 'name: A b'),
        });
        expect(await checkNews()).toBe(1);
        expect(await bring({ [TESTER]: 'bring' })).toEqual({
          sent: false,
          why: expect.stringContaining(TESTER),
        });
      });

      it('keeps the line ends of your branch, and does not count them', async () => {
        const windows = (text: string) => text.replaceAll('\n', '\r\n');
        await change('mine', { [RULE]: windows(edit(['one', 'ONE'])) });
        await change('main', {
          ...{ [RULE]: edit(['six', 'SIX']), 'AGENTS.md': windows(LINES) },
        });
        await link('mine', 'main');
        await bring({ [RULE]: 'bring' });
        const size = await inHub('cat-file', '-s', `mine:${RULE}`);
        const text = windows(edit(['one', 'ONE'], ['six', 'SIX']));
        expect(await readHub(RULE, 'mine')).toBe(text.trimEnd());
        expect(size).toBe(String(text.length));
      });

      it('leaves your unsent changes in the project alone', async () => {
        await change('main', { [RULE]: 'New\n', 'AGENTS.md': 'New\n' });
        await link('mine', 'main');
        put(project, { [RULE]: 'Unsent\n' });
        await look();
        const files = readAll(project);
        await bring({ [RULE]: 'bring', 'AGENTS.md': 'bring' });
        expect(readAll(project)).toEqual(files);
        expect(await states()).toEqual({
          [RULE]: 'both',
          'AGENTS.md': 'theirs',
        });
      });

      it('downloads no other files, and nothing when nothing is new', async () => {
        await change('main', { [RULE]: 'New\n', 'src/a.ts': 'secret\n' });
        await change('main', { 'src/a.ts': 'newer\n' });
        await link('mine', 'main');
        const code = await inHub('rev-parse', 'main:src/a.ts');
        const older = await inHub('rev-parse', 'main~1:src/a.ts');
        const rule = await inHub('rev-parse', `main:${RULE}`);
        const list = ['--batch-all-objects', '--batch-check'];
        const inside = await inCopy('cat-file', ...list);
        expect(inside).toContain(rule);
        expect(inside).not.toContain(code);
        expect(inside).not.toContain(older);
        let fetches = 0;
        around = (args, run) => {
          fetches += args.includes('fetch') ? 1 : 0;
          return run();
        };
        expect(await checkNews()).toBe(1);
        expect(fetches).toBe(0);
        // Sending still works from a copy without all files.
        put(project, { [BACKEND]: `${agent('backend')}Mine\n` });
        expect(await send([BACKEND])).toMatchObject({ sent: true });
        expect((await look()).news).toBe(1);
        expect(await checkNews()).toBe(1);
        expect(fetches).toBe(0);
        await bring({ [RULE]: 'bring' });
        expect(await readHub(RULE, 'mine')).toBe('New');
      });

      it('also works with a server that sends everything', async () => {
        await inHub('config', 'uploadpack.allowFilter', 'false');
        await change('main', { [RULE]: 'New\n' });
        await link('mine', 'main');
        expect(await look()).toMatchObject({ news: 1, sharedProblem: '' });
        expect(await bring({ [RULE]: 'bring' })).toMatchObject({ sent: true });
      });

      it('keeps the last known state offline, and says when it is gone', async () => {
        await change('main', { [RULE]: 'New\n' });
        await link('mine', 'main');
        expect(await look()).toMatchObject({ news: 1 });
        const saved = readFileSync(linksFile(), 'utf8');
        goOffline();
        expect(await repos.check(project, true)).toMatchObject({
          ...{ news: 1, sharedProblem: '' },
          problem: expect.stringContaining('could not be reached'),
        });
        writeFileSync(linksFile(), saved);
        await inHub('update-ref', '-d', 'refs/heads/main');
        const sharedProblem =
          'The shared branch main is gone from this repo. Choose another one.';
        expect(await repos.check(project, true)).toMatchObject({
          ...{ news: 0, problem: '', sharedProblem },
        });
        expect(await repos.readShared(project)).toBeNull();
        put(project, { [RULE]: 'Mine\n' });
        expect(await send([RULE])).toMatchObject({ sent: true });
        await change('mine', { 'AGENTS.md': 'Theirs\n' });
        await repos.check(project, true);
        await take(['AGENTS.md']);
        expect(readFile('AGENTS.md')).toBe('Theirs\n');
      });

      it('tries again after a failed download, and checks the rest', async () => {
        await link('mine', 'main');
        await change('main', { [RULE]: 'New\n' });
        around = async (args, run) => {
          if (!args.includes('fetch')) return run();
          throw Object.assign(new Error('fatal: broken'), { code: 128 });
        };
        expect(await repos.check(project, true)).toMatchObject({
          ...{ news: 0, problem: '' },
          sharedProblem: 'Git could not look at this repo: broken',
        });
        around = (_, run) => run();
        expect(await checkNews()).toBe(1);
      });

      it('says that Git is too old, also without asking for it again', async () => {
        await change('mine', { [RULE]: edit(['one', 'ONE']) });
        await change('main', { [RULE]: edit(['six', 'SIX']) });
        let tries = 0;
        around = async (args, run) => {
          if (!args.includes('merge-tree')) return run();
          tries += 1;
          throw Object.assign(new Error('usage: git'), { code: 129 });
        };
        await link('mine', 'main');
        const sharedProblem =
          'Combining needs Git 2.38 or newer. Update Git, and then press "Check now".';
        expect(await look()).toMatchObject({ news: 0, sharedProblem });
        expect(await look()).toMatchObject({ news: 0, sharedProblem });
        expect(tries).toBe(1);
        await expect(repos.readShared(project)).rejects.toThrow(sharedProblem);
        around = (_, run) => run();
        expect(await checkNews()).toBe(1);
      });

      it('has no news without a shared branch or a branch of your own', async () => {
        const none = { news: 0, problem: '', sharedProblem: '' };
        await link('mine');
        expect(await look()).toMatchObject(none);
        await link('new', 'main');
        expect(await look()).toMatchObject(none);
        await link('new', 'gone');
        expect(await look()).toMatchObject(none);
        expect(await repos.readShared(project)).toBeNull();
      });

      it('does not mix up two shared branches', async () => {
        await push({}, 'team');
        await change('main', { [RULE]: 'New\n' });
        await link('mine', 'main');
        expect((await look()).news).toBe(1);
        await link('mine', 'team');
        expect((await look()).news).toBe(0);
        let isChanged = false;
        around = async (args, run) => {
          const said = await run();
          if (args.includes('ls-remote') && !isChanged) {
            isChanged = true;
            await link('mine', 'main');
          }
          return said;
        };
        await repos.check(project, true);
        expect(await look()).toMatchObject({ shared: 'main', news: 1 });
      });
    });
  });
});
