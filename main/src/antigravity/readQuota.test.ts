import { expect, it } from 'vitest';

import { readQuota } from './readQuota';

const TIME = '2027-01-07T02:05:51Z';
const WEEK = {
  id: 'gemini-weekly',
  name: 'Weekly Limit Remaining',
  description: 'It refreshes in 6 days, 17 hours.',
  window: 'weekly',
  remaining_fraction: 0.75,
  reset_time: TIME,
};
const FIVE = { ...WEEK, id: 'gemini-5h', window: '5h', remaining_fraction: 1 };
const NOTHING = { five: null, week: null };

const print = (groups: unknown) =>
  JSON.stringify({
    ...{ conversation_id: '', status: 'SUCCESS', response: '', num_turns: 0 },
    command: { name: 'usage', data: { description: '', groups } },
  });
const group = (buckets?: object[], name = 'Gemini Models') => ({
  ...{ name, description: '', buckets },
});
const read = (...buckets: object[]) => readQuota(print([group(buckets)]));

it('reads what is used of the Gemini models only', () => {
  const others = group([{ ...WEEK, remaining_fraction: 0 }], 'Other Models');
  expect(readQuota(print([others, group([WEEK, FIVE])]))).toEqual({
    five: { used: 0, until: Date.parse(TIME) },
    week: { used: 25, until: Date.parse(TIME) },
  });
  expect(readQuota(print([others]))).toEqual(NOTHING);
});

it('keeps it between 0 and 100, also without a time', () => {
  const { reset_time, ...rest } = WEEK;
  expect(read({ ...rest, remaining_fraction: -0.1 }).week).toEqual({
    ...{ used: 100, until: null },
  });
  expect(read({ ...rest, remaining_fraction: 1.2 }).week?.used).toBe(0);
});

it('makes up no number for a limit that has none', () => {
  const { remaining_fraction, ...rest } = WEEK;
  expect(read(rest, { ...FIVE, disabled: true })).toEqual(NOTHING);
  expect(readQuota(print([group()]))).toEqual(NOTHING);
  expect(readQuota(print(null))).toEqual(NOTHING);
  expect(
    readQuota('No account quota summary is available for this account.')
  ).toEqual(NOTHING);
});

it('fails on any other answer', () => {
  expect(() => readQuota('')).toThrow('could not say');
  expect(() => readQuota('{"status":"ERROR"}')).toThrow('could not say');
});
