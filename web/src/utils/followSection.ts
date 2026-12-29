import { splitSections } from '~shared/sections/sections';

/** Where a section went when the text of the `changed` one was. Or -1. */
export const followSection = (
  before: string,
  after: string,
  changed: number,
  index: number
): number => {
  const old = splitSections(before);
  const now = splitSections(after);
  const at = index < changed ? index : index + now.length - old.length;
  return now[at] && now[at].raw === old[index]?.raw ? at : -1;
};
