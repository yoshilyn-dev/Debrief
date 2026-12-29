import { setImmediate as rest } from 'node:timers/promises';

import { createMatcher } from './createMatcher';
import { expandBraces } from './expandBraces';

import type { RequestResult } from '~shared/contract';

/** The window answers nothing while this works, so it stops this often. */
const MOST_MS = 8;

export const countMatches = async (
  files: string[],
  patterns: string[]
): Promise<RequestResult['countRuleMatches']> => {
  const expanded = expandBraces(patterns);
  const each = expanded.map(createMatcher);
  // Not the sum: `!` in one pattern takes files out of the others.
  const any = createMatcher(expanded.flat());
  const counts = patterns.map(() => 0);
  let total = 0;
  let start = performance.now();
  for (const file of files) {
    for (const [at, matches] of each.entries()) {
      if (matches(file)) counts[at] = (counts[at] ?? 0) + 1;
    }
    if (any(file)) total += 1;
    if (performance.now() - start < MOST_MS) continue;
    await rest();
    start = performance.now();
  }
  return { counts, total };
};
