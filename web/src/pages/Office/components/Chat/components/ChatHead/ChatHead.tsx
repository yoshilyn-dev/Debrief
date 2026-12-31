import { BackBar } from '~/components/BackBar/BackBar';
import { EFFORT_TEXT } from '~/constants/efforts';
import { nameModel } from '~/utils/nameModel';
import type { RunningWith } from '~shared/contract';

type Props = {
  title: string;
  projectName: string;
  running: RunningWith | null;
  onProject: () => void;
  /** Where the way back goes. */
  back: string;
  onBack: () => void;
  onNewChat?: () => void;
};

export const ChatHead = ({
  title,
  projectName,
  running,
  onProject,
  back,
  onBack,
  onNewChat,
}: Props) => (
  <header className='chat-head'>
    <BackBar to={back} onBack={onBack} />
    <h2 title={title}>{title}</h2>
    {onNewChat && (
      <button type='button' className='button line' onClick={onNewChat}>
        New chat
      </button>
    )}
    <p>
      <button type='button' className='link' onClick={onProject}>
        {projectName}
      </button>
      {running && (
        <span>
          {`Running ${nameModel(running.model)}`}
          {running.effort && `, ${EFFORT_TEXT[running.effort].name} effort`}
        </span>
      )}
    </p>
  </header>
);
