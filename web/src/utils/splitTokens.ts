import type { UsageSchema } from '~shared/contract';

/** A day has the totals and the part of Gemini. The rest is from Claude. */
export const splitTokens = (
  { tokens, projects, gemini }: UsageSchema['days'][number],
  project?: string
): { claude: number; gemini: number } => {
  const isAll = project === undefined;
  const all = isAll ? tokens : (projects[project] ?? 0);
  const part = isAll ? gemini.tokens : (gemini.projects[project] ?? 0);
  return { claude: all - part, gemini: part };
};
