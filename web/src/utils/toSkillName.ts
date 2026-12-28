const LONGEST = 64;

/** Keeps a hyphen at the end, because you may still be typing. */
export const toSkillName = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-/, '')
    .slice(0, LONGEST);
