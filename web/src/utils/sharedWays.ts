import type {
  RequestPayload,
  SharedNewsSchema,
  SharedPartSchema,
} from '~shared/contract';

type Choices = RequestPayload<'bringFromShared'>['choices'];
/** What happens with a part of the shared branch. */
export type SharedWay = 'choose' | Choices[string];

/** What you chose and typed, for one look at both branches. */
export type SharedDraft = Pick<SharedNewsSchema, 'commit' | 'sharedCommit'> & {
  choices: Choices;
  /** Null until you type. */
  message: string | null;
};

type Part = Pick<
  SharedPartSchema,
  'id' | 'here' | 'there' | 'risks' | 'clashes'
>;

/** With a new commit in either branch, it starts again. */
export const readSharedDraft = (
  { commit, sharedCommit }: Pick<SharedNewsSchema, 'commit' | 'sharedCommit'>,
  draft: SharedDraft | null
): SharedDraft =>
  draft?.commit === commit && draft.sharedCommit === sharedCommit
    ? draft
    : { commit, sharedCommit, choices: {}, message: null };

export const readSharedWay = (
  { id, there, risks, clashes }: Part,
  isRelated: boolean,
  choices: Choices
): SharedWay => {
  const chosen = choices[id];
  if (chosen) return chosen;
  if (!isRelated) return 'choose';
  if (!there) return 'keep';
  if (clashes) return 'choose';
  return risks.length > 0 ? 'keep' : 'bring';
};

/** The choice for every part, also where you left it as it was. */
export const collectShared = <T extends Part>(
  parts: T[],
  isRelated: boolean,
  chosen: Choices
) => {
  const choices: Choices = {};
  const brought: T[] = [];
  let open = 0;
  for (const part of parts) {
    const way = readSharedWay(part, isRelated, chosen);
    if (way === 'choose') {
      open += 1;
      continue;
    }
    choices[part.id] = way;
    if (way === 'bring') brought.push(part);
  }
  return { choices, brought, open };
};

/** What you have to know before you choose. Empty when it only changed. */
export const describeSharedPart = (
  { here, there, clashes }: Part,
  isRelated: boolean
): string => {
  if (!there) {
    const start = !isRelated
      ? 'It is not in the shared branch.'
      : clashes
        ? 'It is removed in the shared branch, and you changed it in your branch.'
        : 'It is removed in the shared branch.';
    return `${start} If you bring that in, it is deleted in your branch too.`;
  }
  // The text at the top says it for all parts then.
  if (!isRelated || !clashes) return '';
  return here
    ? 'Both branches changed the same. "Bring in" uses the lines of the shared branch only where they clash, and your other changes stay. "Keep mine" leaves the whole part as it is in your branch.'
    : 'It is removed in your branch, and changed in the shared one. "Bring in" puts it back. "Keep mine" leaves it out.';
};
