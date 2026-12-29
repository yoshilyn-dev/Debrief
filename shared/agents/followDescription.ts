import { splitSections } from '../sections/sections';

import { changeAgentFile } from './changeAgentFile';
import { describeAgent } from './describeAgent';
import { readAgent } from './readAgent';

const describeFile = (text: string) => {
  const cards = splitSections(text).filter(({ kind }) => kind === 'card');
  return describeAgent(cards.map(({ raw }) => raw).join(''));
};

/** Keeps a description that Debrief wrote itself in line with the job. */
export const followDescription = (before: string, text: string): string => {
  const was = describeFile(before);
  const description = describeFile(text);
  const old = readAgent(before).description;
  const isOurs = !old || old === was;
  const isKept = readAgent(text).description === old;
  if (was === description || !isOurs || !isKept) return text;
  return changeAgentFile(text, { description });
};
