import type { BoardTicket } from './findTicketOf';

import type { BoardSchema } from '~shared/board';
import type { AskSchema, QuestionSchema } from '~shared/contract';

const MOST_OPTIONS = 3;
const MOST_LETTERS = 30;

export type Answer =
  | { kind: 'options'; askId: string; question: QuestionSchema }
  /** `others`: what is merged together with it. */
  | { kind: 'merge'; others: number[] }
  /** Too much for a card, so you answer it in Live comms. */
  | { kind: 'comms' };

const findSimple = (ask: AskSchema): QuestionSchema | null => {
  if (ask.kind !== 'question' || ask.questions.length !== 1) return null;
  const [question] = ask.questions;
  if (!question || question.multiSelect) return null;
  const { options } = question;
  const isShort = options.every(({ label }) => label.length <= MOST_LETTERS);
  return options.length > 0 && options.length <= MOST_OPTIONS && isShort
    ? question
    : null;
};

/** Null when the ticket does not need you. Chooses the same card as `Needs`. */
export const chooseAnswer = (
  {
    id,
    state,
    need,
    together,
  }: Pick<BoardTicket, 'id' | 'state' | 'need' | 'together'>,
  asks: BoardSchema['asks']
): Answer | null => {
  const ask = asks.find(({ ticket }) => ticket === id)?.ask;
  if (ask) {
    const question = findSimple(ask);
    return question
      ? { kind: 'options', askId: ask.id, question }
      : { kind: 'comms' };
  }
  if (state !== 'yours' || !need) return null;
  if (need !== 'merge') return { kind: 'comms' };
  const others = together.map((mate) => mate.id).filter((mate) => mate !== id);
  return { kind: 'merge', others };
};
