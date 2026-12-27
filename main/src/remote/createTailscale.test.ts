import { beforeEach, describe, expect, it } from 'vitest';

import { createFakeTailscale } from './createFakeTailscale';
import { createTailscale } from './createTailscale';

const PLACE = 'den.tail1.ts.net:8443';
const OURS = { Proxy: 'http://127.0.0.1:47600' };
const OTHER = { Proxy: 'http://127.0.0.1:3000' };
const web = (Handlers: Record<string, { Proxy?: string }>, place = PLACE) => ({
  TCP: { [place.split(':')[1] ?? '']: { HTTPS: true } },
  Web: { [place]: { Handlers } },
});

describe('createTailscale', () => {
  let fake: ReturnType<typeof createFakeTailscale>;
  const open = () => createTailscale(fake.run).open(47600);
  const close = () => createTailscale(fake.run).close(47600);
  const listChanges = () =>
    fake.calls.filter(([name, next]) => name === 'serve' && next !== 'status');

  beforeEach(() => {
    fake = createFakeTailscale();
  });

  it('opens and closes the way in, and leaves other ports alone', async () => {
    const before = web({ '/': OTHER }, 'den.tail1.ts.net:443');
    fake.settings = before;
    expect(await open()).toBe(`https://${PLACE}`);
    expect(fake.settings.Web?.[PLACE]?.Handlers).toEqual({ '/': OURS });
    await close();
    expect(fake.settings).toEqual(before);
    expect(listChanges()).toEqual([
      ['serve', '--bg', '--https=8443', 'http://127.0.0.1:47600'],
      ['serve', '--https=8443', '--set-path=/', 'off'],
    ]);
    expect(fake.calls.flat().join(' ')).not.toMatch(/funnel/i);
  });

  it('takes over its own setting after a crash', async () => {
    fake.settings = web({ '/': OURS });
    expect(await open()).toBe(`https://${PLACE}`);
    expect(listChanges()).toEqual([]);
  });

  it.each([
    ['another page', web({ '/': OTHER })],
    ['another page beside ours', web({ '/': OURS, '/shop': OTHER })],
    ['a plain connection', { TCP: { 8443: { TCPForward: 'localhost:1' } } }],
    ['a command that still runs', { Foreground: { a: web({ '/': OURS }) } }],
  ])('leaves %s on its port alone', async (_, settings) => {
    fake.settings = settings;
    await expect(open()).rejects.toThrow('already uses port 8443');
    expect(listChanges()).toEqual([]);
    expect(fake.settings).toBe(settings);
  });

  it('stays closed while Funnel is on for its port', async () => {
    fake.settings = { ...web({ '/': OURS }), AllowFunnel: { [PLACE]: true } };
    await expect(open()).rejects.toThrow('Turn Funnel off');
    expect(listChanges()).toEqual([]);
  });

  it('only takes back its own setting', async () => {
    fake.settings = web({ '/': OTHER });
    await close();
    expect(listChanges()).toEqual([]);
    fake.settings = web({ '/': OURS, '/shop': OTHER });
    await close();
    expect(fake.settings).toEqual(web({ '/shop': OTHER }));
  });

  it.each([
    ['NeedsLogin', 'Sign in on this computer'],
    ['NeedsMachineAuth', 'Approve it'],
    ['Stopped', 'Connect it on this computer'],
  ])('says what to do when it is %s', async (state, advice) => {
    fake.status.BackendState = state;
    await expect(open()).rejects.toThrow(advice);
    expect(listChanges()).toEqual([]);
  });

  it('says when Tailscale is missing, not running or too new', async () => {
    fake.fails = { status: { code: 'ENOENT' } };
    await expect(open()).rejects.toThrow('not installed');
    fake.fails = { status: { code: 1, stderr: 'failed to connect' } };
    await expect(open()).rejects.toThrow('not running');
    fake.fails = {};
    fake.status.BackendState = 7 as never;
    await expect(open()).rejects.toThrow('does not understand');
  });

  it('says when HTTPS certificates are off', async () => {
    fake.status.CertDomains = null;
    await expect(open()).rejects.toThrow('HTTPS certificates are off');
    expect(listChanges()).toEqual([]);
  });

  it('gives the link when Serve waits for you', async () => {
    const link = 'https://login.tailscale.com/f/serve?node=abc';
    const stdout = `Serve is not enabled on your tailnet.\nTo enable, visit:\n\n  ${link}\n`;
    fake.fails = { 'serve --bg': { killed: true, stdout } };
    await expect(open()).rejects.toThrow(link);
  });
});
