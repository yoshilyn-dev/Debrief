import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';

import { isInside } from '../isInside';

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

/** Null for anything that is not a file of the phone page. */
export const readPage = async (folder: string, path: string) => {
  try {
    const name = path === '/' ? 'index.html' : `.${decodeURIComponent(path)}`;
    const file = resolve(folder, name);
    const type = TYPES[extname(file).toLowerCase()];
    if (!type || !isInside(file, folder)) return null;
    return { type, content: await readFile(file) };
  } catch {
    return null;
  }
};
