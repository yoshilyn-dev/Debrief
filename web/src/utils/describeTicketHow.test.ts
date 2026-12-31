import { expect, it } from 'vitest';

import { describeTicketHow } from './describeTicketHow';

it('says only what you chose for the ticket', () => {
  expect(describeTicketHow({ model: null, effort: null })).toBe('');
  expect(describeTicketHow({ model: 'opus', effort: null })).toBe('Opus');
  expect(describeTicketHow({ model: 'opus', effort: 'xhigh' })).toBe(
    'Opus, extra high effort'
  );
  expect(describeTicketHow({ model: null, effort: 'low' })).toBe('low effort');
});

it('says the level of a Gemini model like an effort', () => {
  const say = (model: string) =>
    describeTicketHow({ model: `antigravity/${model}`, effort: null });
  expect(say('Gemini 4 Hydrogen (High)')).toBe(
    'Gemini 4 Hydrogen, high effort'
  );
  expect(say('Gemini Hydrogen (XHigh)')).toBe(
    'Gemini Hydrogen, extra high effort'
  );
  expect(say('Fake 1 (Thinking)')).toBe('Fake 1 (Thinking)');
});
