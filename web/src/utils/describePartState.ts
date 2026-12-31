import type { SetupPartSchema } from '~shared/contract';

type State = SetupPartSchema['state'];

const STATES: Record<State, string> = {
  mine: 'Changed here',
  theirs: 'Changed in the repo',
  both: 'Changed on both sides',
};

/** Who changed a part since both sides were the same. */
export const describePartState = (state: State, here: boolean): string =>
  state === 'theirs' && !here ? 'New in the repo' : STATES[state];
