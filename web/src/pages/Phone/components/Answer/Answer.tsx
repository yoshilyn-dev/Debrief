import { useState } from 'react';

import { QuestionAsk } from '../../../Office/components/Chat/components/QuestionAsk/QuestionAsk';

import { Markdown } from '~/components/Markdown/Markdown';
import { Problem } from '~/components/Problem/Problem';
import { useBoardQuery } from '~/hooks/queries/boardQueries';
import { useAnswerAsk } from '~/hooks/queries/chatQueries';
import { useConnection } from '~/hooks/useConnection';
import { explainError } from '~/utils/explainError';
import type { AskSchema, RequestPayload } from '~shared/contract';

type Props = { project: string; ask: AskSchema; who: string };

export const Answer = ({ project, ask, who }: Props) => {
  const { status } = useConnection();
  const { refetch } = useBoardQuery(project);
  const { mutateAsync } = useAnswerAsk();
  const [isBusy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const send = async (reply: Omit<RequestPayload<'answerAsk'>, 'askId'>) => {
    setBusy(true);
    setProblem('');
    try {
      await mutateAsync({ askId: ask.id, ...reply });
    } catch (error) {
      // Answered somewhere else already, and then this card just goes away.
      const { data: board } = await refetch();
      if (!board?.asks.some((each) => each.ask.id === ask.id)) return;
      setProblem(explainError(error));
      setBusy(false);
    }
  };

  return (
    <fieldset className='ask' disabled={isBusy || status !== 'online'}>
      {ask.kind === 'question' ? (
        <QuestionAsk ask={ask} onAnswer={send} />
      ) : (
        <>
          {ask.kind === 'permission' ? (
            <>
              <h3>{ask.title}</h3>
              {ask.about && <p>{ask.about}</p>}
              <pre className='exactly'>{ask.detail}</pre>
            </>
          ) : (
            <>
              <h3>{`${who} has a plan`}</h3>
              <Markdown text={ask.plan} />
            </>
          )}
          <div className='buttons'>
            <button
              type='button'
              className='button second'
              onClick={() => send({ choice: 'no' })}
            >
              No
            </button>
            <button
              type='button'
              className='button'
              onClick={() => send({ choice: 'once' })}
            >
              Allow once
            </button>
          </div>
        </>
      )}
      {problem && <Problem text={`Your answer did not arrive. ${problem}`} />}
    </fieldset>
  );
};
