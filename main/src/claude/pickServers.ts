import type { McpServerStatus } from '@anthropic-ai/claude-agent-sdk';

import { isServerName } from '~shared/agents/servers';

/** Set up by you or the project. Others come from an app or a plugin. */
const OURS = ['project', 'local', 'user'];

export const pickServers = (
  all: Pick<McpServerStatus, 'name' | 'scope' | 'source'>[]
): string[] => {
  const ours = all.filter(({ scope, source }) =>
    OURS.includes(source ?? scope ?? '')
  );
  const names = ours.map(({ name }) => name).filter(isServerName);
  return [...new Set(names)].sort();
};
