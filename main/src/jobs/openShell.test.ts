import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';

import { describe, expect, it, vi } from 'vitest';

import { openShell } from './openShell';

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock('node:child_process', () => ({ spawn }));

describe('openShell', () => {
  it('finds the end of a command, wherever it is cut in half', () => {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      stderr: new PassThrough(),
    });
    spawn.mockReturnValue(child);
    let text = '';
    const onDone = vi.fn();
    const onText = (part: string) => {
      text += part;
    };
    const { send } = openShell({ cwd: 'D:\\shop', onText, onDone });
    send('echo ~ hi');
    child.emit('exit');
    const [mark] = /~office-[\w-]+~/.exec(String(child.stdin.read())) ?? [];
    const said = `~ hi ~\r\n${mark}\r\nD:\\shop\\日本\r\n${mark}\r\n`;

    const whole = Buffer.from(said);
    for (let cut = 0; cut <= whole.length; cut += 1) {
      text = '';
      onDone.mockClear();
      child.stdout.emit('data', '');
      child.stdout.write(whole.subarray(0, cut));
      child.stdout.read();
      child.stdout.write(whole.subarray(cut));
      child.stdout.read();
      expect(text).toBe('~ hi ~\r\n');
      expect(onDone.mock.calls).toEqual([['D:\\shop\\日本']]);
    }
  });
});
