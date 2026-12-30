import { describe, expect, it } from 'vitest';

import { describeUse } from './describeUse';

const route = (name: string, ...agents: string[]) => ({
  name,
  blocks: agents.map((agent, index) => ({ step: `step-${index}`, agent })),
});

describe('describeUse', () => {
  it('says when no workflow uses it', () => {
    expect(describeUse([], 'bob')).toBe('No workflow uses it.');
    expect(describeUse([route('Feature', 'ann')], 'bob')).toBe(
      'No workflow uses it.'
    );
  });
  it('names a workflow once, also with two blocks in it', () => {
    expect(describeUse([route('Feature', 'bob', 'ann', 'bob')], 'bob')).toBe(
      'The workflow Feature uses it.'
    );
  });
  it('names all workflows that use it', () => {
    const routes = [
      route('Feature', 'bob'),
      route('Docs', 'ann'),
      route('Quick fix', 'bob'),
    ];
    expect(describeUse(routes, 'bob')).toBe(
      'The workflows Feature and Quick fix use it.'
    );
  });
});
