import { pickChanges } from './pickChanges';
import { savedDrafts } from './savedDrafts';

import { changeAgentFile } from '~shared/agents/changeAgentFile';
import { readAgent } from '~shared/agents/readAgent';
import type { AgentFormSchema, AgentSchema } from '~shared/board';

const KEY = 'office-agent-changes';
/** It held whole forms, which put old text back over edits in the md file. */
const OLD_KEY = 'office-agent-drafts';
const FILES_KEY = 'office-agent-files';

type Changes = Partial<AgentFormSchema>;
/** The whole md file. `before` is what it said when you started. */
export type FileDraft = { before: string; text: string };
type Source = Pick<AgentSchema, 'name' | 'source'>;

const nameKey = (project: string, name: string) => `${project}\n${name}`;

const readAll = () => savedDrafts.readAll<Changes>(KEY);
const put = (key: string, changes: Changes | null) => {
  localStorage.removeItem(OLD_KEY);
  savedDrafts.put(KEY, key, changes);
};
const changeList = (
  project: string,
  name: string,
  field: 'skills' | 'reads',
  change: (list: string[]) => string[]
) => {
  const key = nameKey(project, name);
  const { [key]: draft } = readAll();
  const old = draft?.[field];
  if (!old) return false;
  const next = change(old);
  put(key, { ...draft, [field]: next });
  return next.length !== old.length;
};
const readFile = (project: string, name: string): FileDraft | null =>
  savedDrafts.readAll<FileDraft>(FILES_KEY)[nameKey(project, name)] ?? null;
const writeFile = (project: string, name: string, draft: FileDraft | null) => {
  const isChanged = draft && draft.text !== draft.before;
  savedDrafts.put(FILES_KEY, nameKey(project, name), isChanged ? draft : null);
};

/** What you typed about an agent and did not save yet. */
export const agentDrafts = {
  subscribe: savedDrafts.subscribe,
  /** Text, so it only changes when the drafts do. */
  readSaved: () => savedDrafts.readText(KEY),
  read: (project: string, agent: AgentSchema) =>
    pickChanges(readAll()[nameKey(project, agent.name)] ?? {}, agent),
  write: (
    project: string,
    agent: AgentSchema,
    form: AgentFormSchema | null
  ) => {
    const changes = form && pickChanges(form, agent);
    put(nameKey(project, agent.name), changes);
  },
  /** Text, so it only changes when the drafts do. */
  readSavedFiles: () => savedDrafts.readText(FILES_KEY),
  ...{ readFile, writeFile },
  /** All that is not saved stays with an agent that gets a new name. */
  rename: (project: string, was: string, name: string) => {
    for (const stored of [KEY, FILES_KEY]) {
      const draft = savedDrafts.readAll(stored)[nameKey(project, was)];
      if (!draft) continue;
      savedDrafts.put(stored, nameKey(project, name), draft);
      savedDrafts.put(stored, nameKey(project, was), null);
    }
  },
  /** Or saving the draft would undo it. True when the draft changed. */
  addSkill: (project: string, name: string, skill: string) =>
    changeList(project, name, 'skills', (skills) => [
      ...new Set([...skills, skill]),
    ]),
  removeSkill: (project: string, name: string, skill: string) =>
    changeList(project, name, 'skills', (skills) =>
      skills.filter((one) => one !== skill)
    ),
  /**
   * The file on disk went from `was` to `now`, as it got or lost one path. The
   * drafts get the same change, so they can still be saved.
   */
  followReads: (
    project: string,
    was: Source,
    now: Source,
    { path, isOff }: { path: string; isOff: boolean }
  ) => {
    const change = (reads: string[]) =>
      isOff
        ? reads.filter((one) => one !== path)
        : [...new Set([...reads, path])];
    changeList(project, was.name, 'reads', change);
    const draft = readFile(project, was.name);
    if (!draft) return;
    const reads = change(readAgent(draft.text).reads);
    writeFile(project, was.name, {
      // Something else changed it before that, so it still has to ask.
      before: draft.before === was.source ? now.source : draft.before,
      text: changeAgentFile(draft.text, { reads }),
    });
  },
};
