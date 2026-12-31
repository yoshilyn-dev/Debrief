import { joinWords } from './joinWords';
import { nameSetupPart } from './nameSetupPart';

import type { SetupPartSchema } from '~shared/contract';

const MOST_NAMES = 3;

type Part = Pick<SetupPartSchema, 'kind' | 'name' | 'here' | 'there'>;

const VERBS = ['change', 'add', 'remove'] as const;

const chooseVerb = ({ here, there }: Part): (typeof VERBS)[number] => {
  if (!here) return 'remove';
  return there ? 'change' : 'add';
};

export const joinFew = (words: string[]): string => {
  const more = words.length - MOST_NAMES;
  const listed = words.slice(0, MOST_NAMES);
  return joinWords(more > 0 ? [...listed, `${more} more`] : listed);
};

/** The commit message, until you write your own. */
export const writeSendMessage = (parts: Part[], isEmpty: boolean): string => {
  if (isEmpty) return 'chore: add my setup';
  const words = VERBS.flatMap((verb) =>
    parts
      .filter((part) => chooseVerb(part) === verb)
      .map((part, index) => {
        const { name } = nameSetupPart(part);
        return index === 0 ? `${verb} ${name}` : name;
      })
  );
  return `chore: ${joinFew(words)}`;
};
