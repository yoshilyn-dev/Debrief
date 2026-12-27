import { useRef } from 'react';

import { Output } from '../Output/Output';

import { Prompt } from './components/Prompt/Prompt';
import { VscodeLogo } from './components/VscodeLogo/VscodeLogo';

import { Problem } from '~/components/Problem/Problem';
import {
  useOpenInVscode,
  useRestartTerminal,
  useRunInTerminal,
  useStopTerminal,
  useTerminalQuery,
} from '~/hooks/queries/jobQueries';
import { useSteadyClicks } from '~/hooks/useSteadyClicks';
import { joinFolder } from '~/utils/joinFolder';

type Props = {
  project: string;
  text: string;
  commands: string[];
  onText: (text: string) => void;
  onSent: (command: string) => void;
};

export const Terminal = ({
  project,
  text,
  commands,
  onText,
  onSent,
}: Props) => {
  const { data, error } = useTerminalQuery(project);
  const run = useRunInTerminal(project, (command) => {
    onText('');
    onSent(command);
  });
  const stop = useStopTerminal(project);
  const restart = useRestartTerminal(project);
  const vscode = useOpenInVscode(project);
  const field = useRef<HTMLInputElement>(null);
  const isOpen = data?.isOpen ?? false;
  const isBusy = data?.isBusy ?? false;
  const keepSteady = useSteadyClicks(String(isOpen));
  const isPending = run.isPending || stop.isPending || restart.isPending;
  const isEnding = stop.isPending || restart.isPending;
  const failed = run.error ?? stop.error ?? restart.error ?? vscode.error;
  const place = joinFolder(project, data?.folder ?? '');

  const forgetErrors = () => {
    run.reset();
    stop.reset();
    restart.reset();
    vscode.reset();
  };
  const send = () => {
    const command = text.trim();
    if (!command || isBusy || isPending) return;
    forgetErrors();
    run.mutate(command);
  };
  const end = (how: typeof stop) => {
    if (isEnding) return;
    forgetErrors();
    how.mutate(undefined, { onSettled: () => field.current?.focus() });
  };
  const openInVscode = () => {
    if (isEnding || vscode.isPending) return;
    forgetErrors();
    vscode.mutate();
  };
  const state = isOpen ? 'Ready' : 'Closed';

  return (
    <section className='job-panel' aria-label='Terminal'>
      <header>
        <div>
          <code title={place}>{place}</code>
          <p role='status'>{isBusy ? 'Running a command' : state}</p>
        </div>
        {isOpen && (
          <button
            type='button'
            className='button'
            disabled={isEnding}
            onClickCapture={keepSteady}
            onClick={() => end(stop)}
          >
            Stop
          </button>
        )}
        <button
          type='button'
          className='button line'
          disabled={isEnding}
          onClick={() => end(restart)}
        >
          Restart
        </button>
        <button
          type='button'
          className='button line vscode'
          aria-label='Open in VS Code'
          title='Open in VS Code'
          disabled={isEnding}
          onClick={openInVscode}
        >
          <VscodeLogo />
        </button>
      </header>
      {failed && <Problem text='That did not work.' error={failed} />}
      <Output data={data} error={error} empty='Nothing was run here yet.' />
      <Prompt
        field={field}
        folder={place}
        text={text}
        commands={commands}
        onText={onText}
        onRun={send}
        onStop={isBusy ? () => end(stop) : undefined}
      />
    </section>
  );
};
