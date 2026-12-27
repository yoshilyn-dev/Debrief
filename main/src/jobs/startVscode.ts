import { spawn } from 'node:child_process';
import { homedir } from 'node:os';

/** Opens a folder in VS Code, which stays open when this app closes. */
export const startVscode = (folder: string) =>
  new Promise<void>((done, fail) => {
    // A folder name can hold `&` or `%`, so it is never part of the command.
    const child = spawn('code "%OFFICE_FOLDER%"', {
      cwd: homedir(),
      env: {
        ...process.env,
        // The last `\` of a drive would escape the quote after it.
        OFFICE_FOLDER: folder.replace(/\\$/, '\\\\'),
        // Without this, cmd runs a `code.cmd` from the folder it is in first.
        NoDefaultCurrentDirectoryInExePath: '1',
      },
      shell: true,
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let said = '';
    child.stderr.setEncoding('utf8').on('data', (part) => {
      said += part;
    });
    const refuse = (why: string) =>
      fail(new Error(`VS Code could not be started: ${why}`));
    child.once('error', (error) => refuse(error.message));
    // VS Code can keep `stderr` open, so `close` can come much later.
    child.once('exit', (code) => code === 0 && done());
    child.once('close', (code) =>
      refuse(said.trim() || `it ended with code ${code}.`)
    );
  });
