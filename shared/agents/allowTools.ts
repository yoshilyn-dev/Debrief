import type { AgentFormSchema } from '../board';

import { isEqual } from './isEqual';

type May = AgentFormSchema['may'];

const GROUPS = {
  read: ['Read', 'Grep', 'Glob'],
  edit: ['Edit', 'Write', 'NotebookEdit'],
  run: ['Bash', 'PowerShell'],
};
const ALL = Object.keys(GROUPS) as May;
const USUAL = {
  read: GROUPS.read,
  edit: ['Edit', 'Write'],
  run: ['Bash'],
};

export const readMay = (tools: string[] | null, denied: string[]): May =>
  ALL.filter((group) =>
    GROUPS[group].some(
      (tool) => (tools?.includes(tool) ?? true) && !denied.includes(tool)
    )
  );

export const writeMay = (tools: string[] | null, may: May) => {
  if (!tools && may.length === ALL.length) return null;
  const known = new Set(Object.values(GROUPS).flat());
  const others = (tools ?? []).filter((tool) => !known.has(tool));
  const chosen = ALL.flatMap((group) => {
    if (!may.includes(group)) return [];
    const had = GROUPS[group].filter((tool) => tools?.includes(tool));
    return had.length ? had : USUAL[group];
  });
  return [...chosen, ...others];
};

type Allowed = { may: May; tools: string[] | null; denied: string[] };

/** What to change at the top of the file, so that the agent may do this. */
export const listToolChanges = (
  old: Allowed,
  may: May
): Record<string, string | null> => {
  if (isEqual(old.may, may)) return {};
  const tools = writeMay(old.tools, may)?.join(', ') ?? null;
  // The list above says it all now, and this could still forbid it.
  const isFree = old.denied.length > 0 && tools === null;
  return { tools, ...(isFree && { disallowedTools: null }) };
};
