import { joinWords } from './joinWords';

import type { AgentSchema } from '~shared/board';
import { nameAgent } from '~shared/nameAgent';

type Agent = Pick<AgentSchema, 'name' | 'reads'>;

/** Who else has the file in "Read first", as words. Empty when nobody has. */
export const nameOtherReaders = (
  agents: Agent[],
  name: string,
  path: string
): string =>
  joinWords(
    agents
      .filter((each) => each.name !== name && each.reads.includes(path))
      .map((each) => nameAgent(each.name))
  );
