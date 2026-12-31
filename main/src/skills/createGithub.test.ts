import { describe, expect, it } from 'vitest';

import { createAskWeb } from './askWeb';
import { createFakeWeb } from './createFakeWeb';
import { createGithub } from './createGithub';

describe('readVisibility', () => {
  const place = { owner: 'anna', repo: 'setup' };

  it.each([
    [200, 'public'],
    [404, 'private'],
    [403, 'unknown'],
    [500, 'unknown'],
  ])('with %i says %s', async (status, visibility) => {
    const web = createFakeWeb();
    web.special.answer = () => new Response('{}', { status });
    const github = createGithub(createAskWeb(web.fetch));
    expect(await github.readVisibility(place)).toBe(visibility);
    expect(web.calls.map(({ url }) => url)).toEqual([
      'https://api.github.com/repos/anna/setup',
    ]);
  });

  it('does not know it without internet', async () => {
    const offline = createAskWeb(async () => {
      throw new Error('offline');
    });
    const github = createGithub(offline);
    expect(await github.readVisibility(place)).toBe('unknown');
  });
});
