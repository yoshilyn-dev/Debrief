import { expect, it } from 'vitest';

import { readGeminiTokens } from './readGeminiTokens';

const TIME = '2026-12-31T02:40:28Z';
const line = (rest: object = {}) =>
  JSON.stringify({
    ...{ step_index: 3, source: 'MODEL', type: 'PLANNER_RESPONSE' },
    ...{ status: 'DONE', created_at: TIME, model: 'gemini-helium-low' },
    ...{ input_tokens: 100, cache_read_tokens: 9000, output_tokens: 5 },
    ...{ response_id: 'a', ...rest },
  });
const read = (...lines: string[]) =>
  readGeminiTokens(Buffer.from(lines.join('\n')), 'talk');

it('counts what is new, and leaves out what was read again', () => {
  expect(read(line())).toEqual([
    {
      id: 'a',
      model: 'antigravity/gemini-helium-low',
      conversation: 'talk',
      time: Date.parse(TIME),
      tokens: 105,
    },
  ]);
});

it('knows older lines, but not those without numbers', () => {
  const old = { model: undefined, response_id: undefined };
  const said = JSON.stringify({ type: 'USER_INPUT', content: 'Hi' });
  const empty = line({ input_tokens: undefined, output_tokens: undefined });
  expect(read(said, empty, line().slice(0, -5), line(old))).toMatchObject([
    { id: 'talk-3', model: 'antigravity/Gemini', tokens: 105 },
  ]);
});
