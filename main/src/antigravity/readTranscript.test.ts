import { expect, it } from 'vitest';

import { readMessages } from '../chats/readMessages';
import { readSpoken } from '../chats/readSpoken';
import { toMessages } from '../chats/toMessages';

import { addInstructions, namePictures } from './instructions';
import { readTranscript } from './readTranscript';

const project = 'C:\\shop';
const at = '2026-12-31T02:00:00Z';
const ask = (text: string) => ({
  type: 'USER_INPUT',
  source: 'USER_EXPLICIT',
  content: `<USER_REQUEST>\n${text}\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nThe time.\n</ADDITIONAL_METADATA>`,
});
const answer = (content: string, ...tool_calls: object[]) => ({
  ...{ type: 'PLANNER_RESPONSE', source: 'MODEL', content, tool_calls },
});
const result = (content: string, more = {}) => ({
  ...{ type: 'GENERIC', source: 'MODEL', ...more },
  content: `Created At: now\nCompleted At: now\n${content}`,
});
const view = (Path: string) => ({ name: 'read_file', args: { Path } });
const run = (CommandLine: string) => ({
  name: 'run_command',
  args: { CommandLine },
});

const read = (lines: string[]) =>
  readTranscript(lines.join('\n'), { conversation: 'talk', project });

const LINES = [
  ask(addInstructions(['You are a tester.'], 'Build it.')),
  { type: 'SYSTEM_MESSAGE', source: 'SYSTEM', content: 'A hook.' },
  answer('I look.', view('a.ts'), view('b.ts')),
  result('A'),
  result('B'),
  answer('', run('npm run lint')),
  result('Encountered error', {
    status: 'ERROR',
    error: 'tool call denied by pre-tool hook: Leave it.',
  }),
  answer('', run('npm test')),
  result('1 failed', { exit_code: 1 }),
  ask(addInstructions(['Hand over now.'], '')),
  answer('Done.'),
].map((line, step_index) =>
  JSON.stringify({ step_index, status: 'DONE', created_at: at, ...line })
);

it('shows a saved conversation like one of Claude', () => {
  // The second file was read first, and the last line is half written.
  const [a = '', b = '', c = '', first = '', second = '', ...rest] = LINES;
  const lines = read([a, b, c, second, first, ...rest, '{"step_index":11,']);
  const items = readMessages(lines.flatMap(toMessages), project);
  expect(items).toMatchObject([
    { id: 'talk-0', kind: 'you', text: 'Build it.' },
    { kind: 'claude', text: 'I look.' },
    { label: 'Read', detail: 'a.ts', state: 'done', output: 'A' },
    { label: 'Read', detail: 'b.ts', state: 'done', output: 'B' },
    { detail: 'npm run lint', state: 'failed', output: 'Leave it.' },
    { detail: 'npm test', state: 'failed', output: '1 failed' },
    { kind: 'claude', text: 'Done.' },
  ]);
});

it('knows how many pictures you sent, also without words', () => {
  const pictures = String(namePictures(['C:\\1.png', 'C:\\2.png']));
  const lines = ['What is this?', ''].map((text, step_index) =>
    JSON.stringify({
      ...{ step_index, status: 'DONE', created_at: at },
      ...ask(addInstructions(['Ask with ask_user.', pictures], text)),
    })
  );
  const items = readMessages(read(lines).flatMap(toMessages), project);
  expect(items).toMatchObject([
    { kind: 'you', text: 'What is this?', images: 2 },
    { kind: 'you', text: '', images: 2 },
  ]);
});

it('gives the replay what it said, each time with the same id', () => {
  const said = readSpoken(read(LINES));
  const time = Date.parse(at);
  expect(said).toEqual([
    { id: 'talk-2-0', at: time, text: 'I look.' },
    { id: 'talk-10-0', at: time, text: 'Done.' },
  ]);
  expect(readSpoken(read(LINES.slice(0, 5)))).toEqual(said.slice(0, 1));
});
