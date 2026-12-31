import { expect, it } from 'vitest';

import { describeBrought } from './describeBrought';

const variables = {
  brought: [
    { kind: 'agent', name: 'project-manager' } as const,
    { kind: 'rule', name: 'server.md' } as const,
  ],
  branch: 'personal',
  shared: 'main',
};
const kept = { ...variables, brought: [] };
const data = { sent: true, commit: 'a' } as const;

it('says what is going on', () => {
  expect(describeBrought({ status: 'pending', variables }).done).toBe(
    'Debrief is bringing it in. This can take two minutes.'
  );
  expect(describeBrought({ status: 'pending', variables: kept }).done).toBe(
    'Debrief is keeping yours. This can take two minutes.'
  );
});

it('says what came into which branch, and what is next', () => {
  expect(describeBrought({ status: 'success', variables, data })).toEqual({
    done: 'Brought into personal: Project manager and server.md. This project gets it when you take it over.',
    problem: '',
  });
});

it('says when it asks again after all is kept', () => {
  expect(
    describeBrought({ status: 'success', variables: kept, data }).done
  ).toBe(
    'Your own parts stay in personal. Debrief asks again only when main changes them again.'
  );
});

it('gives the reason when nothing was sent', () => {
  expect(
    describeBrought({
      status: 'success',
      variables,
      data: { sent: false, why: 'Look again.' },
    })
  ).toEqual({ done: '', problem: 'Look again.' });
  expect(
    describeBrought({
      status: 'error',
      variables,
      error: new Error('No access.'),
    })
  ).toEqual({ done: '', problem: 'No access.' });
});

it('is silent before you did anything', () => {
  expect(describeBrought({ status: 'idle' })).toEqual({
    done: '',
    problem: '',
  });
});
