import { joinWords } from './joinWords';
import { nameSetupPart } from './nameSetupPart';
import type { SetupDone, SetupWork } from './sendAndTake';

import type { SetupPartSchema } from '~shared/contract';

type Props = {
  status: 'idle' | 'pending' | 'success' | 'error';
  variables?: Pick<SetupWork, 'send' | 'take' | 'branch'>;
  data?: SetupDone;
  error?: Error | null;
};

const nameAll = (parts: SetupPartSchema[]) =>
  joinWords(parts.map((part) => nameSetupPart(part).name));

/** What was done, and in `problems` what was not and why. */
export const describeSent = ({
  status,
  variables,
  data,
  error,
}: Props): { done: string; problems: string[] } => {
  const say = (done: string, problems: string[] = []) => ({ done, problems });
  if (!variables || status === 'idle') return say('');
  const { send, take, branch } = variables;
  if (status === 'pending') {
    return say(
      send.length > 0
        ? 'Debrief is sending. This can take two minutes.'
        : 'Debrief is taking it over.'
    );
  }
  if (!data) return say('', error ? [error.message] : []);

  const { stopped, sendError, takeError } = data;
  if (stopped) return say('', [stopped]);
  const isMixed = send.length > 0 && take.length > 0;
  const done: string[] = [];
  const problems: string[] = [];
  if (sendError) {
    // Not "was not sent": it can be that nobody knows if it arrived.
    problems.push(
      isMixed
        ? `Sending ${nameAll(send)} to ${branch}: ${sendError}`
        : sendError
    );
  } else if (send.length > 0) {
    done.push(`Sent to ${branch}: ${nameAll(send)}.`);
  }
  if (takeError) {
    problems.push(
      isMixed ? `Not taken over: ${nameAll(take)}. ${takeError}` : takeError
    );
  } else if (take.length > 0) {
    done.push(
      `Taken over: ${nameAll(take)}. The setup from before is under Earlier setups.`
    );
  }
  return say(done.join(' '), problems);
};
