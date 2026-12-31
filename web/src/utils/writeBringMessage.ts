import { nameSetupPart } from './nameSetupPart';
import { joinFew } from './writeSendMessage';

import type { SharedPartSchema } from '~shared/contract';

/** The commit message, until you write your own. */
export const writeBringMessage = (
  brought: Pick<SharedPartSchema, 'kind' | 'name'>[],
  shared: string
): string =>
  brought.length > 0
    ? `chore: bring in ${joinFew(brought.map((part) => nameSetupPart(part).name))} from ${shared}`
    : `chore: keep my own parts over ${shared}`;
