import { afterEach, describe, expect, it, vi } from 'vitest';

import { createAskWeb, type Fetch } from './askWeb';

const URL = 'https://api.github.com/repos/a/b';

describe('askWeb', () => {
  afterEach(() => vi.useRealTimers());

  it('only asks the three places, and only with https', async () => {
    const fetch = vi.fn<Fetch>(async () => new Response('Hi'));
    const askWeb = createAskWeb(fetch);
    const bad = [
      ...['http://api.github.com/', 'https://github.com/a/b', 'file:///c:/a'],
      ...['https://api.github.com:8443/', 'https://skills.sh.evil.com/'],
      ...['https://api.github.com@evil.com/', 'https://www.skills.sh/'],
    ];
    for (const url of bad) {
      await expect(askWeb(url, 9)).rejects.toThrow('does not ask');
    }
    expect(fetch).not.toHaveBeenCalled();
    for (const host of [
      'api.github.com',
      'raw.githubusercontent.com',
      'skills.sh',
    ]) {
      const { bytes } = await askWeb(`https://${host}/`, 9);
      expect(bytes.toString()).toBe('Hi');
    }
  });

  it('sends nothing about you', async () => {
    const fetch = vi.fn<Fetch>(async () => new Response('Hi'));
    await createAskWeb(fetch)(URL, 9);
    const init = fetch.mock.calls[0]?.[1];
    expect(init).toMatchObject({ redirect: 'manual', credentials: 'omit' });
    expect(init?.headers).toEqual({ 'user-agent': 'Debrief' });
    expect(init?.method).toBeUndefined();
    expect(init?.body).toBeUndefined();
  });

  it.each([301, 302, 307, 308])('refuses a redirect (%s)', async (status) => {
    const headers = { location: 'https://api.github.com/other' };
    const fetch = vi.fn<Fetch>(
      async () => new Response(null, { status, headers })
    );
    await expect(createAskWeb(fetch)(URL, 9)).rejects.toThrow('stopped there');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('stops an answer that is too big', async () => {
    const pull = vi.fn((it: ReadableStreamDefaultController<Uint8Array>) =>
      it.enqueue(new Uint8Array(100))
    );
    const fetch = async () => new Response(new ReadableStream({ pull }));
    await expect(createAskWeb(fetch)(URL, 250)).rejects.toThrow('bigger');
    expect(pull.mock.calls.length).toBeLessThan(6);
  });

  it('gives up after 20 seconds without an answer', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | null | undefined;
    const fetch: Fetch = (_, init) => {
      signal = init.signal;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('Stopped')));
      });
    };
    const asked = createAskWeb(fetch)(URL, 9);
    const refused = expect(asked).rejects.toThrow('within 20 seconds');
    await vi.advanceTimersByTimeAsync(19_900);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    await refused;
    expect(signal?.aborted).toBe(true);
  });

  it('says so when there is no internet', async () => {
    const fetch = async () => {
      throw new TypeError('fetch failed');
    };
    await expect(createAskWeb(fetch)(URL, 9)).rejects.toThrow(
      'GitHub could not be reached. Is this computer online?'
    );
  });
});
