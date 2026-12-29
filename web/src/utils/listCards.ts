import { moveSection, splitSections } from '~shared/sections/sections';

export type Card = {
  /** Its place in `splitSections`. */
  index: number;
  title: string;
  body: string;
  canUp: boolean;
  canDown: boolean;
};

/** The sections you can change one by one. */
export const listCards = (md: string): Card[] =>
  splitSections(md).flatMap(({ kind, title, body }, index) =>
    kind === 'card'
      ? {
          ...{ index, title, body },
          canUp: moveSection(md, index, -1) !== md,
          canDown: moveSection(md, index, 1) !== md,
        }
      : []
  );
