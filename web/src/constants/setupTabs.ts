import type { PickedSkillSchema, SkillSchema } from '~shared/contract';

export const SETUP_TABS = [
  { id: 'team', name: 'Team' },
  { id: 'skills', name: 'Skills' },
  { id: 'rules', name: 'Rules' },
  { id: 'backup', name: 'Backup' },
] as const;
export type SetupTab = (typeof SETUP_TABS)[number]['id'];

export const SKILL_VIEWS = [
  { id: 'mine', name: 'Mine' },
  { id: 'online', name: 'Find online' },
] as const;
export type SkillView = (typeof SKILL_VIEWS)[number]['id'];

export const FILE_VIEWS = [
  { id: 'sections', name: 'Sections' },
  { id: 'file', name: 'Whole file' },
] as const;
export type FileView = (typeof FILE_VIEWS)[number]['id'];

/** The file you opened on the Rules tab, or the form for a new one. */
export type OpenRule = { kind: 'file'; path: string } | { kind: 'new' } | null;

/** What the side shows on the Backup tab. */
export type OpenBackup =
  | { kind: 'setup'; id: string }
  | { kind: 'new' }
  /** The form to link a repo, or to change the link. */
  | { kind: 'link' }
  /** A part that differs from the repo. */
  | { kind: 'part'; id: string }
  /** What the shared branch has for your branch. */
  | { kind: 'shared' }
  | null;

/** What the side shows on the Skills tab. */
export type OpenSkill =
  | ({ kind: 'skill' } & Pick<SkillSchema, 'scope' | 'name'>)
  | { kind: 'new' }
  | { kind: 'picked'; picked: PickedSkillSchema }
  | { kind: 'online'; url: string }
  | { kind: 'update'; name: string }
  | null;
