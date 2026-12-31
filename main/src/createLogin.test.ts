import type { ChildProcess } from 'node:child_process';

import { afterEach, expect, it, vi } from 'vitest';

import { createLogin } from './createLogin';

let children: ChildProcess[] = [];
const login = createLogin((child) => {
  children.push(child);
  return child;
});
afterEach(() => {
  for (const child of children) child.kill();
  children = [];
});

const WAITS = 'setInterval(() => {}, 1000)';
const signIn = (code: string, check = vi.fn()) => ({
  check,
  state: login.start(async (run) => {
    await run(process.execPath, ['-e', code], { env: process.env });
    check();
    return 'connected';
  }),
});

it('checks the account once the program has ended', async () => {
  const { check, state } = signIn('process.exit(1)');
  expect(check).not.toHaveBeenCalled();
  expect(await state).toBe('connected');
  expect(check).toHaveBeenCalledOnce();
});

it('cancels at once, and checks nothing', async () => {
  const { check, state } = signIn(WAITS);
  login.cancel();
  expect(await state).toBe('cancelled');
  await vi.waitFor(() => expect(children[0]?.signalCode).toBe('SIGTERM'));
  expect(check).not.toHaveBeenCalled();
});

it('ends the first one when a second one starts', async () => {
  const first = signIn(WAITS);
  const second = signIn('');
  expect(await first.state).toBe('cancelled');
  expect(await second.state).toBe('connected');
  expect(first.check).not.toHaveBeenCalled();
});

it('fails when the program cannot start, and can be cancelled anytime', async () => {
  const failing = login.start(async (run) => {
    await run('C:\\nothing\\here.exe', [], {});
    return 'connected';
  });
  await expect(failing).rejects.toThrow('ENOENT');
  expect(login.cancel).not.toThrow();
});
