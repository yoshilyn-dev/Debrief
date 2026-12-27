import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { startVscode } from './startVscode';

const root = mkdtempSync(join(tmpdir(), 'office-vscode-'));
const bin = join(root, 'bin');
const project = join(root, 'shop');
const system = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');
const got = join(bin, 'got.json');
const planted = join(root, 'planted.txt');

/** Stands in for VS Code, and passes on its words as the real one does. */
const fakeCode = (code: string) => {
  writeFileSync(join(bin, 'say.cjs'), code);
  writeFileSync(
    join(bin, 'code.cmd'),
    `@"${process.execPath}" "%~dp0say.cjs" %*\r\n`
  );
};

describe('startVscode', () => {
  beforeEach(() => {
    mkdirSync(bin, { recursive: true });
    mkdirSync(project, { recursive: true });
    vi.stubEnv('PATH', `${bin};${system}`);
    // It can be set where the tests run, and would hide that we forgot it.
    vi.stubEnv('NoDefaultCurrentDirectoryInExePath', undefined);
    fakeCode(
      "require('node:fs').writeFileSync(__dirname + '/got.json', JSON.stringify(process.argv.slice(2)))"
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(bin, { recursive: true, force: true, maxRetries: 5 });
  });
  afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

  it.each([
    'C:\\work\\my shop',
    'C:\\work\\a & echo x>planted.txt & b',
    'C:\\work\\a&b',
    'C:\\work\\100% %PATH% %OFFICE_FOLDER% ^ (x)!',
    'C:\\work\\ünï-日本',
    'C:\\',
  ])('gives VS Code exactly the folder %s', async (folder) => {
    vi.stubEnv('USERPROFILE', root);
    await startVscode(folder);
    expect(JSON.parse(readFileSync(got, 'utf8'))).toEqual([folder]);
    expect(existsSync(planted)).toBe(false);
  });

  it('never runs a `code.cmd` from the folder it is in', async () => {
    writeFileSync(join(project, 'code.cmd'), `@echo x>"${planted}"\r\n`);
    vi.stubEnv('USERPROFILE', project);
    await startVscode(project);
    expect(JSON.parse(readFileSync(got, 'utf8'))).toEqual([project]);
    vi.stubEnv('PATH', system);
    await expect(startVscode(project)).rejects.toThrow();
    expect(existsSync(planted)).toBe(false);
  });

  it('tells why VS Code did not start', async () => {
    fakeCode("console.error('It is broken.'); process.exitCode = 3");
    await expect(startVscode(project)).rejects.toThrow(
      'VS Code could not be started: It is broken.'
    );
    fakeCode('process.exitCode = 3');
    await expect(startVscode(project)).rejects.toThrow('ended with code 3');
    vi.stubEnv('PATH', system);
    await expect(startVscode(project)).rejects.toThrow(/started: .*code/);
  });
});
