import type { KindSchema, StepSchema } from '~shared/board';

export const NEW_STEP = 'New step';

export const KIND_TEXT: Record<KindSchema, { name: string; about: string }> = {
  spec: { name: 'Spec', about: 'Writes down what you want' },
  split: { name: 'Split', about: 'Divides the work into tickets' },
  build: { name: 'Build', about: 'Changes the files' },
  check: { name: 'Check', about: 'Tests it, can send it back' },
  commit: { name: 'Commit', about: 'Commits it, asks you first' },
  task: { name: 'Anything', about: 'Does the job in its own file' },
};

/** With several agents on a step, each ticket goes to one of them. */
export const SHARE_TEXT: Record<StepSchema['share'], string> = {
  split: 'The agent before picks',
  turns: 'Whoever is free',
};
