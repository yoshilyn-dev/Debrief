import { beforeEach, describe, expect, it, vi } from 'vitest';

import { handleRequests } from './handleRequests';

type Handle = (event: object, name: unknown, payload: unknown) => unknown;
const { handles } = vi.hoisted(() => ({ handles: [] as Handle[] }));

vi.mock('electron', () => ({
  ipcMain: { handle: (_: string, handle: Handle) => handles.push(handle) },
}));

describe('handleRequests', () => {
  const answer = vi.fn(async () => ({ result: null }));
  const ask = (url: string, name: unknown) =>
    handles[0]?.({ senderFrame: { url } }, name, { path: 'C:\\shop' });

  beforeEach(() => {
    handles.length = 0;
    answer.mockClear();
    const isOwnPage = (url: string) => url === 'app://office';
    handleRequests({ answer: answer as never, isOwnPage });
  });

  it('passes the requests of the window on', async () => {
    expect(await ask('app://office', 'trustProject')).toEqual({ result: null });
    expect(answer).toHaveBeenCalledWith('trustProject', { path: 'C:\\shop' });
  });

  it('refuses other pages and unknown requests', async () => {
    expect(await ask('https://evil.example', 'usage')).toHaveProperty('error');
    expect(await ask('app://office', 'toString')).toHaveProperty('error');
    expect(await ask('app://office', 1)).toHaveProperty('error');
    expect(answer).not.toHaveBeenCalled();
  });
});
