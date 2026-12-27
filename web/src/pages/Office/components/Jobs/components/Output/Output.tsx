import { memo, useLayoutEffect, useRef, useState } from 'react';

import { Problem } from '~/components/Problem/Problem';
import { splitLinks } from '~/utils/splitLinks';
import type { RequestResult } from '~shared/contract';

/** Being a line or two off still counts as the end. */
const NEAR = 40;

const Line = memo(({ text }: { text: string }) => (
  <span>
    {splitLinks(text).map((piece, index) =>
      index % 2 ? (
        // biome-ignore lint/suspicious/noArrayIndexKey: the pieces only have their place
        <a key={index} href={piece} target='_blank' rel='noreferrer'>
          {piece}
        </a>
      ) : (
        piece
      )
    )}
  </span>
));

type Props = {
  data: RequestResult['readOutput'] | undefined;
  error: Error | null;
  /** Said while there are no lines. */
  empty: string;
};

export const Output = ({ data, error, empty }: Props) => {
  const box = useRef<HTMLDivElement>(null);
  const [atEnd, setAtEnd] = useState(true);

  const goToEnd = () =>
    box.current?.scrollTo({ top: box.current.scrollHeight });
  // biome-ignore lint/correctness/useExhaustiveDependencies: new lines make it longer
  useLayoutEffect(() => {
    if (atEnd) goToEnd();
  }, [data, atEnd]);

  return (
    <div className='job-output'>
      <div
        ref={box}
        role='log'
        aria-label='What it says'
        // It can say something new all the time.
        aria-live='off'
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard has to be able to scroll it
        tabIndex={0}
        onScroll={({
          currentTarget: { scrollHeight, scrollTop, clientHeight },
        }) => setAtEnd(scrollHeight - scrollTop - clientHeight < NEAR)}
      >
        {error && <Problem text='This could not be read.' error={error} />}
        {data && data.dropped > 0 && (
          <p>Only the last 1,000 lines are shown.</p>
        )}
        {data?.lines.length === 0 && <p>{empty}</p>}
        <pre>
          {data?.lines.map((line, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: counted from the first line ever, so the others stay in place
            <Line key={data.dropped + index} text={line} />
          ))}
        </pre>
      </div>
      {!atEnd && (
        <button
          type='button'
          className='button to-end'
          onClick={() => {
            goToEnd();
            box.current?.focus();
          }}
        >
          Jump to latest
        </button>
      )}
    </div>
  );
};
