import { useState } from 'react';

/**
 * Shows what you type, also when the file can't say it: a space at the end, or
 * an empty name.
 */
export const useTyped = (text: string, onText: (text: string) => void) => {
  const [last, setLast] = useState({ typed: '', before: '', text: '' });
  const isLast = last.before !== '' && last.text === text;

  return {
    typed: isLast ? last.typed : null,
    /** Starts from the text before you typed, so a line keeps its place. */
    type: (typed: string, write: (before: string) => string) => {
      const before = isLast ? last.before : text;
      const next = write(before);
      setLast({ typed, before, text: next });
      onText(next);
    },
  };
};
