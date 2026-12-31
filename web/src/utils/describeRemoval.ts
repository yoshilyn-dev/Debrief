import type { SetupPartSchema } from '~shared/contract';

type Part = Pick<SetupPartSchema, 'state' | 'here' | 'there'>;

/** What choosing a deleted part does. Empty when it is on both sides, or new. */
export const describeRemoval = ({ state, here, there }: Part): string => {
  if (!here && state !== 'theirs') {
    const choice = state === 'both' ? 'this project stays' : 'you send that';
    return `It is removed in this project. If ${choice}, it is deleted in the repo too.`;
  }
  if (!there && state !== 'mine') {
    const choice = state === 'both' ? 'the repo stays' : 'you take that over';
    return `It is removed in the repo. If ${choice}, it is deleted here too. Debrief keeps your setup of now first.`;
  }
  return '';
};
