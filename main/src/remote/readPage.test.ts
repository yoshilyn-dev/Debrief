import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { readPage } from './readPage';

const root = mkdtempSync(join(tmpdir(), 'office-page-'));
const pages = join(root, 'phone');
mkdirSync(join(pages, 'assets'), { recursive: true });
mkdirSync(join(root, 'phone-other'));
writeFileSync(join(pages, 'index.html'), 'page');
writeFileSync(join(pages, 'assets/a.js'), 'script');
writeFileSync(join(root, 'secret.json'), 'secret');
writeFileSync(join(root, 'phone-other/secret.json'), 'secret');

describe('readPage', () => {
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('gives the files of the page', async () => {
    const page = await readPage(pages, '/');
    expect(page?.type).toContain('text/html');
    expect(page?.content.toString()).toBe('page');
    const script = await readPage(pages, '/assets/a.js');
    expect(script?.content.toString()).toBe('script');
  });

  it.each([
    '/../secret.json',
    '/..%2fsecret.json',
    '/%2e%2e/secret.json',
    '/..%5csecret.json',
    '/..\\secret.json',
    '/assets/../../secret.json',
    '/../phone-other/secret.json',
    `/${encodeURIComponent(join(root, 'secret.json'))}`,
    '//secret.json',
    '/%zz.json',
    '/a%00.json',
    '/assets',
    '',
  ])('gives nothing for %s', async (path) => {
    expect(await readPage(pages, path)).toBeNull();
  });

  it('gives nothing while there is no page', async () => {
    expect(await readPage(join(root, 'none'), '/')).toBeNull();
  });
});
