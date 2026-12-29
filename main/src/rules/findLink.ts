import { join } from 'node:path';

import { findKind } from '../skills/readFolder';

/**
 * The first link on the way to a file in the project, or null. A project can
 * come from anybody, and a link in it can lead anywhere.
 */
export const findLink = async (project: string, path: string) => {
  const names = path.split('/');
  for (const at of names.keys()) {
    const part = names.slice(0, at + 1).join('/');
    if ((await findKind(join(project, part))) === 'link') return part;
  }
  return null;
};
