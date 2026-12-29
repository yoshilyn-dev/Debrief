/** Leaves commas alone that are inside brackets or, in a `flow`, in quotes. */
export const splitCommas = (text: string, kind: 'text' | 'flow'): string[] => {
  const isFlow = kind === 'flow';
  const parts = [''];
  let depth = 0;
  let quote = '';
  for (const char of text) {
    if (quote) {
      if (char === quote) quote = '';
    } else if (isFlow && /["']/.test(char) && !parts.at(-1)?.trim()) {
      quote = char;
    } else if (char === '{' || (isFlow && char === '[')) {
      depth += 1;
    } else if (char === '}' || (isFlow && char === ']')) {
      depth = Math.max(0, depth - 1);
    } else if (char === ',' && !depth) {
      parts.push('');
      continue;
    }
    parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim()).filter(Boolean);
};
