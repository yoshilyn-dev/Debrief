import { useState } from 'react';

import { Feed } from '../../../Office/components/Chat/components/Feed/Feed';
import { LiveReply } from '../../../Office/components/Chat/components/LiveReply/LiveReply';
import { Status } from '../../../Office/components/Chat/components/Status/Status';
import { Answer } from '../Answer/Answer';
import { Icon } from '../Icon/Icon';
import { Missing } from '../Missing/Missing';
import { SayBox } from '../SayBox/SayBox';

import { Problem } from '~/components/Problem/Problem';
import {
  useChatQuery,
  useListedChat,
  useSendMessage,
  useStopChat,
} from '~/hooks/queries/chatQueries';
import { useConnection } from '~/hooks/useConnection';
import { useSteadyClicks } from '~/hooks/useSteadyClicks';
import { nameMaker } from '~shared/makers';

type Props = { chatId: string; onBack: () => void };

export const ChatScreen = ({ chatId, onBack }: Props) => {
  const { status } = useConnection();
  const { data: chat, ...query } = useChatQuery(chatId);
  const { data: listed } = useListedChat(chatId);
  const sendMessage = useSendMessage();
  const stop = useStopChat();
  const [sent, setSent] = useState(0);
  const asks = chat?.asks ?? [];
  const keepSteady = useSteadyClicks(asks.map(({ id }) => id).join());
  const who = nameMaker(chat?.maker ?? 'claude');
  const isOnline = status === 'online';

  return (
    <>
      <header className='phone-head phone-chat-head'>
        <button
          type='button'
          className='phone-icon'
          aria-label='Back'
          onClick={onBack}
        >
          <Icon name='back' />
        </button>
        <h1>{chat?.title || listed?.title || listed?.first || 'Chat'}</h1>
        {chat?.busy && (
          <button
            type='button'
            className='button second'
            disabled={stop.isPending || !isOnline}
            onClick={() => stop.mutate(chatId)}
          >
            Stop
          </button>
        )}
      </header>
      {stop.error && (
        <Problem text='It could not be stopped.' error={stop.error} />
      )}
      {chat && query.error && isOnline && (
        <Problem
          text='This chat could not be read again.'
          error={query.error}
          onRetry={query.refetch}
        />
      )}
      {chat ? (
        <Feed items={chat.items} sent={sent}>
          <LiveReply chatId={chatId} />
          {asks.length > 0 && (
            <div className='phone-cards' onClickCapture={keepSteady}>
              {asks.map((ask) => (
                <article
                  key={ask.id}
                  className='phone-card'
                  aria-label={`${who} needs your answer`}
                >
                  <Answer
                    ask={ask}
                    who={who}
                    checkWaiting={async () => {
                      const { data } = await query.refetch();
                      return (
                        data?.asks.some(({ id }) => id === ask.id) ?? false
                      );
                    }}
                  />
                </article>
              ))}
            </div>
          )}
          {chat.busy && (
            <Status pose={asks.length ? 'ask' : 'work'} answered={false} />
          )}
        </Feed>
      ) : (
        <div className='phone-scroll'>
          <Missing
            loading='Opening the chat'
            failed='The chat could not be opened'
            error={query.isFetching ? null : query.error}
            onRetry={query.refetch}
          />
        </div>
      )}
      {chat && (
        <SayBox
          name={`chat ${chatId}`}
          placeholder={`Message ${who}`}
          onSend={async (text) => {
            await sendMessage.mutateAsync({ chatId, text, images: [] });
            setSent((count) => count + 1);
            return '';
          }}
        />
      )}
    </>
  );
};
