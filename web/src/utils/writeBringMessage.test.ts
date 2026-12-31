import { expect, it } from 'vitest';

import { writeBringMessage } from './writeBringMessage';

const manager = { kind: 'agent', name: 'project-manager' } as const;
const server = { kind: 'rule', name: 'server.md' } as const;

it('names what comes in, and from where', () => {
  expect(writeBringMessage([manager, server], 'main')).toBe(
    'chore: bring in Project manager and server.md from main'
  );
});

it('names three at most', () => {
  expect(
    writeBringMessage([manager, server, server, server, server], 'main')
  ).toBe(
    'chore: bring in Project manager, server.md, server.md and 2 more from main'
  );
});

it('says that all is kept', () => {
  expect(writeBringMessage([], 'main')).toBe(
    'chore: keep my own parts over main'
  );
});
