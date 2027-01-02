import { describe, expect, it } from 'vitest';

import { describeRunModel } from './describeRunModel';

import type { TicketSchema } from '~shared/board';

type Run = TicketSchema['runs'][number];

const now = { agent: 'ann', step: 'doing' };
const run = (more: Partial<Run>): Run => ({ ...now, chatId: 'x', ...more });
const tell = (model: string, effort?: Run['effort']) =>
  describeRunModel({ ...now, runs: [run({ model, effort })] });

describe('describeRunModel', () => {
  it.each([
    ['opus', 'high', 'Opus high', '#d97757', 3],
    ['claude-opus-5-6', 'xhigh', 'Opus 5.6 extra high', '#d97757', 4],
    ['sonnet', 'low', 'Sonnet low', '#d6a93f', 1],
    ['haiku', 'medium', 'Haiku medium', '#4fb3a5', 2],
    ['fable', 'max', 'Fable max', '#a98be0', 5],
    ['something', 'high', 'Something high', '#a8a8a3', 3],
    ['opus', null, 'Opus', '#d97757', 0],
    ['opus', undefined, 'Opus', '#d97757', 0],
  ] as const)('says %s with %s', (model, effort, text, color, bars) => {
    expect(tell(model, effort)).toEqual({ text, color, bars });
  });

  it('only counts the level in the name of an Antigravity model', () => {
    const blue = '#5b93f5';
    expect(tell('antigravity/Gemini 4 Argon (High)', 'low')).toEqual({
      text: 'Gemini 4 Argon high',
      color: blue,
      bars: 3,
    });
    expect(tell('antigravity/Gemini 3.1 Pro', 'low')).toEqual({
      text: 'Gemini 3.1 Pro',
      color: blue,
      bars: 0,
    });
    expect(tell('antigravity/Claude Sonnet 5.5 (Medium)')).toEqual({
      text: 'Claude Sonnet 5.5 medium',
      color: '#d6a93f',
      bars: 2,
    });
  });

  it('is not known for a ticket from before runs had a model', () => {
    expect(describeRunModel({ ...now, runs: [run({})] })).toBeNull();
    expect(describeRunModel({ ...now, runs: [] })).toBeNull();
  });

  it('never shows the model of the agent or step before', () => {
    const runs = [run({ model: 'opus', effort: 'high' })];
    expect(describeRunModel({ ...now, agent: 'bob', runs })).toBeNull();
    expect(describeRunModel({ ...now, step: 'review', runs })).toBeNull();
    const back = [...runs, run({ agent: 'bob', model: 'haiku' })];
    expect(describeRunModel({ ...now, runs: back })).toBeNull();
  });
});
