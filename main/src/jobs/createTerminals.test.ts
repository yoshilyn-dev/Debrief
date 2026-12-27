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

import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

import { createProcesses } from '../createProcesses';

import { createJobs } from './createJobs';
import { createTerminals } from './createTerminals';

const root = mkdtempSync(join(tmpdir(), 'office-terminals-'));
let made = 0;
/** Every test has its own project, and so its own terminal. */
const makeProject = () => {
  made += 1;
  const project = join(root, `shop ${made}`);
  mkdirSync(join(project, 'sub/deep'), { recursive: true });
  mkdirSync(join(project, 'ünï-日本 (x) & y'));
  const write = (name: string, code: string) =>
    writeFileSync(join(project, name), code);
  write('say.cjs', "console.log('hello 日本'); console.error('and this')");
  write('half.cjs', "process.stdout.write('no line end')");
  write(
    'ask.cjs',
    "process.stdin.on('data', (part) => console.log('ate ' + part)).on('end', () => console.log('no input'))"
  );
  write('forever.cjs', 'console.log(process.pid); setInterval(() => {}, 1000)');
  write(
    'server.cjs',
    "require('node:child_process').spawn(process.execPath, ['forever.cjs'], { stdio: 'inherit' })"
  );
  return project;
};

const isRunning = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};
const SOON = { interval: 20, timeout: 8000 };

