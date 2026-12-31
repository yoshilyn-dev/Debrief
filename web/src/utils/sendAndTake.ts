import { explainError } from './explainError';

import type {
  RequestPayload,
  RequestResult,
  SetupPartSchema,
} from '~shared/contract';

export type SetupWork = {
  send: SetupPartSchema[];
  take: SetupPartSchema[];
  branch: string;
  message: string;
  /** What you looked at. */
  commit: string | null;
  mine: string;
  /** You said yes to sending where others may read it. */
  agreed: boolean;
};

export type SetupDone = {
  /** Why nothing at all was done, ready to show. */
  stopped?: string;
  /** Why only this one did not work. */
  sendError?: string;
  takeError?: string;
};

type Ask = {
  send: (
    payload: Omit<RequestPayload<'sendSetup'>, 'project'>
  ) => Promise<RequestResult['sendSetup']>;
  take: (
    payload: Omit<RequestPayload<'takeSetup'>, 'project'>
  ) => Promise<RequestResult['takeSetup']>;
};

const listIds = (parts: SetupPartSchema[]) => parts.map(({ id }) => id);

/** First sends, then takes over from the commit that made. */
export const sendAndTake = async (
  { send, take, message, commit, mine, agreed }: SetupWork,
  ask: Ask
): Promise<SetupDone> => {
  const done: SetupDone = {};
  let from = commit;
  if (send.length > 0) {
    try {
      const reply = await ask.send({
        ids: listIds(send),
        alsoTake: listIds(take),
        message,
        commit,
        mine,
        ...(agreed && { agreed }),
      });
      if (!reply.sent) return { stopped: reply.why };
      from = reply.commit;
    } catch (error) {
      done.sendError = explainError(error);
    }
  }
  // Without a commit there is no branch, so there is nothing to take over.
  if (take.length > 0 && from !== null) {
    try {
      await ask.take({ ids: listIds(take), commit: from, mine });
    } catch (error) {
      done.takeError = explainError(error);
    }
  }
  return done;
};
