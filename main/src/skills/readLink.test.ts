import { describe, expect, it } from 'vitest';

import { readLink, writeLink } from './readLink';

const GITHUB = 'https://github.com';

describe('readLink', () => {
  it('reads links to a repo and to a folder', () => {
    const repo = { owner: 'o', repo: 'r', ref: 'HEAD', path: '', name: '' };
    expect(readLink(`${GITHUB}/o/r`)).toEqual(repo);
    expect(readLink(`${GITHUB}/o/r.git/?tab=readme`)).toEqual(repo);
    expect(readLink(`${GITHUB}/o/r#my%20skill`).name).toBe('my skill');
    const folder = { ...repo, ref: 'main', path: 'skills/a b' };
    expect(readLink(`${GITHUB}/o/r/tree/main/skills/a%20b/`)).toEqual(folder);
    expect(readLink(`${GITHUB}/o/r/tree/main#x`)).toMatchObject({
      ...{ ref: 'main', path: '', name: 'x' },
    });
  });

  it('reads back what it wrote', () => {
    const link = { owner: 'o', repo: 'r', ref: 'v1+a', path: 'a b/c#d' };
    expect(readLink(writeLink(link))).toEqual({ ...link, name: '' });
    const whole = { ...link, path: '' };
    expect(readLink(writeLink(whole))).toEqual({ ...whole, name: '.' });
  });

  it.each([
    ...['', 'hi', 'http://github.com/o/r', 'https://gitlab.com/o/r'],
    ...['https://github.com.evil.com/o/r', `${GITHUB}/o`, `${GITHUB}/o/..`],
    ...[`${GITHUB}/o/r/blob/main/a`, `${GITHUB}/o/r/tree`, `${GITHUB}/-o/r`],
    ...[`${GITHUB}/o/r/tree/main/a%2F..%2Fb`, `${GITHUB}/o/r/tree/a%2Fb`],
    ...[`${GITHUB}/o/r/tree/main/a%5Cb`, `${GITHUB}/o/r/tree/main/nul`],
    ...[`${GITHUB}/o/r/tree/%2E%2E%2Fx/a`, `${GITHUB}/o/r/tree/main/%zz`],
  ])('refuses %s', (url) => {
    expect(() => readLink(url)).toThrow('Use a link');
  });
});
