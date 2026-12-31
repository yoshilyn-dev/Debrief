import { EFFORT_TEXT } from '~/constants/efforts';
import { EFFORTS } from '~shared/efforts';
import { ANTIGRAVITY, findMaker } from '~shared/makers';

const capitalize = (word: string) =>
  word.charAt(0).toUpperCase() + word.slice(1);

/** From `gemini-4-hydrogen-medium`. A name that is written out stays. */
const nameGoogleModel = (id: string): string => {
  if (!/^[a-z\d.]+(-[a-z\d.]+)+$/.test(id)) return id;
  const words = id.replace(/-(\d{1,2})-(\d{1,2})(?=-|$)/, '-$1.$2').split('-');
  const level = EFFORTS.find((effort) => effort === words.at(-1));
  const name = (level ? words.slice(0, -1) : words).map(capitalize).join(' ');
  return level ? `${name} (${EFFORT_TEXT[level].name})` : name;
};

export const nameModel = (id: string): string => {
  if (findMaker(id) === 'antigravity') {
    return nameGoogleModel(id.slice(ANTIGRAVITY.length));
  }
  const [, family = id, version = ''] =
    id.match(/^claude-([a-z]+)-(\d+(?:-\d{1,2})?)(?!\d)/) ?? [];
  return [capitalize(family), version.replace('-', '.')]
    .filter(Boolean)
    .join(' ');
};
