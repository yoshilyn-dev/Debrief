import { joinWords } from './joinWords';
import { nameSetupPart } from './nameSetupPart';
import type { SharedDraft } from './sharedWays';

import type {
  RequestPayload,
  RequestResult,
  SharedPartSchema,
} from '~shared/contract';

export type SharedWork = Pick<
  RequestPayload<'bringFromShared'>,
  'choices' | 'message' | 'agreed'
> & {
  /** What you had chosen and typed, for when you come back to the tab. */
  draft: SharedDraft;
  brought: Pick<SharedPartSchema, 'kind' | 'name'>[];
  branch: string;
  shared: string;
};

type Props = {
  status: 'idle' | 'pending' | 'success' | 'error';
  variables?: Pick<SharedWork, 'brought' | 'branch' | 'shared'>;
  data?: RequestResult['bringFromShared'];
  error?: Error | null;
};

/** What was done, and in `problem` why it was not. */
export const describeBrought = ({
  status,
  variables,
  data,
  error,
}: Props): { done: string; problem: string } => {
  const say = (done: string, problem = '') => ({ done, problem });
  if (!variables || status === 'idle') return say('');
  const { brought, branch, shared } = variables;
  if (status === 'pending') {
    return say(
      `Debrief is ${brought.length > 0 ? 'bringing it in' : 'keeping yours'}. This can take two minutes.`
    );
  }
  if (!data) return say('', error?.message);
  if (!data.sent) return say('', data.why);
  if (!brought.length) {
    return say(
      `Your own parts stay in ${branch}. Debrief asks again only when ${shared} changes them again.`
    );
  }
  const names = joinWords(brought.map((part) => nameSetupPart(part).name));
  return say(
    `Brought into ${branch}: ${names}. This project gets it when you take it over.`
  );
};
