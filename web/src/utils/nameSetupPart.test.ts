import { expect, it } from 'vitest';

import { nameSetupPart } from './nameSetupPart';

it('makes the name of an agent readable', () => {
  expect(nameSetupPart({ kind: 'agent', name: 'project-manager' })).toEqual({
    name: 'Project manager',
    kind: 'Agent',
  });
});

it('has its own names for the workflows and the hooks', () => {
  expect(nameSetupPart({ kind: 'workflows', name: 'a.json' }).name).toBe(
    'Workflows'
  );
  expect(nameSetupPart({ kind: 'hooks', name: 'hooks' }).name).toBe('Hooks');
});

it('keeps the file name of the rest', () => {
  const rule = nameSetupPart({ kind: 'rule', name: 'api/server.md' });
  expect(rule).toEqual({ name: 'api/server.md', kind: 'Rules file' });
  expect(nameSetupPart({ kind: 'skill', name: 'price-list' }).name).toBe(
    'price-list'
  );
  expect(nameSetupPart({ kind: 'agents', name: 'AGENTS.md' }).name).toBe(
    'AGENTS.md'
  );
});
