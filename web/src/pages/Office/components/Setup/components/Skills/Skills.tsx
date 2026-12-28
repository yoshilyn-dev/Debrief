import { useState } from 'react';

import { Mine } from './components/Mine/Mine';
import { MineTools } from './components/MineTools/MineTools';
import { Online } from './components/Online/Online';
import { OnlineTools } from './components/OnlineTools/OnlineTools';

import {
  type OpenSkill,
  SKILL_VIEWS,
  type SkillView,
} from '~/constants/setupTabs';
import type { FlowSchema } from '~shared/board';

type Props = {
  project: string;
  flow: FlowSchema | undefined;
  open: OpenSkill;
  onOpen: (open: OpenSkill) => void;
};

export const Skills = ({ project, flow, open, onOpen }: Props) => {
  const [view, setView] = useState<SkillView>(
    open?.kind === 'online' ? 'online' : 'mine'
  );
  const [text, setText] = useState('');
  const [onlineText, setOnlineText] = useState('');
  const [asked, setAsked] = useState('');

  return (
    <>
      <div className='route-bar skills-bar'>
        <h2>Skills</h2>
        <nav className='tabs' aria-label='Skills'>
          {SKILL_VIEWS.map(({ id, name }) => (
            <button
              key={id}
              type='button'
              aria-current={id === view && 'true'}
              onClick={() => setView(id)}
            >
              {name}
            </button>
          ))}
        </nav>
        {view === 'mine' ? (
          <MineTools
            project={project}
            text={text}
            onText={setText}
            onOpen={onOpen}
          />
        ) : (
          <OnlineTools
            text={onlineText}
            onText={setOnlineText}
            onSearch={setAsked}
          />
        )}
      </div>
      {view === 'mine' ? (
        <Mine
          project={project}
          text={text}
          flow={flow}
          open={open}
          onOpen={onOpen}
        />
      ) : (
        <Online asked={asked} open={open} onOpen={onOpen} />
      )}
    </>
  );
};
