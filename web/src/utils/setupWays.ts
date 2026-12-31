import type { SetupPartSchema } from '~shared/contract';

/** What happens with a part when you press the button of the bar. */
export type SetupWay = 'choose' | 'send' | 'take' | 'skip';

/** What you chose, by the id of the part. */
export type SetupWays = Record<string, { seen: string; way: SetupWay }>;

type Part = Pick<
  SetupPartSchema,
  'id' | 'seen' | 'state' | 'here' | 'there' | 'risks'
>;

const startWay = ({ state, here, there, risks }: Part): SetupWay => {
  if (state === 'both') return 'choose';
  const isGone = state === 'mine' ? !here : !there;
  if (isGone || risks.length > 0) return 'skip';
  return state === 'mine' ? 'send' : 'take';
};

/** What you chose for another version of the part does not count. */
export const readWay = (part: Part, ways: SetupWays): SetupWay => {
  const chosen = ways[part.id];
  return chosen?.seen === part.seen ? chosen.way : startWay(part);
};

/** What a click on the middle button changes it to. */
export const nextWay = (
  { state }: Pick<Part, 'state'>,
  way: SetupWay
): SetupWay => {
  if (state === 'both') {
    // The first choice is made in the side panel, next to the differences.
    const next: Record<SetupWay, SetupWay> = {
      choose: 'choose',
      send: 'take',
      take: 'skip',
      skip: 'send',
    };
    return next[way];
  }
  if (way !== 'skip') return 'skip';
  return state === 'mine' ? 'send' : 'take';
};

/** You have to read it before you choose. */
export const needsReading = ({ risks }: Pick<Part, 'risks'>, way: SetupWay) =>
  way === 'choose' || (way === 'take' && risks.length > 0);

export const splitByWay = <T extends Part>(parts: T[], ways: SetupWays) => {
  const pick = (wanted: SetupWay) =>
    parts.filter((part) => readWay(part, ways) === wanted);
  return { send: pick('send'), take: pick('take') };
};
