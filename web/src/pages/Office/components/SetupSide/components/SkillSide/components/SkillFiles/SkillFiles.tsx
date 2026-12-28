import { formatSize } from '~/utils/formatSize';
import type { SkillFileSchema } from '~shared/contract';

type Props = {
  /** Without a text, only the name and the size show. */
  files: (SkillFileSchema & { text?: string | null })[];
};

/** Always plain text: a skill can come from somebody else. */
export const SkillFiles = ({ files }: Props) => (
  <ul className='skill-files'>
    {files.map(({ path, size, text }) => (
      <li key={path}>
        <p>
          <code>{path}</code>
          <small>{formatSize(size)}</small>
        </p>
        {typeof text === 'string' && (
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard has to be able to scroll it
          <pre className='source' tabIndex={0}>
            {text}
          </pre>
        )}
        {text === null && (
          <small>It is big or not plain text, so it is not shown.</small>
        )}
      </li>
    ))}
  </ul>
);
