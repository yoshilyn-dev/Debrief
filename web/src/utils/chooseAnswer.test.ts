import { describe, expect, it } from 'vitest';

import { chooseAnswer } from './chooseAnswer';
import type { BoardTicket } from './findTicketOf';

import type { Mate } from '~shared/board';
import type { AskSchema, QuestionSchema } from '~shared/contract';

const mate = (id: number): Mate => ({
  id,
  title: '',
  step: 'review',
  state: 'yours',
  next: null,
});
type Part = Pick<BoardTicket, 'id' | 'state' | 'need' | 'together'>;
const ticket: Part = { id: 1, state: 'working', need: null, together: [] };
const ready: Part = { ...ticket, state: 'yours', need: 'merge' };
const question = (labels: string[], multiSelect = false): QuestionSchema => ({
  question: 'Which one?',
  header: '',
  multiSelect,
  options: labels.map((label) => ({ label, description: '' })),
});
const ask = (...questions: QuestionSchema[]): AskSchema => ({
  id: 'a',
  kind: 'question',
  questions,
});
const choose = (...asks: AskSchema[]) =>
  chooseAnswer(
    ticket,
    asks.map((one) => ({ ticket: 1, agent: 'ann', ask: one }))
  );
const COMMS = { kind: 'comms' };

describe('chooseAnswer', () => {
  it.each([[['A']], [['A', 'B', 'C']], [['x'.repeat(30), 'B']]])(
    'gives a simple question a button per option: %s',
    (labels) => {
      const simple = question(labels);
      expect(choose(ask(simple))).toEqual({
        kind: 'options',
        askId: 'a',
        question: simple,
      });
    }
  );

  it.each<[string, AskSchema]>([
    ['several questions', ask(question(['A']), question(['B']))],
    ['a multiple choice', ask(question(['A', 'B'], true))],
    ['no options', ask(question([]))],
    ['four options', ask(question(['A', 'B', 'C', 'D']))],
    ['an option of 31 characters', ask(question(['x'.repeat(31)]))],
    ['a plan', { id: 'a', kind: 'plan', plan: 'Do it' }],
    [
      'a permission',
      {
        ...{ id: 'a', kind: 'permission', title: '', detail: '' },
        ...{ about: '', always: null },
      },
    ],
  ])('sends you to Live comms for %s', (_, one) => {
    expect(choose(one)).toEqual(COMMS);
  });

  it('takes the first question of this ticket, before its need', () => {
    const first = ask(question(['A']));
    expect(choose(first, { id: 'b', kind: 'plan', plan: '' })?.kind).toBe(
      'options'
    );
    const other = [{ ticket: 2, agent: 'ann', ask: first }];
    expect(chooseAnswer(ticket, other)).toBeNull();
    const own = [{ ticket: 1, agent: 'ann', ask: first }];
    expect(chooseAnswer(ready, own)?.kind).toBe('options');
  });

  it('merges right away, and says what goes with it', () => {
    const together = [mate(1), mate(12), mate(13)];
    expect(chooseAnswer({ ...ready, together }, [])).toEqual({
      kind: 'merge',
      others: [12, 13],
    });
    expect(chooseAnswer({ ...ready, together: [mate(1)] }, [])).toEqual({
      kind: 'merge',
      others: [],
    });
  });

  it.each(['go', 'rounds', 'limit', 'stuck'] as const)(
    'sends you to Live comms for %s',
    (need) => {
      expect(chooseAnswer({ ...ticket, state: 'yours', need }, [])).toEqual(
        COMMS
      );
    }
  );
});
