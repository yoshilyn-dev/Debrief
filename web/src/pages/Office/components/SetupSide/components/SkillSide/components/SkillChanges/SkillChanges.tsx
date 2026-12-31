import { useMemo } from 'react';

import { compareTexts } from '~/utils/compareTexts';
import type { SkillUpdateSchema } from '~shared/contract';

const KINDS = { added: 'New', changed: 'Changed', removed: 'Gone' };
const MARKS = { same: ' ', gone: '−', new: '+' };

type ChangeProps = {
  change: SkillUpdateSchema['changes'][number];
  kinds: typeof KINDS;
};

const SkillChange = ({ change, kinds }: ChangeProps) => {
  const { path, kind, before, after } = change;
  const isText = (kind === 'removed' ? before : after) !== null;
  const parts = useMemo(
    () => compareTexts(before ?? '', after ?? ''),
    [before, after]
  );

  return (
    <li className='file'>
      <p>
        <code>{path}</code>
        <small>{kinds[kind]}</small>
      </p>
      {!isText && (
        <small>It is big or not plain text, so it is not shown.</small>
      )}
      {isText && !parts.length && (
        <small>
          {kind === 'changed' ? 'No line of text changed.' : 'It is empty.'}
        </small>
      )}
      {isText && parts.length > 0 && (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard has to be able to scroll it
        <pre className='change' tabIndex={0}>
          {parts.map(({ kind, lines }, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the lines never change place
            <span key={index} className={kind}>
              {lines
                .map((line) =>
                  kind === 'place' ? `${line}\n` : `${MARKS[kind]} ${line}\n`
                )
                .join('')}
            </span>
          ))}
        </pre>
      )}
    </li>
  );
};

type Props = {
  changes: SkillUpdateSchema['changes'];
  /** What each kind of change is called. */
  kinds?: typeof KINDS;
};

/** Always plain text: a skill can come from somebody else. */
export const SkillChanges = ({ changes, kinds = KINDS }: Props) => (
  <ul className='skill-files'>
    {changes.map((change) => (
      <SkillChange key={change.path} change={change} kinds={kinds} />
    ))}
  </ul>
);
