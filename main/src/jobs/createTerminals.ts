import { relative, resolve } from 'node:path';

import type { createProcesses } from '../createProcesses';
import { isInside } from '../isInside';

import { createOutput } from './createOutput';
import { openShell } from './openShell';

import type { RequestPayload, TerminalSchema } from '~shared/contract';

type Shell = ReturnType<typeof openShell> & {
  folder: string;
  isBusy: boolean;
  isReturning: boolean;
  ending?: Promise<unknown>;
  over: Promise<void>;
  kept: Promise<void>;
};

type Terminal = {
  project: string;
  output: ReturnType<typeof createOutput>;
  isMidLine: boolean;
  shell?: Shell;
};

type Props = {
  checkFolder: (path: string) => Promise<void>;
  processes: Pick<ReturnType<typeof createProcesses>, 'add' | 'end' | 'keep'>;
  startVscode: (folder: string) => Promise<void>;
};

const add = (terminal: Terminal, text: string) => {
  terminal.output.add(text);
  terminal.isMidLine = !text.endsWith('\n');
};

const addLine = (terminal: Terminal, line: string) =>
  add(terminal, `${terminal.isMidLine ? '\n' : ''}${line}\n`);

/** One shell per project, so that `cd` carries over to the next command. */
export const createTerminals = ({
  checkFolder,
  processes,
  startVscode,
}: Props) => {
  const terminals = new Map<string, Terminal>();

  const find = async (project: string) => {
    await checkFolder(project);
    const terminal = terminals.get(project) ?? {
      project,
      output: createOutput(),
      isMidLine: false,
    };
    terminals.set(project, terminal);
    return terminal;
  };

  const end = async (terminal: Terminal) => {
    const { shell } = terminal;
    if (!shell) return;
    shell.ending ??= processes.end(shell.child);
    await shell.ending.catch((error) => {
      shell.ending = undefined;
      // It can have ended by itself in the meantime.
      if (terminal.shell === shell) throw error;
    });
    await shell.over;
  };

  const finish = (terminal: Terminal, shell: Shell, folder: string) => {
    const { project } = terminal;
    if (isInside(folder, project)) {
      shell.folder = relative(project, folder).replaceAll('\\', '/');
      shell.isBusy = false;
      shell.isReturning = false;
    } else if (shell.isReturning) {
      addLine(terminal, 'The terminal could not go back, so it was closed.');
      end(terminal).catch((error) => addLine(terminal, error.message));
    } else {
      shell.isReturning = true;
      addLine(
        terminal,
        `Refused: the folder ${folder} is not in this project.`
      );
      const last = resolve(project, shell.folder);
      shell.send(`cd /d "${last}" 2>nul || cd /d "${resolve(project)}"`);
    }
  };

  const open = (terminal: Terminal) => {
    const { child, send } = openShell({
      cwd: terminal.project,
      onText: (text) => add(terminal, text),
      onDone: (folder) => finish(terminal, shell, folder),
    });
    let tellOver = () => {};
    const over = new Promise<void>((done) => {
      tellOver = done;
    });
    const shell: Shell = {
      ...{ child: processes.add(child), send, over },
      kept: processes.keep(child),
      folder: '',
      isBusy: false,
      isReturning: false,
    };
    const close = () => {
      if (terminal.shell === shell) terminal.shell = undefined;
      tellOver();
    };
    child.once('error', (error) => {
      addLine(terminal, error.message);
      close();
    });
    child.once('exit', close);
    terminal.shell = shell;
    return shell;
  };

  /** Not waited for: a new shell takes a moment, and you see it typed at once. */
  const sendOnceKept = async (
    terminal: Terminal,
    shell: Shell,
    command: string
  ) => {
    // What a command starts before that could stay behind.
    await shell.kept;
    if (terminal.shell !== shell) return;
    try {
      if (shell.ending) shell.isBusy = false;
      else shell.send(command);
    } catch (error) {
      shell.isBusy = false;
      addLine(terminal, error instanceof Error ? error.message : String(error));
    }
  };

  return {
    run: async ({ project, command }: RequestPayload<'runInTerminal'>) => {
      const terminal = await find(project);
      const shell = terminal.shell ?? open(terminal);
      if (shell.isBusy || shell.ending) {
        throw new Error('The terminal is still busy with the last command.');
      }
      shell.isBusy = true;
      addLine(terminal, `${shell.folder}> ${command}`);
      sendOnceKept(terminal, shell, command);
    },
    read: async (project: string): Promise<TerminalSchema> => {
      const { output, shell } = await find(project);
      return {
        ...output.read(),
        isOpen: !!shell,
        isBusy: !!shell?.isBusy,
        folder: shell?.folder ?? '',
      };
    },
    stop: async (project: string) => end(await find(project)),
    restart: async (project: string) => {
      const terminal = await find(project);
      await end(terminal);
      if (!terminal.shell) open(terminal);
    },
    openInVscode: async (project: string) => {
      const { shell } = await find(project);
      await startVscode(resolve(project, shell?.folder ?? ''));
    },
    /** An idle shell never ends by itself, so closing the app would wait. */
    closeAll: () => Promise.allSettled([...terminals.values()].map(end)),
    findMood: (): 'background' | 'quiet' =>
      [...terminals.values()].some(({ shell }) => shell?.isBusy)
        ? 'background'
        : 'quiet',
  };
};
