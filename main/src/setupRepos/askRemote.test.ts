import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runGit } from '../runGit';

import { askGit, cleanAddress, explainGit } from './askRemote';

const GITHUB = 'https://github.com/anna/setup';

describe('cleanAddress', () => {
  it('takes only an https address', () => {
    expect(cleanAddress(`${GITHUB}.git`)).toBe(`${GITHUB}.git`);
    expect(cleanAddress('HTTPS://GitHub.com/anna/setup/')).toBe(GITHUB);
  });

  it.each([
    ...['', 'secret', 'http://secret.com/a', 'git@secret.com:a/b.git'],
    ...['ssh://git@secret.com/a', 'file:///C:/secret', 'C:\\secret'],
    ...['https://secret@a.com/b', 'https://anna:secret@a.com/b'],
    ...['https://a.com/b?token=secret', 'https://a.com/b#secret'],
    ...['--upload-pack=secret', 'ext::secret', 'https://secret.com'],
  ])('refuses %s without repeating it', (text) => {
    expect(() => cleanAddress(text)).toThrow(/^Use the https address/);
    expect(() => cleanAddress(text)).not.toThrow('secret');
  });
});

describe('explainGit', () => {
  const NO_ACCESS = /^Debrief cannot get into this repo\./;
  const explain = (message: string, isFirst = false) =>
    explainGit({ message, code: 128 }, isFirst);

  it.each([
    "remote: Repository not found.\nfatal: repository 'https://github.com/a/b/' not found",
    "fatal: Cannot prompt because user interactivity has been disabled.\nfatal: could not read Username for 'https://github.com': terminal prompts disabled",
    'fatal: Cannot prompt because user interactivity has been disabled.\nfatal: unable to get password from user',
    "remote: HTTP Basic: Access denied\nfatal: Authentication failed for 'https://gitlab.com/a/b.git/'",
    "fatal: unable to access 'https://a.com/b/': The requested URL returned error: 403",
  ])('says that it has no access: %s', (message) => {
    expect(explain(message)).toMatch(NO_ACCESS);
  });

  it.each([
    "fatal: unable to access 'https://a.com/b/': Could not resolve host: a.com",
    "fatal: unable to access 'https://a.com/b/': Failed to connect to a.com port 443 after 21 ms: Could not connect to server",
    "fatal: unable to access 'https://a.com/b/': Recv failure: Connection was reset",
  ])('says that it is offline: %s', (message) => {
    expect(explain(message)).toMatch(/so this is how it was last time\.$/);
    expect(explain(message, true)).toMatch(/Is this computer online\?$/);
  });

  it('says that it took too long', () => {
    const slow =
      "fatal: unable to access 'https://a.com/b/': Operation too slow. Less than 1 bytes/sec transferred the last 20 seconds";
    expect(explain(slow)).toMatch(/took too long/);
    const stopped = { message: 'Git could not be started.', killed: true };
    expect(explainGit(stopped, false)).toMatch(/took too long/);
  });

  it('is not misled by the address, and passes on the rest', () => {
    const message =
      "fatal: unable to access 'https://a.com/access denied/': SSL certificate problem";
    expect(explain(message)).toMatch(/^Git could not look at this repo: /);
    expect(explainGit({ message: '', code: 'ENOENT' }, true)).toBe(
      'Git could not be started. Is it installed?'
    );
  });
});

describe('askGit', () => {
  let folder: string;
  beforeAll(async () => {
    folder = mkdtempSync(join(tmpdir(), 'office-ask-'));
    await runGit(folder, 'init', '--bare', '--quiet');
  });
  afterAll(() => rmSync(folder, { recursive: true, force: true }));

  it('never lets Git ask for a sign-in, or use a local address', async () => {
    const show = ['-c', 'alias.show-env=!env', 'show-env'];
    const lines = (await askGit(folder, show)).toString().split(/\r?\n/);
    expect(lines).toEqual(
      expect.arrayContaining([
        ...['GIT_TERMINAL_PROMPT=0', 'GCM_INTERACTIVE=never', 'GIT_ASKPASS='],
        ...['GIT_ALLOW_PROTOCOL=https', 'LC_ALL=C'],
      ])
    );
    const read = async (name: string) =>
      (await askGit(folder, ['config', '--get', name])).toString();
    expect(await read('credential.interactive')).toBe('false\n');
    expect(await read('core.askPass')).toBe('\n');
  });
});
