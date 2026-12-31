import { Script } from './components/Script/Script';
import { VscodeLogo } from './components/VscodeLogo/VscodeLogo';

import { Picker } from '~/components/Picker/Picker';
import { Problem } from '~/components/Problem/Problem';
import {
  useBranchQuery,
  useJobsQuery,
  useOpenInVscode,
  useScriptsQuery,
  useStartJob,
  useStopJob,
} from '~/hooks/queries/jobQueries';
import { useFocusBack } from '~/hooks/useFocusBack';
import { useStored } from '~/hooks/useStored';
import { nameFolder } from '~/utils/nameFolder';

type Props = {
  project: string;
  onSelect: (id: string) => void;
};

export const JobSide = ({ project, onSelect }: Props) => {
  const { data: folders, ...query } = useScriptsQuery(project);
  const { data: jobs = [] } = useJobsQuery();
  const start = useStartJob();
  const stop = useStopJob();
  const vscode = useOpenInVscode();
  const [stored, setFolder] = useStored<string>(`office-folder-${project}`);
  useFocusBack(start.isPending || stop.isPending);

  const usual = folders?.find(({ scripts }) => scripts.length) ?? folders?.[0];
  const open = folders?.find(({ folder }) => folder === stored) ?? usual;
  const folder = open?.folder ?? '';
  const scripts = open?.scripts ?? [];
  const branch = useBranchQuery(project, open?.folder);
  const nameIt = (path: string) => path || nameFolder(project);

  const run = (command: string) => {
    vscode.reset();
    start.mutate(
      { project, folder, command },
      { onSuccess: ({ id }) => onSelect(id) }
    );
  };
  const end = (id: string) => {
    vscode.reset();
    stop.mutate(id);
  };
  const error = vscode.error ?? start.error ?? stop.error;

  return (
    <section className='setup-side job-side' aria-label='Start a script'>
      {folders && (
        <div className='field across'>
          <span>Folder</span>
          <div className='job-folder'>
            {folders.length > 1 ? (
              <Picker
                label='Folder'
                opens='up'
                value={folder}
                options={folders.map((each) => {
                  const { length } = each.scripts;
                  return {
                    value: each.folder,
                    name: nameIt(each.folder),
                    about: length
                      ? `${length} script${length === 1 ? '' : 's'}`
                      : 'No scripts',
                  };
                })}
                onChange={setFolder}
              />
            ) : (
              <b title={nameIt(folder)}>{nameIt(folder)}</b>
            )}
            <button
              type='button'
              className='button line vscode'
              aria-label='Open in VS Code'
              title='Open in VS Code'
              onClick={() =>
                vscode.isPending || vscode.mutate({ project, folder })
              }
            >
              <VscodeLogo />
            </button>
          </div>
          {branch.data && !branch.isError && (
            <small>
              {branch.data === '(detached)'
                ? 'Not on a branch'
                : `On branch ${branch.data}`}
            </small>
          )}
        </div>
      )}
      {error && <Problem text='That did not work.' error={error} />}
      <div>
        <h3>Scripts</h3>
        {query.isError && (
          <Problem
            text='The scripts could not be read.'
            error={query.error}
            onRetry={query.refetch}
          />
        )}
        {open && !scripts.length && (
          <p>
            There is no <code>package.json</code> with scripts in this folder.
          </p>
        )}
        <ul className='scripts'>
          {scripts.map(({ name, does, command }) => {
            const running = jobs.find(
              (job) =>
                job.state === 'running' &&
                job.project === project &&
                job.folder === folder &&
                job.command === command
            );
            return (
              <Script
                key={name}
                name={name}
                does={does}
                isRunning={Boolean(running)}
                isDisabled={running ? stop.isPending : start.isPending}
                onClick={() => (running ? end(running.id) : run(command))}
              />
            );
          })}
        </ul>
        <p className='note'>Quitting Debrief also stops these commands.</p>
      </div>
    </section>
  );
};