describe('createTerminals', () => {
  const processes = createProcesses();
  const checkFolder = vi.fn(async () => {});
  const startVscode = vi.fn(async () => {});
  const terminals = createTerminals({ checkFolder, processes, startVscode });
  const start = () => {
    const project = makeProject();
    const read = () => terminals.read(project);
    const send = (command: string) => terminals.run({ project, command });
    /** Gives only the lines that this command added. */
    const run = async (command: string) => {
      const before = (await read()).lines.length;
      await send(command);
      await expect.poll(async () => (await read()).isBusy, SOON).toBe(false);
      return (await read()).lines.slice(before);
    };
    const findPid = async () => {
      const last = async () => (await read()).lines.at(-1);
      await expect.poll(last, SOON).toMatch(/^\d+$/);
      return Number(await last());
    };
    return { project, read, send, run, findPid };
  };

  afterEach(() => {
    checkFolder.mockReset();
    startVscode.mockReset();
  });
  afterAll(async () => {
    await terminals.closeAll();
    await processes.closeAll(0);
    rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  });

  it('remembers the folder for the next command', async () => {
    const { project, read, run } = start();
    expect(await read()).toEqual({
      ...{ lines: [], dropped: 0, folder: '' },
      ...{ isOpen: false, isBusy: false },
    });
    expect(await run('cd sub')).toEqual(['> cd sub']);
    expect(await run('cd')).toEqual(['sub> cd', join(project, 'sub')]);
    await run('cd deep');
    expect(await read()).toMatchObject({ folder: 'sub/deep', isOpen: true });
    await run('cd ..\\..');
    expect((await read()).folder).toBe('');
  });

  it('shows what a command says, and nothing of the shell itself', async () => {
    const { run } = start();
    expect(await run('node say.cjs')).toEqual([
      ...['> node say.cjs', 'hello 日本', 'and this'],
    ]);
    expect(await run('echo on')).toEqual(['> echo on']);
    await run('rem');
    const loop = 'for %i in (1 2) do echo %i';
    expect(await run(loop)).toEqual([`> ${loop}`, '1', '2']);
    expect(await run('node half.cjs')).toEqual([
      ...['> node half.cjs', 'no line end'],
    ]);
    expect(await run('echo hi')).toEqual(['> echo hi', 'hi']);
    expect((await run('no-such-program')).length).toBeGreaterThan(1);
  });

  it('reads letters and signs that are special to the shell', async () => {
    const { project, read, run } = start();
    const folder = 'ünï-日本 (x) & y';
    expect(await run('echo é 😀 100% %20')).toContain('é 😀 100% %20');
    expect(await run(`cd "${folder}"`)).toHaveLength(1);
    expect((await read()).folder).toBe(folder);
    expect(await run('cd')).toContain(join(project, folder));
    await run('cd ..\\..');
    expect((await read()).folder).toBe(folder);
  });

  it.each([
    ['echo f(x) :)', 'f(x) :)'],
    ['echo "a & b', '"a & b'],
    ['echo a ^', 'a'],
    ['echo a &', 'a'],
    ['echo a ^& b', 'a & b'],
    ['echo a & & b', 'The syntax of the command is incorrect.'],
    ['if x', 'The syntax of the command is incorrect.'],
    ['(echo a', 'The syntax of the command is incorrect.'],
    ['rem nothing', undefined],
    [':: nothing', undefined],
  ])('goes on after %s', async (command, said) => {
    const { run } = start();
    const [, ...lines] = await run(command);
    expect(lines.at(-1)?.trim()).toBe(said);
    expect(await run('echo hi')).toEqual(['> echo hi', 'hi']);
  });

  it('gives no input to a program that asks for it', async () => {
    const { run } = start();
    expect(await run('node ask.cjs')).toEqual(['> node ask.cjs', 'no input']);
    expect(await run('cd sub && node ../ask.cjs')).toContain('no input');
  });

  it.each([
    'if exist sub (rd /s sub)',
    'for %d in (sub) do rd /s %d',
    'rd /s sub & rem gone',
  ])('gives no input to %s', async (command) => {
    const { project, read, run } = start();
    const [typed, asked, ...more] = await run(command);
    expect(typed).toBe(`> ${command}`);
    expect(asked).toMatch(/^sub, /);
    expect(more).toEqual([]);
    expect(existsSync(join(project, 'sub'))).toBe(true);
    expect(await read()).toMatchObject({ isOpen: true, isBusy: false });
    expect(await run('echo hi')).toEqual(['> echo hi', 'hi']);
  });

  it('reads a percent sign as you typed it', async () => {
    const { run } = start();
    await run('set FRUIT=red apple');
    const said = async (command: string) => (await run(command)).at(-1);
    expect(await said('echo %FRUIT%, %FRUIT:~0,3% %FRUIT:red=big%')).toBe(
      'red apple, red big apple'
    );
    expect(await said('echo %NOPE% 50%%FRUIT% %1 %~dp0 100%')).toBe(
      '%NOPE% 50%red apple %1 %~dp0 100%'
    );
    expect(await said('for %i in (a) do echo %i-%i:%i%i')).toBe('a-a:aa');
  });

  it.each(['cd ..\\..', 'cd /d %SystemDrive%\\', 'cd /d %SystemRoot%'])(
    'refuses %s, and stays where it was',
    async (command) => {
      const { project, read, run } = start();
      await run('cd sub');
      const lines = await run(command);
      expect(lines).toHaveLength(2);
      expect(lines[1]).toMatch(/^Refused: .* is not in this project\.$/);
      expect((await read()).folder).toBe('sub');
      expect(await run('cd')).toContain(join(project, 'sub'));
    }
  );

  it('goes to the project itself when the last folder is gone', async () => {
    const { read, run } = start();
    await run('cd sub\\deep');
    const lines = await run('cd ..\\..\\.. && rd /s /q "%cd%"');
    expect(lines.at(-1)).toMatch(/^Refused: /);
    expect(await read()).toMatchObject({ folder: '', isBusy: false });
  });

  it('shows a command at once, but runs it only when its shell is held', async () => {
    let hold = () => {};
    const keep = () =>
      new Promise<void>((done) => {
        hold = done;
      });
    const own = createTerminals({
      ...{ checkFolder, startVscode },
      processes: { ...processes, keep },
    });
    const project = makeProject();
    await own.run({ project, command: 'echo hi> made.txt' });
    expect(await own.read(project)).toMatchObject({
      ...{ lines: ['> echo hi> made.txt'], isBusy: true },
    });
    await new Promise((done) => setTimeout(done, 300));
    expect(existsSync(join(project, 'made.txt'))).toBe(false);
    hold();
    const isBusy = async () => (await own.read(project)).isBusy;
    await expect.poll(isBusy, SOON).toBe(false);
    expect(existsSync(join(project, 'made.txt'))).toBe(true);
    await own.closeAll();
  });

  it('takes one command at a time', async () => {
    const { project, read, send, findPid } = start();
    await send('node forever.cjs');
    expect(terminals.findMood()).toBe('background');
    await findPid();
    await expect(send('echo hi')).rejects.toThrow('still busy');
    expect((await read()).lines).toHaveLength(2);
    await terminals.stop(project);
    expect(terminals.findMood()).toBe('quiet');
  });

  it('stops a command with everything it started', async () => {
    const { project, read, run, send, findPid } = start();
    await terminals.stop(project);
    await run('cd sub');
    await send('cd .. && node server.cjs');
    const pid = await findPid();
    expect(isRunning(pid)).toBe(true);
    await Promise.all([terminals.stop(project), terminals.stop(project)]);
    await expect.poll(() => isRunning(pid), SOON).toBe(false);
    const { lines, ...state } = await read();
    expect(state).toMatchObject({ isOpen: false, isBusy: false, folder: '' });
    expect(lines).toContain(String(pid));
    expect(await run('cd')).toEqual(['> cd', project]);
  });

  it('starts again in the project, and keeps what was said', async () => {
    const { project, read, run } = start();
    await run('cd sub');
    await terminals.restart(project);
    const { lines, ...state } = await read();
    expect(state).toMatchObject({ isOpen: true, isBusy: false, folder: '' });
    expect(lines).toEqual(['> cd sub']);
    expect(await run('cd')).toEqual(['> cd', project]);
  });

  it('opens the folder it is in, without a shell of its own', async () => {
    const { project, read, run } = start();
    await terminals.openInVscode(project);
    expect(startVscode).toHaveBeenLastCalledWith(project);
    expect((await read()).isOpen).toBe(false);
    await run('cd sub/deep');
    await terminals.openInVscode(project);
    expect(startVscode).toHaveBeenLastCalledWith(join(project, 'sub', 'deep'));
    startVscode.mockRejectedValue(new Error('No VS Code.'));
    await expect(terminals.openInVscode(project)).rejects.toThrow('No VS');
  });

  it('opens a new shell after the last one ended by itself', async () => {
    const { project, read, run } = start();
    await run('cd sub');
    await run('exit');
    expect(await read()).toMatchObject({ isOpen: false, folder: '' });
    expect(await run('cd')).toEqual(['> cd', project]);
  });

  it('does not keep the app open while nothing runs', async () => {
    const own = createProcesses();
    const idle = createTerminals({
      ...{ checkFolder, startVscode },
      processes: own,
    });
    await idle.restart(makeProject());
    expect(idle.findMood()).toBe('quiet');
    const before = performance.now();
    await Promise.all([idle.closeAll(), own.closeAll(20_000)]);
    expect(performance.now() - before).toBeLessThan(5000);
  });

  it.each([
    'node forever.cjs',
    'start /b node forever.cjs',
    'start node forever.cjs',
    'start /b cmd /c "start /b node forever.cjs"',
    'start cmd /c "start node forever.cjs"',
    'start /b node forever.cjs & exit',
  ])(
    'leaves nothing of %s when the app closes',
    async (command) => {
      const own = createProcesses();
      const closing = createTerminals({
        ...{ checkFolder, startVscode },
        processes: own,
      });
      const project = makeProject();
      // In a window of its own, only a file can tell who it is.
      writeFileSync(
        join(project, 'forever.cjs'),
        "require('node:fs').writeFileSync('pid', String(process.pid)); setInterval(() => {}, 1000)"
      );
      await closing.run({ project, command });
      const findPid = () => {
        const file = join(project, 'pid');
        return existsSync(file) ? Number(readFileSync(file, 'utf8')) : 0;
      };
      await expect.poll(findPid, SOON).toBeGreaterThan(0);
      const pid = findPid();
      expect(isRunning(pid)).toBe(true);
      await Promise.all([closing.closeAll(), own.closeAll()]);
      await expect.poll(() => isRunning(pid), SOON).toBe(false);
    },
    15_000
  );

  it('is not one of the jobs', async () => {
    const jobs = createJobs({ checkFolder, processes });
    await start().run('echo hi');
    expect(jobs.list()).toEqual([]);
  });

  it('does nothing in a project you do not trust', async () => {
    const { project } = start();
    checkFolder.mockRejectedValue(new Error('Trust it first.'));
    const all = [
      terminals.run({ project, command: 'echo hi' }),
      terminals.read(project),
      terminals.stop(project),
      terminals.restart(project),
      terminals.openInVscode(project),
    ];
    for (const { status } of await Promise.allSettled(all)) {
      expect(status).toBe('rejected');
    }
    expect(startVscode).not.toHaveBeenCalled();
  });
});
