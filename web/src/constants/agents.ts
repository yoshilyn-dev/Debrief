import type { AgentFormSchema } from '~shared/board';

export const NEW_AGENT = 'new-agent';

export const MAY: { value: AgentFormSchema['may'][number]; name: string }[] = [
  { value: 'read', name: 'Read files' },
  { value: 'edit', name: 'Edit files' },
  { value: 'run', name: 'Run commands' },
];

export const AGENT_TABS = [
  { id: 'work', name: 'How it works' },
  { id: 'rules', name: 'Rules' },
  { id: 'skills', name: 'Skills' },
  { id: 'file', name: 'Whole file' },
] as const;
export type AgentTab = (typeof AGENT_TABS)[number]['id'];

export const AGENT_SIDE_TABS = [
  { id: 'settings', name: 'Settings' },
  { id: 'versions', name: 'Older versions' },
] as const;
export type AgentSideTab = (typeof AGENT_SIDE_TABS)[number]['id'];
