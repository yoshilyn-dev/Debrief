export const splitComment = (line: string): [value: string, rest: string] => {
  const [, quoted, after] =
    line.match(/^("(?:\\.|[^"\\])*"|'(?:''|[^'])*')(\s+#.*|\s*)$/) ?? [];
  if (quoted) return [quoted, after?.trimEnd() ?? ''];
  const found = line.search(/(^|\s)#/);
  if (found < 0) return [line.trimEnd(), ''];
  const value = line.slice(0, found).trimEnd();
  return [value, line.slice(value.length).trimEnd()];
};
