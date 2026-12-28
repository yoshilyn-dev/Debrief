import type { PickedSkillSchema, SkillSchema } from '~shared/contract';

export const SETUP_TABS = [
  { id: 'team', name: 'Team' },
  { id: 'skills', name: 'Skills' },
] as const;
export type SetupTab = (typeof SETUP_TABS)[number]['id'];

export const SKILL_VIEWS = [
  { id: 'mine', name: 'Mine' },
  { id: 'online', name: 'Find online' },
] as const;
export type SkillView = (typeof SKILL_VIEWS)[number]['id'];

/** What the side shows on the Skills tab. */
export type OpenSkill =
  | ({ kind: 'skill' } & Pick<SkillSchema, 'scope' | 'name'>)
  | { kind: 'new' }
  | { kind: 'picked'; picked: PickedSkillSchema }
  | { kind: 'online'; url: string }
  | { kind: 'update'; name: string }
  | null;
