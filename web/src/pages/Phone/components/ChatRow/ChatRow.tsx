import type { ChatSummarySchema, OpenChatSchema } from '~shared/contract';

/** Made once: one for each row is what makes long lists slow. */
const CLOCK = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
});

type Props = {
  chat: ChatSummarySchema;
  /** Missing when nothing runs in it. */
  running: OpenChatSchema | undefined;
  /** It is open next to the list. */
  isOpen: boolean;
  onOpen: () => void;
};

export const ChatRow = ({ chat, running, isOpen, onOpen }: Props) => (
  <li>
    <button
      type='button'
      className='phone-row'
      aria-current={isOpen}
      onClick={onOpen}
    >
      <span>
        <b>{chat.title || chat.first}</b>
        <span>
          {running?.asking && <strong>Waiting for you, </strong>}
          {running?.busy && !running.asking && 'Working, '}
          {chat.projectName}
        </span>
      </span>
      <time className='phone-number'>{CLOCK.format(chat.lastUsed)}</time>
    </button>
  </li>
);
