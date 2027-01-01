import { type UIEvent, useDeferredValue, useMemo, useState } from 'react';

import { ChatRow } from '../ChatRow/ChatRow';
import { Choose } from '../Choose/Choose';
import { Missing } from '../Missing/Missing';
import { Quiet } from '../Quiet/Quiet';
import { SayBox } from '../SayBox/SayBox';

import { Problem } from '~/components/Problem/Problem';
import {
  useChatsQuery,
  useOpenChatsQuery,
  useStartChat,
} from '~/hooks/queries/chatQueries';
import { useConnection } from '~/hooks/useConnection';
import { filterChats } from '~/utils/filterChats';
import { groupByDay } from '~/utils/groupByDay';
import { isNearEnd } from '~/utils/isNearEnd';
import { listChatProjects } from '~/utils/listChatProjects';
import type { ChatSummarySchema, ProjectSchema } from '~shared/contract';

const AT_ONCE = 60;
const NO_CHATS: ChatSummarySchema[] = [];

type Props = {
  /** Where a new chat starts. */
  project: string | undefined;
  projects: ProjectSchema[];
  /** The chat next to the list. */
  openId: string | null;
  onProject: (path: string) => void;
  onOpen: (chatId: string) => void;
};

export const ChatList = (props: Props) => {
  const { project, projects, openId, onProject, onOpen } = props;
  const { status } = useConnection();
  const { data, ...query } = useChatsQuery();
  const chats = data ?? NO_CHATS;
  const openChats = useOpenChatsQuery();
  const startChat = useStartChat();
  const [find, setFind] = useState('');
  const [picked, setPicked] = useState('');
  const [count, setCount] = useState(AT_ONCE);
  const shownFind = useDeferredValue(find);

  const options = useMemo(() => listChatProjects(chats), [chats]);
  // The last chat of a project can be gone.
  const only = options.some(({ value }) => value === picked) ? picked : '';
  const found = useMemo(
    () => filterChats(chats, shownFind, only),
    [chats, shownFind, only]
  );

  const showMore = ({ currentTarget }: UIEvent) => {
    if (count >= found.length || !isNearEnd(currentTarget)) return;
    setCount(count + AT_ONCE);
  };

  return (
    <>
      {chats.length > 0 && (
        <div className='phone-find'>
          <input
            type='search'
            placeholder='Search your chats'
            aria-label='Search your chats'
            value={find}
            onChange={(event) => {
              setFind(event.target.value);
              setCount(AT_ONCE);
            }}
          />
          <Choose
            label='Show the chats of'
            value={only}
            options={options}
            onChange={(path) => {
              setPicked(path);
              setCount(AT_ONCE);
            }}
          />
        </div>
      )}
      <div
        // Another list starts at the top.
        key={`${shownFind}\n${only}`}
        className='phone-scroll'
        onScroll={showMore}
      >
        {!data && (
          <Missing
            loading='Getting your chats'
            failed='Your chats could not be read'
            error={query.isFetching ? null : query.error}
            onRetry={query.refetch}
          />
        )}
        {data && query.error && status === 'online' && (
          <Problem
            text='Your chats could not be read again.'
            error={query.error}
            onRetry={query.refetch}
          />
        )}
        {data && !found.length && (
          <Quiet title={chats.length ? 'No chat matches that' : 'No chats yet'}>
            <p>
              {chats.length
                ? 'Try another word or another project.'
                : 'Write below to start one. Chats from your computer show up here too.'}
            </p>
          </Quiet>
        )}
        {groupByDay(found, Date.now(), count).map(({ day, chats }) => (
          <section key={day} aria-label={day}>
            <h2 className='phone-label'>{day}</h2>
            <ul>
              {chats.map((chat) => (
                <ChatRow
                  key={chat.id}
                  chat={chat}
                  running={openChats.data?.find(({ id }) => id === chat.id)}
                  isOpen={chat.id === openId}
                  onOpen={() => onOpen(chat.id)}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {project && (
        <SayBox
          name='new chat'
          placeholder='Start a new chat'
          onSend={async (text) => {
            await startChat.mutateAsync(
              { project, text, images: [] },
              // Not called once you have left this list.
              { onSuccess: ({ chatId }) => onOpen(chatId) }
            );
            return 'Your chat has started.';
          }}
        >
          <span>New chat in</span>
          <Choose
            label='Project for the new chat'
            value={project}
            options={projects.map(({ path, name }) => ({ value: path, name }))}
            onChange={onProject}
          />
        </SayBox>
      )}
    </>
  );
};
