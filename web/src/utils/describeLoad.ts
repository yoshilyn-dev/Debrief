import type { RuleSchema } from '~shared/contract';

type Rule = Pick<RuleSchema, 'kind' | 'loads' | 'paths'> & {
  /** Claude Code can't read the patterns, because quotes are missing. */
  isBare: boolean;
};

const ALWAYS =
  'It always counts. Claude Code loads it at the start of every session in this project.';

const describeAlways = ({ kind, paths, isBare }: Rule) => {
  if (kind === 'agents') {
    return 'It always counts. By default, Claude Code loads it at the start of every session here, because another file imports it or because there is no CLAUDE.md.';
  }
  if (isBare) {
    return 'It always counts, also outside these folders. Claude Code can’t read them, because the file has no quotes around a pattern such as "**/*.ts". Debrief adds them when you change the folders here.';
  }
  return paths.length
    ? 'It always counts, because "**" fits every file.'
    : ALWAYS;
};

/** When Claude Code loads the file. The `total` is null until it is counted. */
export const describeLoad = (rule: Rule, total: number | null): string => {
  if (rule.loads === 'start') return describeAlways(rule);
  if (rule.loads === 'never') {
    return 'It does not load by itself. There is a CLAUDE.md, here or in a folder above, and by default Claude Code reads that one instead. This file counts only for agents that read it first, or once CLAUDE.md imports it with @AGENTS.md.';
  }
  if (total === null) return 'It counts only for the files that fit.';
  if (total === 0) {
    return 'It does not load by itself, because no file in this project fits. Only agents that read it first know it.';
  }
  const files = total === 1 ? '1 file' : `${total} files`;
  return `It fits ${files}. Claude Code loads it once Claude reads or changes one of them, and not at the start.`;
};
