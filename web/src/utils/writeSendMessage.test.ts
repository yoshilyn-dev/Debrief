import { expect, it } from 'vitest';

import { writeSendMessage } from './writeSendMessage';

const reviewer = {
  kind: 'agent',
  name: 'reviewer',
  here: true,
  there: true,
} as const;
const server = { ...reviewer, kind: 'rule', name: 'server.md' } as const;
const flow = { ...reviewer, kind: 'workflows', name: 'workflows' } as const;
const skill = { ...reviewer, kind: 'skill', name: 'plain-words' } as const;

it('names what changed', () => {
  expect(writeSendMessage([reviewer], false)).toBe('chore: change Reviewer');
  expect(writeSendMessage([reviewer, server, flow], false)).toBe(
    'chore: change Reviewer, server.md and Workflows'
  );
});

it('says what is new and what is gone', () => {
  expect(
    writeSendMessage(
      [{ ...skill, there: false }, { ...server, here: false }, reviewer],
      false
    )
  ).toBe('chore: change Reviewer, add plain-words and remove server.md');
});

it('names three at most', () => {
  expect(writeSendMessage([reviewer, server, flow, skill, skill], false)).toBe(
    'chore: change Reviewer, server.md, Workflows and 2 more'
  );
});

it('has its own message for the first time', () => {
  expect(writeSendMessage([{ ...reviewer, there: false }], true)).toBe(
    'chore: add my setup'
  );
});
