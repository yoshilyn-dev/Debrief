const LONGEST = 70;

export const makeTitle = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim() || 'New chat';
  if (line.length <= LONGEST) return line;
  return `${line.slice(0, LONGEST).trim()}…`;
};
