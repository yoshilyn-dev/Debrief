import { ANTIGRAVITY, findMaker } from '~shared/makers';

export const nameModel = (id: string): string => {
  if (findMaker(id) === 'antigravity') return id.slice(ANTIGRAVITY.length);
  const [, family = id, version = ''] =
    id.match(/^claude-([a-z]+)-(\d+(?:-\d{1,2})?)(?!\d)/) ?? [];
  const name = family.charAt(0).toUpperCase() + family.slice(1);
  return [name, version.replace('-', '.')].filter(Boolean).join(' ');
};
