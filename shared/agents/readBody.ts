/** All that comes after the top part of an md file. */
export const readBody = (source: string): string =>
  source
    .replaceAll('\r\n', '\n')
    .replace(/^\uFEFF?---\n[\s\S]*?\n---[^\n]*\n?/, '')
    .trim();
