import { Servers } from './components/Servers/Servers';

import { Chips } from '~/components/Chips/Chips';
import { ModelFields } from '~/components/ModelFields/ModelFields';
import { MAY } from '~/constants/agents';
import { useTyped } from '~/hooks/useTyped';
import { hasTop } from '~/utils/hasTop';
import { toAgentName } from '~/utils/toAgentName';
import { changeAgentFile } from '~shared/agents/changeAgentFile';
import { MOST_TURNS } from '~shared/agents/mostTurns';
import { readAgent } from '~shared/agents/readAgent';
import { nameAgent } from '~shared/nameAgent';

const MOST_DIGITS = 4;

type Props = {
  project: string;
  /** What the saved file says. */
  before: string;
  text: string;
  onText: (text: string) => void;
};

export const AgentSettings = ({ project, before, text, onText }: Props) => {
  const { name, model, effort, may, maxTurns } = readAgent(text);
  const title = useTyped(text, onText);
  const turns = useTyped(text, onText);
  if (!hasTop(text)) {
    return (
      <p className='shared'>
        The top part of the file can’t be read, and the settings are in there.
        Fix it under Whole file.
      </p>
    );
  }
  const change = (changes: Parameters<typeof changeAgentFile>[1]) =>
    onText(changeAgentFile(text, changes));

  return (
    <>
      <label className='field'>
        <span>Name</span>
        <input
          type='text'
          maxLength={60}
          spellCheck={false}
          value={title.typed ?? nameAgent(name)}
          onChange={({ target }) =>
            title.type(target.value, (before) =>
              changeAgentFile(before, { name: toAgentName(target.value) })
            )
          }
        />
      </label>
      <ModelFields model={model} effort={effort} onChange={change} />
      <label className='field across'>
        <span>Most turns in one run</span>
        <input
          type='text'
          inputMode='numeric'
          placeholder={String(MOST_TURNS)}
          maxLength={MOST_DIGITS}
          value={turns.typed ?? maxTurns ?? ''}
          onChange={({ target }) => {
            const digits = target.value.replace(/\D/g, '');
            turns.type(digits, (before) =>
              changeAgentFile(before, { maxTurns: Number(digits) || null })
            );
          }}
        />
        <small>Empty means {MOST_TURNS}.</small>
      </label>
      <Chips
        label='Allowed to'
        options={MAY}
        chosen={may}
        onChange={(may) => change({ may })}
      />
      <Servers
        project={project}
        before={before}
        text={text}
        onChange={(servers) => change({ servers })}
      />
    </>
  );
};
