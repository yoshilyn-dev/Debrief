import { Sections } from '../../../Sections/Sections';

import { useTyped } from '~/hooks/useTyped';
import { hasTop } from '~/utils/hasTop';
import { changeAgentFile } from '~shared/agents/changeAgentFile';
import { readAgent } from '~shared/agents/readAgent';

type Props = { text: string; onText: (text: string) => void };

export const AgentWork = ({ text, onText }: Props) => {
  const about = useTyped(text, onText);

  return (
    <>
      {hasTop(text) && (
        <label className='agent-about'>
          <b>Description</b>
          <small>
            Other agents read it to choose who gets a ticket. It follows the
            first line below, unless you write your own.
          </small>
          <textarea
            className='agent-text'
            rows={2}
            value={about.typed ?? readAgent(text).description}
            onChange={({ target }) =>
              about.type(target.value, (before) =>
                changeAgentFile(before, { description: target.value })
              )
            }
          />
        </label>
      )}
      <Sections title='What it knows and does' text={text} onText={onText} />
    </>
  );
};
