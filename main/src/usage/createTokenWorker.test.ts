import { EventEmitter } from 'node:events';

import { beforeEach, expect, it, vi } from 'vitest';

import { createTokenWorker } from './createTokenWorker';

const TOKENS = { days: [], models: [] };

class FakeWorker extends EventEmitter {
  postMessage = vi.fn();
}

let workers: FakeWorker[];
const start = () => {
  const worker = new FakeWorker();
  workers.push(worker);
  return worker as never;
};
const last = () => workers.at(-1) as FakeWorker;

beforeEach(() => {
  workers = [];
});

it('keeps one worker for all requests', async () => {
  const read = createTokenWorker(start);
  const talks = [{ conversation: 'ours', project: 'Q:\\shop' }];
  for (const _ of [1, 2]) {
    const answer = read(talks);
    expect(last().postMessage).toHaveBeenLastCalledWith(talks);
    last().emit('message', { result: TOKENS });
    expect(await answer).toEqual(TOKENS);
  }
  expect(workers).toHaveLength(1);
});

it('passes on a problem, and keeps the worker', async () => {
  const read = createTokenWorker(start);
  const answer = read([]);
  last().emit('message', { error: { message: 'No room.' } });
  await expect(answer).rejects.toThrow('No room.');
  read([]);
  expect(workers).toHaveLength(1);
});

it.each([
  { how: 'crashes', emit: ['error', new Error('Broken.')], says: 'Broken.' },
  { how: 'exits', emit: ['exit', 1], says: 'Reading the chats stopped.' },
] as const)('starts a new worker when one $how', async ({ emit, says }) => {
  const read = createTokenWorker(start);
  const failed = read([]);
  last().emit(emit[0], emit[1]);
  await expect(failed).rejects.toThrow(says);

  const answer = read([]);
  expect(workers).toHaveLength(2);
  // The exit of the old one comes late.
  workers[0]?.emit('exit', 1);
  last().emit('message', { result: TOKENS });
  expect(await answer).toEqual(TOKENS);
});

it('survives a crash between two requests', async () => {
  const read = createTokenWorker(start);
  const first = read([]);
  last().emit('message', { result: TOKENS });
  await first;
  expect(() => last().emit('error', new Error('Broken.'))).not.toThrow();
  read([]);
  expect(workers).toHaveLength(2);
});
