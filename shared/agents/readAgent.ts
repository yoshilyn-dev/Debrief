import type { AgentFormSchema } from '../board';
import { effortSchema } from '../contract';

import { readMay } from './allowTools';
import { readBody } from './readBody';
import { readFrontmatter } from './readFrontmatter';
import { readServers } from './servers';
import { splitList } from './splitList';

const READS = /\n*^Read first:\s*\n((?:- .+(?:\n|$))+)\s*$/m;

type Agent = AgentFormSchema & {
  description: string;
  tools: string[] | null;
  denied: string[];
  servers: string[];
  /** Servers written in the file itself. Only their names. */
  inline: string[];
  maxTurns: number | null;
};

export const readAgent = (source: string): Agent => {
  const fields = readFrontmatter(source);
  const tools = fields.tools === undefined ? null : splitList(fields.tools);
  const denied = splitList(fields.disallowedTools);
  const body = readBody(source);
  const [list, files = ''] = body.match(READS) ?? [];
  return {
    name: fields.name ?? '',
    description: fields.description ?? '',
    model: fields.model || 'inherit',
    effort: effortSchema.safeParse(fields.effort).data ?? null,
    may: readMay(tools?.includes('*') ? null : tools, denied),
    skills: splitList(fields.skills),
    reads: files
      .split('\n')
      .filter(Boolean)
      .map((line) => line.slice(2).trim()),
    job: list ? body.slice(0, -list.length).trim() : body,
    tools: tools?.includes('*') ? null : tools,
    denied,
    ...readServers(source),
    maxTurns: Number.parseInt(fields.maxTurns ?? '', 10) || null,
  };
};
