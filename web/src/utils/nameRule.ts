const RULES = '.claude/rules/';

/** `.claude/rules/web/forms.md` is `web/forms.md`. */
export const nameRule = (path: string): string =>
  path.startsWith(RULES) ? path.slice(RULES.length) : path;
