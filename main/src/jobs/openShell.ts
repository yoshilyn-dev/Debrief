import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Props = {
  cwd: string;
  onText: (text: string) => void;
  /** A command ended, and this is the folder the shell is in now. */
  onDone: (folder: string) => void;
};

// `/k` leaves out the banner. Only `echo on` still brings a prompt, and this
// one is a color code, which the output leaves out.
const SHELL = 'chcp 65001>nul & cmd /d /q /k echo off 2>&1';
const PROMPT = '$E[0m';

const PERCENT = /%([\w.#$-]+(?:\(\w+\))?)(?::(?:~|[^%=\r\n]+=)[^%\r\n]*)?%|%/g;

/** Keeps one `cmd.exe` open, and tells when each command ended. */
export const openShell = ({ cwd, onText, onDone }: Props) => {
  const id = randomUUID();
  const mark = `~office-${id}~`;
  const ended = new RegExp(`${mark}\\r?\\n(.*?)\\r?\\n${mark}\\r?\\n`);
  const file = join(tmpdir(), `office-${id}.bat`);
  const child = spawn(SHELL, {
    cwd,
    env: { ...process.env, PROMPT, OFFICE_COMMAND: file },
    shell: true,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let unread = '';
  /** The end can be the first part of a mark that was cut in half. */
  const findCut = () => {
    const whole = unread.indexOf(mark);
    if (whole >= 0) return whole;
    const last = unread.lastIndexOf('~');
    const isPart = last >= 0 && mark.startsWith(unread.slice(last));
    return isPart ? last : unread.length;
  };
  const pass = (length: number) => {
    if (length) onText(unread.slice(0, length));
    unread = unread.slice(length);
  };
  const read = (part: string) => {
    unread += part;
    for (let end = ended.exec(unread); end; end = ended.exec(unread)) {
      pass(end.index);
      unread = unread.slice(end[0].length);
      onDone(end[1] ?? '');
    }
    pass(findCut());
  };

  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8').on('data', read);
  }
  // It can end while we write to it, and `exit` already tells that.
  child.stdin.on('error', () => {});
  child.once('exit', () => rmSync(file, { force: true }));

  let kept = 0;
  /** A file reads `%` in its own way. This makes it mean what you typed. */
  const toFile = (command: string) => {
    const lines: string[] = [];
    const typed = command
      // After our own part, cmd takes a line with `:` only as `rem`.
      .replace(/^:/, 'rem :')
      .replace(PERCENT, (whole, name?: string) => {
        if (!name) return '%%';
        // A name that is not set stays as it is, and is not left out.
        kept += 1;
        const text = whole.replaceAll('%', '%%');
        lines.push(`@if not defined ${name} set "_office${kept}=${text}"`);
        return `${whole}%_office${kept}%`;
      });
    return [...lines, `@set _office=1&${typed}`].join('\r\n');
  };

  const send = (command: string) => {
    // From a file, a command can have no input and still use every sign. With
    // our input, a program that asks something would eat the next lines.
    writeFileSync(file, toFile(command));
    const lines = [
      'call "%OFFICE_COMMAND%" <nul',
      '@echo off',
      // cmd does not always say it when it can't read a line.
      'if not defined _office echo The syntax of the command is incorrect.',
      'set _office=',
      `echo ${mark}&cd&echo ${mark}`,
    ];
    child.stdin.write(`${lines.join('\r\n')}\r\n`);
  };

  return { child, send };
};
