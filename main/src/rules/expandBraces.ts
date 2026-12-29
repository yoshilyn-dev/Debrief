/** Claude Code has these limits too, for all patterns of a file together. */
const MOST_PATTERNS = 1000;
const MOST_TEXT = 4 * 1024 * 1024;

/** The first `{…}` that closes, cut at its commas. A `\` does not stop it. */
const cutBraces = (pattern: string) => {
  let open = -1;
  let depth = 0;
  let commas: number[] = [];
  for (let at = 0; at < pattern.length; at++) {
    const char = pattern[at];
    if (char === '{') {
      if (!depth) [open, commas] = [at, []];
      depth += 1;
    } else if (char === ',' && depth === 1) commas.push(at);
    else if (char === '}' && depth) {
      depth -= 1;
      if (depth) continue;
      const edges = [open, ...commas, at];
      return {
        before: pattern.slice(0, open),
        choices: commas
          .concat(at)
          .map((end, i) => pattern.slice((edges[i] ?? 0) + 1, end)),
        after: pattern.slice(at + 1),
      };
    }
  }
  return null;
};

/** Each pattern without its braces. One that is too much stays as it is. */
export const expandBraces = (patterns: string[]): string[][] => {
  const left = { patterns: MOST_PATTERNS, text: MOST_TEXT };
  const expand = (pattern: string): string[] | null => {
    const done: string[] = [];
    const waiting = [pattern];
    let text = 0;
    for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
      text += next.length;
      const cut = cutBraces(next);
      if (cut) {
        const { before, choices, after } = cut;
        for (const choice of choices) waiting.push(before + choice + after);
      } else {
        done.push(next);
      }
      const count = done.length + waiting.length;
      if (count > left.patterns || text > left.text) return null;
    }
    left.patterns -= done.length;
    left.text -= text;
    return done;
  };
  return patterns.map((pattern) =>
    pattern.includes('{') ? (expand(pattern) ?? [pattern]) : [pattern]
  );
};
