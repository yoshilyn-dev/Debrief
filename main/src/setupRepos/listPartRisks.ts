import { posix } from 'node:path';

import type { Files } from '../skills/blobs';
import { listNewRisks } from '../skills/listNewRisks';
import {
  hasKey,
  isMarkdown,
  isScript,
  nameSome,
  readHead,
} from '../skills/listWarnings';
import { toText } from '../skills/readFolder';

import type { SetupPartSchema } from '~shared/contract';

const listAgentRisks = (mine: Files, theirs: Files) =>
  [...theirs].flatMap(([path, bytes]) => {
    const head = readHead(bytes.toString('utf8'));
    if (head === readHead(mine.get(path)?.toString('utf8') ?? '')) return [];
    return [
      ...(hasKey(head, 'hooks')
        ? ['This agent sets hooks, which run commands without asking you.']
        : []),
      ...(hasKey(head, 'mcpServers')
        ? ['This agent sets MCP servers, which can start programs here.']
        : []),
    ];
  });

/** Seen from the skill. A file next to the skills is a part of its own. */
const cutPaths = (id: string, files: Files): Files =>
  new Map(
    [...files].map(([path, bytes]) => [
      path === id ? posix.basename(path) : path.slice(id.length + 1),
      bytes,
    ])
  );

const listSkillRisks = (mine: Files, theirs: Files) => {
  const list = (files: Files) =>
    [...files].map(([path, bytes]) => ({
      path,
      size: bytes.length,
      text: toText(bytes),
    }));
  const before = list(mine);
  const after = list(theirs);
  const changed = after.filter(({ path }) => {
    const bytes = theirs.get(path);
    return bytes && !mine.get(path)?.equals(bytes);
  });
  const old = new Set(before.filter(isScript).map(({ path }) => path));
  const scripts = changed.filter(
    (file) => isScript(file) && old.has(file.path)
  );
  const unread = changed.filter(
    ({ path, text }) => isMarkdown(path) && text === null
  );
  const name = (files: typeof after) => nameSome(files.map(({ path }) => path));
  return [
    ...listNewRisks(before, after),
    ...(scripts.length
      ? [`It has changed scripts that an agent can run: ${name(scripts)}.`]
      : []),
    ...(unread.length
      ? [`This text could not be checked: ${name(unread)}.`]
      : []),
  ];
};

/** What the part in the repo has that can run commands, and yours has not. */
export const listPartRisks = (
  { id, kind }: Pick<SetupPartSchema, 'id' | 'kind'>,
  mine: Files,
  theirs: Files
): string[] => {
  if (kind === 'hooks') {
    return ['These hooks are new or changed, and they can run commands here.'];
  }
  if (kind === 'settings') {
    return [
      'These settings are new or changed. They can run commands, and allow tools without asking you.',
    ];
  }
  if (kind === 'agent') return listAgentRisks(mine, theirs);
  if (kind !== 'skill') return [];
  return listSkillRisks(cutPaths(id, mine), cutPaths(id, theirs));
};
