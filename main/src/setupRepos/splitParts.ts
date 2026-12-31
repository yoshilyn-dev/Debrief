import { createHash } from 'node:crypto';

import { hashFiles, toLines } from '../oldSetups/createOldSetups';
import { type Files, toUnixEnds } from '../skills/blobs';

import { listPartRisks } from './listPartRisks';

import type { SetupItemSchema, SetupPartSchema } from '~shared/contract';

type Kind = SetupPartSchema['kind'];
type Place = Pick<SetupPartSchema, 'id' | 'kind' | 'name'>;
/** Its files have the line ends of Unix. */
type Part = Place & { files: Files; hash: string };
export type Parts = Map<string, Part>;
/** Of each part, from when both sides were the same. */
export type Hashes = Record<string, string>;

const ORDER: Kind[] = [
  ...(['agent', 'rule', 'skill', 'workflows'] as const),
  ...(['hooks', 'settings', 'agents', 'claude'] as const),
];
const SINGLE: Record<string, Kind> = {
  '.claude/office.json': 'workflows',
  '.claude/settings.json': 'settings',
  'AGENTS.md': 'agents',
  'CLAUDE.md': 'claude',
};

export const findPlace = (path: string): Place => {
  const single = SINGLE[path];
  const [top = '', folder, ...rest] = path.split('/');
  if (single) return { id: path, kind: single, name: folder ?? top };
  const name = rest.join('/');
  if (folder === 'agents') {
    return { id: path, kind: 'agent', name: name.replace(/\.md$/, '') };
  }
  if (folder === 'rules') return { id: path, kind: 'rule', name };
  if (folder === 'hooks') {
    return { id: '.claude/hooks', kind: 'hooks', name: 'hooks' };
  }
  const [skill = ''] = rest;
  return { id: `.claude/skills/${skill}`, kind: 'skill', name: skill };
};

export const splitParts = (files: Files): Parts => {
  const groups = new Map<string, Place & { files: Files }>();
  for (const [path, bytes] of files) {
    const place = findPlace(path);
    const group = groups.get(place.id) ?? { ...place, files: new Map() };
    group.files.set(path, toUnixEnds(bytes));
    groups.set(place.id, group);
  }
  return new Map(
    [...groups].map(([id, group]) => [
      id,
      { ...group, hash: hashFiles(group.files) },
    ])
  );
};

const hashText = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Of all parts together. */
export const hashParts = (parts: Parts) =>
  hashText([...parts].map(([id, { hash }]) => [id, hash]).sort());

const findState = (
  mine: string | undefined,
  theirs: string | undefined,
  known: string | undefined
): SetupItemSchema['state'] => {
  if (mine === theirs) return 'same';
  if (known === undefined) {
    if (!theirs) return 'mine';
    return mine ? 'both' : 'theirs';
  }
  if (theirs === known) return 'mine';
  return mine === known ? 'theirs' : 'both';
};

type Sorted = Pick<Place, 'kind' | 'name'>;
export const byOrder = (a: Sorted, b: Sorted) =>
  ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (a.name < b.name ? -1 : 1);

/** What differs, and what to remember for the next time. */
export const compareParts = (mine: Parts, theirs: Parts, known: Hashes) => {
  const parts: SetupPartSchema[] = [];
  const hashes: Hashes = {};
  for (const id of new Set([
    ...[...mine.keys(), ...theirs.keys(), ...Object.keys(known)],
  ])) {
    const here = mine.get(id);
    const there = theirs.get(id);
    const state = findState(here?.hash, there?.hash, known[id]);
    const hash = state === 'same' ? here?.hash : known[id];
    if (hash) hashes[id] = hash;
    const part = here ?? there;
    if (state === 'same' || !part) continue;
    parts.push({
      ...{ id, kind: part.kind, name: part.name, state },
      ...{ here: !!here, there: !!there },
      seen: hashText([here?.hash ?? null, there?.hash ?? null]),
      risks:
        there && state !== 'mine'
          ? listPartRisks(part, here?.files ?? new Map(), there.files)
          : [],
    });
  }
  parts.sort(byOrder);
  return { parts, hashes };
};

export const compareItem = (
  mine: Part | undefined,
  theirs: Part | undefined,
  known: string | undefined
): SetupItemSchema => {
  const state = findState(mine?.hash, theirs?.hash, known);
  const [from, to] = state === 'mine' ? [theirs, mine] : [mine, theirs];
  const paths = new Set([
    ...(from?.files.keys() ?? []),
    ...(to?.files.keys() ?? []),
  ]);
  const changes: SetupItemSchema['changes'] = [];
  for (const path of [...paths].sort()) {
    const before = from?.files.get(path);
    const after = to?.files.get(path);
    if (before && after?.equals(before)) continue;
    changes.push({
      path,
      kind: !before ? 'added' : after ? 'changed' : 'removed',
      before: toLines(before),
      after: toLines(after),
    });
  }
  return { state, changes };
};
