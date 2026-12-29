import type { AgentFormSchema } from '../board';

import { listToolChanges } from './allowTools';
import { changeAgentFile } from './changeAgentFile';
import { describeAgent } from './describeAgent';
import { isEqual } from './isEqual';
import { readAgent } from './readAgent';
import { writeFrontmatter } from './writeFrontmatter';

const toBody = ({ job, reads }: AgentFormSchema) => {
  const list = reads.map((path) => `- ${path}`).join('\n');
  return [job.trim(), list && `Read first:\n${list}`]
    .filter(Boolean)
    .join('\n\n');
};

export const writeAgent = (source: string, form: AgentFormSchema): string => {
  const old = readAgent(source);
  const changes: Record<string, string | null> = {};
  const set = (key: keyof AgentFormSchema, value: string | null, as = key) => {
    if (!isEqual(old[key], form[key])) changes[as] = value;
  };
  set('name', form.name);
  if (!old.description || old.description === describeAgent(old.job)) {
    changes.description = describeAgent(form.job);
  }
  set('model', form.model);
  set('effort', form.effort);
  Object.assign(changes, listToolChanges(old, form.may));
  set('skills', form.skills.join(', ') || null);
  const next = writeFrontmatter(source, changes);
  // A new body would lose what comes after a "Read first" in the middle.
  if (old.job === form.job.trim()) {
    return changeAgentFile(next, { reads: form.reads });
  }
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const [head = ''] = next.match(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---/) ?? [];
  return `${head}${eol}${eol}${toBody(form).replaceAll('\n', eol)}${eol}`;
};
