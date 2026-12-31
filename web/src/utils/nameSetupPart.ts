import type { SetupPartSchema } from '~shared/contract';
import { nameAgent } from '~shared/nameAgent';

const KINDS: Record<SetupPartSchema['kind'], string> = {
  agent: 'Agent',
  rule: 'Rules file',
  skill: 'Skill',
  workflows: 'Steps for tickets',
  hooks: 'Run commands',
  settings: 'Settings of Claude Code',
  agents: 'Rules for every agent',
  claude: 'Rules for Claude',
};

export const nameSetupPart = ({
  kind,
  name,
}: Pick<SetupPartSchema, 'kind' | 'name'>) => {
  const names: Partial<typeof KINDS> = {
    agent: nameAgent(name),
    workflows: 'Workflows',
    hooks: 'Hooks',
  };
  return { name: names[kind] ?? name, kind: KINDS[kind] };
};
