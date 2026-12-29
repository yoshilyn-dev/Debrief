type Letter =
  | { kind: 'some' }
  | { kind: 'any' }
  | { kind: 'one'; char: string }
  | { kind: 'set'; ranges: [string, string][] };
/** One name in a path. `deep` is `**`, for any number of folders. */
type Name = Letter[] | 'deep';
type Pattern = { names: Name[]; isNot: boolean; isFolder: boolean };

/** `a-z`, or one letter that can have a `\` in front. */
const SET_PART = /([^\\])-([^\\])|\\?[\s\S]/g;

/**
 * Goes back to the last star only, so that a pattern full of stars stays
 * quick. A regular expression could take forever on one.
 */
const matchAll = <P, I>(
  parts: P[],
  items: ArrayLike<I>,
  isStar: (part: P) => boolean,
  fits: (part: P, item: I) => boolean
) => {
  let at = 0;
  let star = -1;
  let from = 0;
  let item = 0;
  while (item < items.length) {
    const part = parts[at];
    if (part !== undefined && isStar(part)) {
      star = at;
      from = item;
      at += 1;
    } else if (part !== undefined && fits(part, items[item] as I)) {
      at += 1;
      item += 1;
    } else if (star >= 0) {
      at = star + 1;
      from += 1;
      item = from;
    } else {
      return false;
    }
  }
  return parts.slice(at).every(isStar);
};

const readSet = (inside: string): Letter => {
  const ranges: [string, string][] = [];
  for (const [whole, from, to] of inside.matchAll(SET_PART)) {
    if (from !== undefined && to !== undefined) ranges.push([from, to]);
    else ranges.push([whole.slice(-1), whole.slice(-1)]);
  }
  return { kind: 'set', ranges };
};

/** Null when a `[` never closes: Claude Code ignores such a pattern. */
const readName = (text: string): Letter[] | null => {
  const letters: Letter[] = [];
  for (let at = 0; at < text.length; at++) {
    const char = text[at] ?? '';
    if (char === '*') letters.push({ kind: 'some' });
    else if (char === '?') letters.push({ kind: 'any' });
    else if (char === '[') {
      const [set, inside] =
        text.slice(at).match(/^\[((?:\\[\s\S]|[^\]\\])*)\]/) ?? [];
      if (!set || inside === undefined) return null;
      letters.push(readSet(inside));
      at += set.length - 1;
    } else {
      if (char === '\\') at += 1;
      letters.push({ kind: 'one', char: text[at] ?? '' });
    }
  }
  return letters;
};

const readPattern = (text: string): Pattern | null => {
  // `src/**` counts for every folder called `src`, like `src` does.
  const whole = text
    .trim()
    .toLowerCase()
    .replace(/\/\*\*$/, '');
  const isNot = whole.startsWith('!');
  const path = isNot ? whole.slice(1) : whole;
  if (!path || path === '/' || path.startsWith('#')) return null;
  const isFolder = path.endsWith('/');
  const names = path.slice(0, isFolder ? -1 : undefined).split('/');
  const isFixed = names.length > 1;
  if (!names[0]) names.shift();
  const read = names.map((name) => (name === '**' ? 'deep' : readName(name)));
  if (read.some((name) => name === null)) return null;
  const all = read.filter((name) => name !== null);
  return { names: isFixed ? all : ['deep', ...all], isNot, isFolder };
};

const fitsLetter = (letter: Letter, char: string) => {
  if (letter.kind === 'any') return true;
  if (letter.kind === 'one') return letter.char === char;
  if (letter.kind === 'some') return false;
  return letter.ranges.some(([from, to]) => char >= from && char <= to);
};
const isSome = (letter: Letter) => letter.kind === 'some';
const isDeep = (name: Name) => name === 'deep';
const fitsName = (name: Name, text: string) =>
  name !== 'deep' && matchAll(name, text, isSome, fitsLetter);

/**
 * Matches like Claude Code, which reads `paths` the way git reads a
 * `.gitignore`: a folder counts with all that is in it, big and small letters
 * are the same, and `!` takes files out again.
 */
export const createMatcher = (patterns: string[]) => {
  const all = patterns.map(readPattern).filter((each) => each !== null);
  const folders = new Map<string, boolean>();

  const matches = (names: string[], isFolder: boolean): boolean => {
    if (isFolder) {
      const known = folders.get(names.join('/'));
      if (known !== undefined) return known;
    }
    const isInside = names.length > 1 && matches(names.slice(0, -1), true);
    const last = isInside
      ? undefined
      : all.findLast(
          (each) =>
            (isFolder || !each.isFolder) &&
            matchAll(each.names, names, isDeep, fitsName)
        );
    const isMatch = isInside || (!!last && !last.isNot);
    if (isFolder) folders.set(names.join('/'), isMatch);
    return isMatch;
  };

  return (path: string) => matches(path.toLowerCase().split('/'), false);
};
