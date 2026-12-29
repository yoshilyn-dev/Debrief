import { agentNameSchema } from '../board';

import { readFrontmatter } from './readFrontmatter';

const KEY = /^([\w-]+:|[^\s#:][^:]*:(\s|$))/;
const GOES_ON = /^(\s|-(\s|$))/;

const findUnreadable = (lines: string[]) => {
  let hasKey = false;
  return lines.find((line) => {
    if (!line.trim() || line.trim().startsWith('#')) return false;
    if (GOES_ON.test(line)) return !hasKey;
    hasKey = KEY.test(line);
    return !hasKey;
  });
};

/** What is wrong with the file, in one sentence. Empty when all is well. */
export const checkAgentFile = (text: string, otherNames: string[]): string => {
  const [first, ...lines] = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (first !== '---') {
    return 'The file has to start with a line that only says "---".';
  }
  const end = lines.findIndex((line) => line.startsWith('---'));
  if (lines[end]?.trimEnd() !== '---') {
    return 'The top part has to end with a line that only says "---".';
  }
  const unreadable = findUnreadable(lines.slice(0, end));
  if (unreadable !== undefined) {
    return `This line in the top part can't be read: "${unreadable.trim().slice(0, 80)}".`;
  }
  // Without any lines, `readFrontmatter` would look for a later end.
  const { name = '' } = end ? readFrontmatter(text) : {};
  if (!name) return 'The top part needs a name, such as "name: reviewer".';
  if (!agentNameSchema.safeParse(name).success) {
    return `"${name.slice(0, 80)}" can't be the name: use small letters, numbers and dashes, at most 60.`;
  }
  return otherNames.includes(name)
    ? `There is already an agent called ${name}.`
    : '';
};
