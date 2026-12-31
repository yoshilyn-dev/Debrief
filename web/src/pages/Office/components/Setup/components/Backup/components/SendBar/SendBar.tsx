import { useEffect, useRef } from 'react';

import { AskFirst } from '../../../../../SetupSide/components/SkillSide/components/AskFirst/AskFirst';

import { Problem } from '~/components/Problem/Problem';
import { useLastSetupWork, useSetupWork } from '~/hooks/queries/backupQueries';
import { askToSend } from '~/utils/askToSend';
import { describeSent } from '~/utils/describeSent';
import { type SetupWays, splitByWay } from '~/utils/setupWays';
import { writeSendMessage } from '~/utils/writeSendMessage';
import type { SetupRepoSchema } from '~shared/contract';

const LONGEST = 5000;

type Props = {
  project: string;
  repo: SetupRepoSchema;
  ways: SetupWays;
  /** What you typed. Null until you do. */
  message: string | null;
  /** Something else is going on with the repo. */
  isBusy: boolean;
  /** When you last asked for a look, in ms. What was done before is old then. */
  askedAt: number;
  onMessage: (message: string | null) => void;
};

const describeButton = (send: number, take: number) => {
  if (!send) return `Take over ${take}`;
  return take ? `Send ${send} and take over ${take}` : `Send ${send}`;
};

const chooseLook = (isRunning: boolean, done: string, problems: string[]) => {
  if (isRunning) return 'busy';
  if (problems.length > 0) return 'failed';
  return done ? 'worked' : 'ready';
};

export const SendBar = ({
  project,
  repo,
  ways,
  message,
  isBusy,
  askedAt,
  onMessage,
}: Props) => {
  const { branch, commit, mine, mustAgree, visibility, isEmpty, parts } = repo;
  const { mutate } = useSetupWork(project, () => onMessage(null));
  const last = useLastSetupWork(project);
  const note = useRef<HTMLDivElement>(null);
  const wasRunning = useRef(false);
  const isRunning = last?.status === 'pending';
  const { send, take } = splitByWay(parts, ways);
  const isSending = send.length > 0;
  const text = message ?? writeSendMessage(send, isEmpty);
  const words = text.trim();
  const { done, problems } =
    last && last.submittedAt > askedAt
      ? describeSent(last)
      : { done: '', problems: [] };
  const label = describeButton(send.length, take.length);
  const isNothing = !isSending && !take.length;

  useEffect(() => {
    // The button took the focus with it.
    const isLost = document.activeElement === document.body;
    if (wasRunning.current && !isRunning && isLost) note.current?.focus();
    wasRunning.current = isRunning;
  }, [isRunning]);

  if (!parts.length && !done && !problems.length) return null;

  return (
    <footer
      className={`agent-foot send-bar ${chooseLook(isRunning, done, problems)}`}
    >
      <div ref={note} tabIndex={-1} className='send-note'>
        <p role='status'>{done}</p>
        {problems.map((problem) => (
          <Problem key={problem} text={problem} />
        ))}
      </div>
      {isSending && (
        <input
          type='text'
          aria-label='Commit message'
          placeholder='Say what changed'
          maxLength={LONGEST}
          value={text}
          readOnly={isRunning}
          onChange={({ target }) => onMessage(target.value)}
        />
      )}
      {parts.length > 0 &&
        (isNothing || (isSending && !words) ? (
          <button type='button' className='button' disabled>
            {isNothing ? 'Nothing to do' : label}
          </button>
        ) : (
          <AskFirst
            // A yes counts for one press, and for what the button said.
            key={`${label} ${last?.submittedAt}`}
            label={label}
            isRisky={mustAgree && isSending}
            question={askToSend(visibility)}
            yes='Yes, send it'
            isPending={isRunning || isBusy}
            onDo={() =>
              mutate({
                send,
                take,
                branch,
                message: words,
                commit,
                mine,
                agreed: mustAgree && isSending,
              })
            }
          />
        ))}
    </footer>
  );
};
