import { describe, expect, it } from 'vitest';

import { describeWork } from './describeWork';

import { USUAL_STEPS } from '~shared/steps';

const checks = [
  { text: 'a', state: 'passed' as const },
  { text: 'b', state: 'open' as const },
];

describe('describeWork', () => {
  it('names the agent and the step', () => {
    const ticket = { agent: 'front-end', step: 'doing', checks };
    expect(describeWork(ticket, USUAL_STEPS)).toBe('Front end, In progress');
  });

  it('counts the checks while they are being checked', () => {
    const ticket = { agent: 'reviewer', step: 'review', checks };
    expect(describeWork(ticket, USUAL_STEPS)).toBe('Reviewer, 1 of 2 checks');
  });

  it('only names the step without an agent', () => {
    const ticket = { agent: null, step: 'spec', checks: [] };
    expect(describeWork(ticket, USUAL_STEPS)).toBe('Spec');
  });
});
