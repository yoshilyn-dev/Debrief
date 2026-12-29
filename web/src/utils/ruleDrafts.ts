import type { FileDraft } from './agentDrafts';
import { savedDrafts } from './savedDrafts';

const KEY = 'office-rule-files';

const nameKey = (project: string, path: string) => `${project}\n${path}`;

/** One for each rules file, wherever you change it. */
export const ruleDrafts = {
  subscribe: savedDrafts.subscribe,
  readSaved: () => savedDrafts.readText(KEY),
  read: (project: string, path: string): FileDraft | null =>
    savedDrafts.readAll<FileDraft>(KEY)[nameKey(project, path)] ?? null,
  write: (project: string, path: string, draft: FileDraft | null) => {
    const isChanged = draft && draft.text !== draft.before;
    savedDrafts.put(KEY, nameKey(project, path), isChanged ? draft : null);
  },
};
