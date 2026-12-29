import { keepEol } from '~shared/sections/sections';

type Props = {
  before: string;
  text: string;
  onText: (text: string) => void;
};

export const WholeFile = ({ before, text, onText }: Props) => (
  <textarea
    className='agent-text whole'
    aria-label='Whole file'
    spellCheck={false}
    value={text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')}
    onChange={({ target }) => onText(keepEol(before, target.value))}
  />
);
