import { z } from 'zod';

import { isSame } from '../isInside';

import type { Reply, RequestName, RequestResult } from '~shared/contract';

const FREE = [
  ...['listProjects', 'listBoards', 'usage', 'models'],
  ...['answerAsk', 'phoneLooking'],
];
const IN_PROJECT = [
  ...['readBoard', 'listTickets', 'readTicket', 'ticketChanges'],
  ...['createTicket', 'messageTicket', 'passTicket', 'retryTicket'],
  ...['stopTicket', 'pauseBoard', 'continueBoard', 'mergeTicket'],
];

const projectSchema = z.looseObject({ project: z.string() });
const askSchema = z.looseObject({
  askId: z.string(),
  // "Always" changes what an agent may do from then on.
  choice: z.enum(['once', 'no']),
});

type Props = {
  answer: <N extends RequestName>(
    name: N,
    payload: unknown
  ) => Promise<Reply<RequestResult[N]>>;
  /** The projects on your list that you trust. */
  listTrusted: () => Promise<string[]>;
  /** The project whose agent asks this. */
  findAsking: (askId: string) => string | undefined;
};

const refuse = (message: string) => ({ error: { message } });
const NOT_ALLOWED = refuse('That request is not allowed.');
const NOT_YOURS = refuse('Add this project on the computer and trust it.');
const NOT_WAITING = refuse('Nobody is waiting for this answer.');

/** Everything a phone may ask. The rest is refused here, whatever it sends. */
export const createRemoteAnswer = (props: Props) => {
  const { answer, listTrusted, findAsking } = props;
  const findTrusted = async (project: string) => {
    const trusted = await listTrusted();
    return trusted.find((path) => isSame(path, project));
  };

  const answerFree = async (name: string, payload: unknown) => {
    if (name === 'listBoards') {
      const reply = await answer('listBoards', payload);
      if ('error' in reply) return reply;
      const trusted = await listTrusted();
      const result = reply.result.filter(({ project }) =>
        trusted.some((path) => isSame(path, project))
      );
      return { result };
    }
    if (name === 'answerAsk') {
      const ask = askSchema.safeParse(payload);
      if (!ask.success) return NOT_ALLOWED;
      // Only the board: a chat can ask too, and is not for the phone.
      const project = findAsking(ask.data.askId);
      if (!project) return NOT_WAITING;
      if (!(await findTrusted(project))) return NOT_YOURS;
    }
    return answer(name as RequestName, payload);
  };

  return async (name: string, payload: unknown): Promise<Reply<unknown>> => {
    if (FREE.includes(name)) return answerFree(name, payload);
    if (!IN_PROJECT.includes(name)) return NOT_ALLOWED;
    const asked = projectSchema.safeParse(payload);
    if (!asked.success) return NOT_ALLOWED;
    const project = await findTrusted(asked.data.project);
    if (!project) return NOT_YOURS;
    // Your spelling of the folder, not the one from the phone.
    return answer(name as RequestName, { ...asked.data, project });
  };
};
