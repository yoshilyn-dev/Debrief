import { pickChanges } from './pickChanges';

import type { AgentFormSchema, AgentSchema } from '~shared/board';

const KEY = 'office-agent-changes';
/** It held whole forms, which put old text back over edits in the md file. */
const OLD_KEY = 'office-agent-drafts';

type Changes = Partial<AgentFormSchema>;
type Drafts = Record<string, Changes>;

const listeners = new Set<() => void>();
const nameKey = (project: string, name: string) => `${project}\n${name}`;

const readAll = (): Drafts => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? {};
  } catch {
    return {};
  }
};
const put = (key: string, changes: Changes | null) => {
  const { [key]: _, ...others } = readAll();
  const next = changes ? { ...others, [key]: changes } : others;
  localStorage.setItem(KEY, JSON.stringify(next));
  localStorage.removeItem(OLD_KEY);
  for (const listener of listeners) listener();
};
const changeSkills = (
  project: string,
  name: string,
  change: (skills: string[]) => string[]
) => {
  const key = nameKey(project, name);
  const { [key]: draft } = readAll();
  if (!draft?.skills) return false;
  const skills = change(draft.skills);
  put(key, { ...draft, skills });
  return skills.length !== draft.skills.length;
};

/** What you typed about an agent and did not save yet. */
export const agentDrafts = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** Text, so it only changes when the drafts do. */
  readSaved: () => localStorage.getItem(KEY),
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
  /** Or saving the draft would undo it. True when the draft changed. */
  addSkill: (project: string, name: string, skill: string) =>
    changeSkills(project, name, (skills) => [...new Set([...skills, skill])]),
  removeSkill: (project: string, name: string, skill: string) =>
    changeSkills(project, name, (skills) =>
      skills.filter((one) => one !== skill)
    ),
};
