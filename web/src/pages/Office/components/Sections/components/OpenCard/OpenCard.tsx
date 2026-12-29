import { useEffect, useRef } from 'react';

import { Remove } from '../../../SetupSide/components/Remove/Remove';

type Props = {
  title: string;
  body: string;
  isNew: boolean;
  /** What you typed is more than one section now. */
  makesMore: boolean;
  onChange: (change: { title?: string; body?: string }) => void;
  onDone: () => void;
  onRemove: () => void;
};

export const OpenCard = ({
  title,
  body,
  isNew,
  makesMore,
  onChange,
  onDone,
  onRemove,
}: Props) => {
  const name = useRef<HTMLInputElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when it opens
  useEffect(() => {
    if (isNew) return name.current?.select();
    text.current?.setSelectionRange(0, 0);
    text.current?.focus();
  }, []);

  return (
    <>
      <input
        ref={name}
        className='part-title'
        aria-label='Title of the section'
        placeholder='No title'
        value={title}
        onChange={({ target }) => onChange({ title: target.value })}
      />
      <textarea
        ref={text}
        className='agent-text'
        aria-label='Text of the section'
        rows={5}
        value={body}
        onChange={({ target }) => onChange({ body: target.value })}
      />
      {makesMore && (
        <small role='status'>
          A line that starts with # or ## becomes a section of its own.
        </small>
      )}
      <div className='part-end'>
        <button type='button' className='button' onClick={onDone}>
          Done
        </button>
        <Remove
          what='section'
          note='It leaves the file when you save.'
          onRemove={onRemove}
        />
      </div>
    </>
  );
};
