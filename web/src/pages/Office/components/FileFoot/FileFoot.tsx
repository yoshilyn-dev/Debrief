import { useRef } from 'react';

import { Problem } from '~/components/Problem/Problem';
import { useSteadyClicks } from '~/hooks/useSteadyClicks';

type Reply = { saved: true } | { saved: false; disk: string };
type Work = { error: Error | null; reset: () => void };

type Props = {
  path: string;
  /** Why it can't be saved as it is. Empty when all is well. */
  problem: string;
  file: {
    before: string;
    isChanged: boolean;
    isSaving: boolean;
    undo: () => void;
  };
  save: Work & { data: Reply | undefined };
  /** Lets go of your text. It becomes a version. */
  drop: Work;
  /** Writes your text over a file that says `before`. */
  onSave: (before: string) => void;
  onDrop: () => void;
};

/** Says whether an md file is saved, with Save and Undo. */
export const FileFoot = ({
  path: shownPath,
  problem,
  file,
  save,
  drop,
  onSave,
  onDrop,
}: Props) => {
  const { before, isChanged, isSaving, undo } = file;
  const state = useRef<HTMLParagraphElement>(null);

  const disk = save.data?.saved === false ? save.data.disk : null;
  const isBehind = isChanged && disk !== null && disk !== before;
  const keepSteady = useSteadyClicks(String(isBehind));
  const path = <code>{shownPath}</code>;

  // The buttons go away or are disabled, and the focus would go with them.
  const keepFocus = () => state.current?.focus();
  const saveOver = (before: string) => {
    keepFocus();
    drop.reset();
    onSave(before);
  };

  return (
    <footer className='agent-foot' onClickCapture={keepSteady}>
      {problem && <Problem text={problem} />}
      {save.error && (
        <Problem text='It could not be saved.' error={save.error} />
      )}
      {drop.error && (
        <Problem text='Your text could not be kept.' error={drop.error} />
      )}
      <p ref={state} tabIndex={-1} role='status'>
        {isBehind ? (
          <>
            {path} changed on disk after you started. Which one do you want? The
            other one is kept under Older versions.
          </>
        ) : isChanged ? (
          <>
            Not saved yet<span> in {path}</span>
          </>
        ) : (
          <>Saved in {path}</>
        )}
      </p>
      {isChanged && (
        <fieldset className='buttons' disabled={isSaving}>
          {isBehind ? (
            <>
              <button
                type='button'
                className='button line'
                onClick={() => {
                  keepFocus();
                  onDrop();
                }}
              >
                Use the file on disk
              </button>
              <button
                type='button'
                className='button line'
                disabled={problem !== ''}
                onClick={() => saveOver(disk)}
              >
                Replace it with mine
              </button>
            </>
          ) : (
            <>
              <button
                type='button'
                className='button line'
                onClick={() => {
                  keepFocus();
                  save.reset();
                  undo();
                }}
              >
                Undo
              </button>
              <button
                type='button'
                className='button'
                disabled={problem !== ''}
                onClick={() => saveOver(before)}
              >
                Save
              </button>
            </>
          )}
        </fieldset>
      )}
    </footer>
  );
};
