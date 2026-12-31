import { describe, expect, it } from 'vitest';

import { describeSent } from './describeSent';

import type { SetupPartSchema } from '~shared/contract';

const createPart = (name: string): SetupPartSchema => ({
  id: name,
  kind: 'rule',
  name,
  state: 'mine',
  here: true,
  there: true,
  seen: 'one',
  risks: [],
});
const send = [createPart('a.md'), createPart('b.md')];
const take = [createPart('c.md')];
const variables = { send, take, branch: 'personal' };
const KEPT = 'The setup from before is under Earlier setups.';

describe('describeSent', () => {
  it('says what is going on', () => {
    expect(describeSent({ status: 'pending', variables }).done).toBe(
      'Debrief is sending. This can take two minutes.'
    );
    expect(
      describeSent({ status: 'pending', variables: { ...variables, send: [] } })
        .done
    ).toBe('Debrief is taking it over.');
  });
  it('says what was sent and taken over', () => {
    expect(describeSent({ status: 'success', variables, data: {} })).toEqual({
      done: `Sent to personal: a.md and b.md. Taken over: c.md. ${KEPT}`,
      problems: [],
    });
  });
  it('says which half was done', () => {
    expect(
      describeSent({
        status: 'success',
        variables,
        data: { sendError: 'Nothing was sent.' },
      })
    ).toEqual({
      done: `Taken over: c.md. ${KEPT}`,
      problems: ['Sending a.md and b.md to personal: Nothing was sent.'],
    });
    expect(
      describeSent({
        status: 'success',
        variables,
        data: { takeError: 'A ticket is worked on.' },
      })
    ).toEqual({
      done: 'Sent to personal: a.md and b.md.',
      problems: ['Not taken over: c.md. A ticket is worked on.'],
    });
  });
  it('gives only the reason when nothing was done', () => {
    expect(
      describeSent({
        status: 'success',
        variables,
        data: { stopped: 'Look again.' },
      })
    ).toEqual({ done: '', problems: ['Look again.'] });
    expect(
      describeSent({
        status: 'success',
        variables: { ...variables, take: [] },
        data: { sendError: 'No access.' },
      })
    ).toEqual({ done: '', problems: ['No access.'] });
  });
  it('says both reasons when both did not work', () => {
    expect(
      describeSent({
        status: 'success',
        variables,
        data: { sendError: 'No access.', takeError: 'A ticket is worked on.' },
      }).problems
    ).toHaveLength(2);
  });
});
