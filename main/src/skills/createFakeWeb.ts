import { createHash } from 'node:crypto';

import type { Fetch } from './askWeb';
import { hashBlob } from './blobs';

type FakeFile = string | Buffer | { mode: string; size?: number };
export type FakeFiles = Record<string, FakeFile>;

const hash = (text: string) => createHash('sha1').update(text).digest('hex');

const isPlain = (file: FakeFile): file is string | Buffer =>
  typeof file === 'string' || Buffer.isBuffer(file);

/** GitHub and skills.sh for the tests, with every question written down. */
export const createFakeWeb = () => {
  const commits = new Map<string, { sha: string; files: FakeFiles }>();
  const branches = new Map<string, string>();
  const calls: { url: string; init: RequestInit }[] = [];
  /** Give an answer here to replace the normal one. */
  const special: { answer?: (url: string) => Response | null | undefined } = {};

  /** A new commit on a branch, and `HEAD` is the main one. */
  const push = (repo: string, files: FakeFiles, branch = 'HEAD') => {
    const sha = hash(`${repo} ${branch} ${commits.size}`);
    commits.set(`${repo}@${sha}`, { sha, files });
    branches.set(`${repo}@${branch}`, sha);
    return sha;
  };

  const listEntries = (files: FakeFiles) => {
    const blobs = Object.entries(files).map(([path, file]) => {
      const bytes = isPlain(file) ? Buffer.from(file) : Buffer.from(path);
      const { mode, size } = isPlain(file)
        ? { mode: '100644', size: bytes.length }
        : { size: bytes.length, ...file };
      const type = mode === '160000' ? 'commit' : 'blob';
      return { path, mode, type, size, sha: hashBlob(bytes) };
    });
    const folders = new Set(
      blobs.flatMap(({ path }) => {
        const parts = path.split('/').slice(0, -1);
        return parts.map((_, i) => parts.slice(0, i + 1).join('/'));
      })
    );
    const trees = [...folders].map((path) => {
      const inside = blobs.filter((blob) => blob.path.startsWith(`${path}/`));
      const sha = hash(
        inside.map((b) => b.path.slice(path.length) + b.sha).join()
      );
      return { path, mode: '040000', type: 'tree', sha };
    });
    return [...trees, ...blobs];
  };
  const hashAll = (files: FakeFiles) =>
    hash(JSON.stringify(listEntries(files)));

  const find = (repo: string, ref: string) =>
    commits.get(`${repo}@${branches.get(`${repo}@${ref}`) ?? ref}`);

  const answer = (address: string): Response => {
    const url = new URL(address);
    const parts = url.pathname.slice(1).split('/').map(decodeURIComponent);
    if (url.hostname === 'raw.githubusercontent.com') {
      const [owner, name, commit = '', ...path] = parts;
      const file = find(`${owner}/${name}`, commit)?.files[path.join('/')];
      return file !== undefined && isPlain(file)
        ? new Response(new Uint8Array(Buffer.from(file)))
        : new Response('', { status: 404 });
    }
    if (url.hostname !== 'api.github.com') {
      return Response.json({ skills: [] });
    }
    const [, owner, name, kind, ...rest] = parts;
    const repo = `${owner}/${name}`;
    if (!kind) return Response.json({ default_branch: 'main' });
    if (kind === 'compare') {
      const [, sha] = (rest[0] ?? '').split('...');
      const isMain = branches.get(`${repo}@HEAD`) === sha;
      return Response.json({ status: isMain ? 'identical' : 'diverged' });
    }
    if (kind === 'commits') {
      const found = find(repo, rest[0] ?? '');
      if (!found) return new Response('{}', { status: 404 });
      const tree = { sha: hashAll(found.files) };
      return Response.json({ sha: found.sha, commit: { tree } });
    }
    const found = [...commits].find(
      ([key, { files }]) =>
        key.startsWith(`${repo}@`) && hashAll(files) === rest[1]
    );
    if (!found) return new Response('{}', { status: 404 });
    const tree = listEntries(found[1].files);
    return Response.json({ truncated: false, tree });
  };

  const fetch: Fetch = async (url, init) => {
    calls.push({ url, init });
    return special.answer?.(url) ?? answer(url);
  };

  const countApi = () =>
    calls.filter(({ url }) => url.startsWith('https://api.')).length;

  return { fetch, push, calls, countApi, special };
};
