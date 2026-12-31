import type { SetupWay } from '~/utils/setupWays';
import type { SetupPartSchema, VisibilitySchema } from '~shared/contract';

export const PART_STATES: Record<SetupPartSchema['state'], string> = {
  mine: 'Changed here',
  theirs: 'New in the repo',
  both: 'Changed on both sides',
};

export const READERS: Record<VisibilitySchema, string> = {
  public: 'It is public, so everybody can read it.',
  private: 'It is private, so only people with access can read it.',
  unknown: "Debrief doesn't know if it is public.",
};

export const WAYS: Record<SetupWay, string> = {
  send: 'Send →',
  take: '← Take over',
  skip: 'Not now',
  choose: 'Choose',
};
