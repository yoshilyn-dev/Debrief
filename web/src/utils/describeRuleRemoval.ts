import { joinWords } from './joinWords';

import type { AgentSchema } from '~shared/board';
import { nameAgent } from '~shared/nameAgent';

type Agent = Pick<AgentSchema, 'name' | 'scope' | 'reads'>;

/** What happens to the agents and the file when you remove a rules file. */
export const describeRuleRemoval = (agents: Agent[], path: string): string => {
  const readers = agents.filter(({ reads }) => reads.includes(path));
  const shared = readers.filter(({ scope }) => scope === 'user');
  const join = (some: Agent[]) =>
    joinWords(some.map(({ name }) => nameAgent(name)));
  return [
    readers.length
      ? `${join(readers)} ${readers.length === 1 ? 'reads' : 'read'} it first, and will stop doing that.`
      : 'No agent reads it first.',
    shared.length > 0 &&
      `All your projects share ${join(shared)}, so that counts there too.`,
    'The file goes to the Recycle Bin.',
  ]
    .filter(Boolean)
    .join(' ');
};
