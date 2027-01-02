import type { MouseEvent } from 'react';

import { Problem } from '~/components/Problem/Problem';
import { useTicketAction } from '~/hooks/queries/boardQueries';
import { useAnswerAsk } from '~/hooks/queries/chatQueries';
import { useFocusBack } from '~/hooks/useFocusBack';
import type { Answer } from '~/utils/chooseAnswer';

type Props = {
  project: string;
  ticket: number;
  answer: Answer;
  /** Stops a click that was meant for what stood here before. */
  keepSteady: (event: MouseEvent) => void;
  onChosen: () => void;
  onMerged: () => void;
  onChanges: () => void;
  /** `isOwn`: you want to type an answer of your own. */
  onComms: (isOwn: boolean) => void;
};

export const TicketAnswer = ({
  project,
  ticket,
  answer,
  keepSteady,
  onChosen,
  onMerged,
  onChanges,
  onComms,
}: Props) => {
  const reply = useAnswerAsk();
  const merge = useTicketAction(project, onMerged);
  useFocusBack(merge.isPending);

  return (
    <div className='ticket-answer'>
      <fieldset
        aria-label={`Ticket ${ticket}`}
        disabled={reply.isPending || reply.isSuccess || merge.isPending}
        onClickCapture={keepSteady}
      >
        {answer.kind === 'options' && (
          <>
            {answer.question.options.map(({ label, description }) => (
              <button
                key={label}
                type='button'
                className='button'
                title={description || undefined}
                onClick={() => {
                  const answers = { [answer.question.question]: label };
                  const { askId } = answer;
                  reply.mutate({ askId, choice: 'once', answers });
                  onChosen();
                }}
              >
                {label}
              </button>
            ))}
            <button
              type='button'
              className='button line'
              onClick={() => onComms(true)}
            >
              Something else
            </button>
          </>
        )}
        {answer.kind === 'merge' && (
          <>
            <button
              type='button'
              className='button'
              onClick={() => merge.mutate({ action: 'mergeTicket', ticket })}
            >
              Merge
            </button>
            <button type='button' className='button line' onClick={onChanges}>
              See changes
            </button>
          </>
        )}
        {answer.kind === 'comms' && (
          <button
            type='button'
            className='button'
            onClick={() => onComms(false)}
          >
            Answer
          </button>
        )}
      </fieldset>
      {reply.error && (
        <Problem text='Your answer did not arrive.' error={reply.error} />
      )}
      {merge.error && (
        <Problem text='It could not be merged.' error={merge.error} />
      )}
    </div>
  );
};
