import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from 'react';

import { Ask } from '../Chat/components/Ask/Ask';
import { Feed } from '../Chat/components/Feed/Feed';
import { LiveReply } from '../Chat/components/LiveReply/LiveReply';
import { Message } from '../Chat/components/Message/Message';
import { Status } from '../Chat/components/Status/Status';

import { BackBar } from '~/components/BackBar/BackBar';
import { ClaudeFirst } from '~/components/ClaudeFirst/ClaudeFirst';
import { Problem } from '~/components/Problem/Problem';
import {
  useChatQuery,
  useCloseTrial,
  useSendTrial,
  useStartTrial,
  useStopChat,
} from '~/hooks/queries/chatQueries';
import { useSetupQuery } from '~/hooks/queries/setupQueries';
import { chooseMascot } from '~/utils/chooseMascot';
import { explainError } from '~/utils/explainError';
import { putBack } from '~/utils/putBack';
import { EMPTY_DRAFT } from '~/utils/readDrafts';
import type { ChatItem } from '~shared/contract';
import { needsClaude } from '~shared/makers';
import { nameAgent } from '~shared/nameAgent';

type Sending = { id: number; text: string; after: number };

const NO_ITEMS: ChatItem[] = [];

type Props = {
  project: string;
  agent: string;
  /** It goes on while you look at something else. */
  hidden: boolean;
  onStartOver: () => void;
  onClose: () => void;
};

export const TryChat = ({
  project,
  agent,
  hidden,
  onStartOver,
  onClose,
}: Props) => {
  const [chatId, setChatId] = useState<string | null>(null);
  const { data: setup } = useSetupQuery(project);
  const { data: chat, ...read } = useChatQuery(chatId);
  const startTrial = useStartTrial();
  const sendTrial = useSendTrial();
  const { mutate: closeTrial } = useCloseTrial();
  const stop = useStopChat();
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [sending, setSending] = useState<Sending[]>([]);
  const [sent, setSent] = useState(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const started = useRef<string | null>(null);
  const isGone = useRef(false);
  const focusInput = () => input.current?.focus();

  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
      if (started.current) closeTrial(started.current);
    };
  }, [closeTrial]);

  const name = nameAgent(agent);
  const { text, problem } = draft;
  const items = chat?.items ?? NO_ITEMS;
  const asks = chat?.asks ?? [];
  const [ask] = asks;
  const waiting = sending.filter(
    ({ text, after }) =>
      !items
        .slice(after)
        .some((item) => item.kind === 'you' && item.text === text)
  );
  const busy = chat?.busy ?? false;
  const pose = asks.length ? 'ask' : busy || waiting.length ? 'work' : 'idle';

  const send = async (words: string) => {
    if (chatId) {
      await sendTrial.mutateAsync({ chatId, text: words });
      return;
    }
    const { chatId: id } = await startTrial.mutateAsync({
      project,
      name: agent,
      text: words,
    });
    if (isGone.current) {
      closeTrial(id);
      return;
    }
    started.current = id;
    setChatId(id);
  };

  const isReady = chatId ? Boolean(chat) : !startTrial.isPending;
  const canSend = isReady && text.trim() !== '';
  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSend) return;
    const words = text.trim();
    const id = sent + 1;
    const forget = () =>
      setSending((all) => all.filter((one) => one.id !== id));
    setSent(id);
    setSending((all) => [...all, { id, text: words, after: items.length }]);
    setDraft(EMPTY_DRAFT);
    try {
      await send(words);
      // The first one stays until the new chat has been read.
      if (chatId) forget();
    } catch (error) {
      forget();
      setDraft((now) => ({
        ...now,
        ...putBack({ text: words, pictures: [] }, now),
        problem: explainError(error),
      }));
    }
  };
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key !== 'Enter' || event.shiftKey) return;
    event.preventDefault();
    submit();
  };

  return (
    <section
      className='chat'
      aria-label={`Test chat with ${name}`}
      hidden={hidden}
    >
      <header className='chat-head'>
        <BackBar to={name} onBack={onClose} />
        <h2 title={name}>{`Try ${name}`}</h2>
        {chatId && (
          <button type='button' className='button line' onClick={onStartOver}>
            Start over
          </button>
        )}
      </header>
      <Feed key={chat ? 'chat' : 'empty'} items={items} sent={sent}>
        {!chatId && !waiting.length && (
          <p className='note'>
            This uses the saved version of the agent. It can read the project,
            but it changes nothing. The chat is gone once you go back.
          </p>
        )}
        {read.isError && !chat && (
          <Problem
            text='This chat could not be opened.'
            error={read.error}
            onRetry={read.refetch}
          />
        )}
        {chatId && <LiveReply chatId={chatId} />}
        {waiting.map(({ id, text }) => (
          <Message key={id} text={text} images={0} />
        ))}
        {ask && (
          <Ask
            key={ask.id}
            ask={ask}
            who={name}
            more={asks.length - 1}
            onAnswered={focusInput}
          />
        )}
      </Feed>
      <div className='composer-area'>
        {needsClaude(problem) ? (
          <ClaudeFirst />
        ) : (
          problem && <Problem text={problem} />
        )}
        <Status
          mascot={chooseMascot(agent, setup?.flow)}
          pose={pose}
          answered={items.at(-1)?.kind === 'claude'}
          onStop={
            busy && chatId
              ? () => {
                  stop.mutate(chatId, {
                    onError: (error) =>
                      setDraft((now) => ({
                        ...now,
                        problem: explainError(error),
                      })),
                  });
                  focusInput();
                }
              : undefined
          }
        />
        <form className='composer' onSubmit={submit}>
          <textarea
            ref={input}
            rows={1}
            aria-label='Message'
            placeholder={`Message ${name}`}
            value={text}
            onChange={({ target }) =>
              setDraft((now) => ({ ...now, text: target.value, problem: '' }))
            }
            onKeyDown={handleKeyDown}
          />
          <div className='composer-row'>
            <div />
            <div>
              <button type='submit' className='button' disabled={!canSend}>
                Send
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
};
