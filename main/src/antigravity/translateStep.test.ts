import { homedir } from 'node:os';
import { join } from 'node:path';

import { expect, it } from 'vitest';

import { translateStep } from './translateStep';

const FOLDER = 'C:\\work\\shop';
const A = join(FOLDER, 'a.txt');
const swap = { old_string: 'x', new_string: 'y' };

it.each([
  ['read_file', { Path: 'a.txt' }, 'Read', { file_path: A }],
  ['view_file', { AbsolutePath: A }, 'Read', { file_path: A }],
  [
    ...['write_file', { Path: A, Content: 'x' }, 'Write'],
    { file_path: A, content: 'x' },
  ],
  [
    ...['write_to_file', { TargetFile: A, CodeContent: '' }, 'Write'],
    { file_path: A, content: '' },
  ],
  [
    ...['edit_file', { Path: A, Target: 'x', Replacement: 'y' }, 'Edit'],
    { file_path: A, ...swap },
  ],
  [
    'edit_file',
    { Path: A, Edits: [{ Target: 'x', Replacement: 'y' }] },
    'Edit',
    { file_path: A, ...swap },
  ],
  [
    'replace_file_content',
    { TargetFile: A, TargetContent: 'x', ReplacementContent: 'y' },
    'Edit',
    { file_path: A, ...swap },
  ],
  [
    ...['run_command', { CommandLine: 'ls', Cwd: 'C:/work/shop' }],
    ...['PowerShell', { command: 'ls' }],
  ],
  [
    ...['run_command', { CommandLine: 'ls', Cwd: "C:/it's" }],
    ...['PowerShell', { command: "cd 'C:\\it''s'; ls" }],
  ],
] as [string, Record<string, unknown>, string, object][])(
  'translates %s with %o',
  (name, args, tool, input) => {
    expect(translateStep(name, args, FOLDER)).toMatchObject({ tool, input });
  }
);

it.each([
  ['send_message', { Message: 'x', Recipient: 'y' }],
  ['write_file', { Path: '~/a', Content: 'x' }],
  ['write_file', { Path: 'file:///C:/a', Content: 'x' }],
  ['write_file', { Content: 'x' }],
  ['call_mcp_tool', { ServerName: 'github', ToolName: 'hand_over' }],
  ['call_mcp_tool', { ServerName: 'debrief_debrief', ToolName: 'other' }],
])('does not know %s with %o', (name, args) => {
  expect(translateStep(name, args, FOLDER)).toBeNull();
});

it('knows our own tools, and the notes about them', () => {
  const call = { ServerName: 'debrief_office', ToolName: 'send_message' };
  expect(
    translateStep('call_mcp_tool', { ...call, Arguments: { to: 'user' } }, '')
  ).toEqual({
    ...{ tool: 'mcp__office__send_message', input: { to: 'user' } },
    isOwn: true,
  });
  const mcp = join(homedir(), '.gemini/antigravity-cli/mcp');
  const Path = join(mcp, 'debrief_office/send_message.json');
  expect(translateStep('read_file', { Path }, FOLDER)?.isOwn).toBe(true);
  expect(translateStep('read_file', { Path: mcp }, FOLDER)?.isOwn).toBe(false);
});
