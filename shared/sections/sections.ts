export type Part = {
  kind: 'top' | 'card' | 'reads';
  title: string;
  /** With `\n`, and without the blank line that sets it apart. */
  body: string;
  raw: string;
};

const TOP = /^\uFEFF?---\r?\n(?:[\s\S]*?\r?\n)??---[^\n]*(?:\n|$)/;
const HEADING =
  /^(\uFEFF?(?:[ \t]*\r?\n)*)( {0,3}#{1,2})(?:[ \t]+([^\r\n]*))?(\r?\n|$)/;
const BLANK = /^\uFEFF?[ \t]*\r?\n?$/;
/** Also in a list or a quote. */
const FENCE = /^\uFEFF?\s*(?:(?:[-*+]|\d+[.)]|>)\s*)*(`{3,}(?=[^`]*$)|~{3,})/;
const READS = /^\uFEFF?Read first:\s*$/;
const ITEM = /^- ./;
const FIRST_BLANK = /^[ \t]*\n/;

const toLf = (text: string) => text.replace(/\r\n?/g, '\n');

const readBom = (text: string) => (text.startsWith('\uFEFF') ? '\uFEFF' : '');

export const findEol = (text: string) =>
  text.includes('\r\n') ? '\r\n' : '\n';

/** Ends the text with a blank line, unless there is nothing in it. */
export const addGap = (text: string, eol: string) => {
  if (!text.trim() || /\n[ \t]*\r?\n$/.test(text)) return text;
  return text + (text.endsWith('\n') ? eol : eol + eol);
};

const isEndOf = (fence: string, line: string) => {
  const [, marks = ''] = line.match(/^[\s>]*(`{3,}|~{3,})\s*$/) ?? [];
  return marks.startsWith(fence);
};

/** Where the list that starts on this line ends, or 0 without a list. */
const findEndOfReads = (lines: string[], start: number) => {
  if (!READS.test(lines[start] ?? '')) return 0;
  let end = start + 1;
  while (end < lines.length && BLANK.test(lines[end] ?? '')) end++;
  const first = end;
  while (ITEM.test(lines[end] ?? '')) end++;
  return end > first ? end : 0;
};

const cut = (md: string) => {
  const [top = ''] = md.match(TOP) ?? [];
  const lines = md.slice(top.length).split(/(?<=\n)/);
  const parts: Pick<Part, 'kind' | 'raw'>[] = [];
  if (top) parts.push({ kind: 'top', raw: top });
  let blanks = '';
  let fence = '';
  let hasReads = false;
  const start = (kind: Part['kind'], text: string) => {
    parts.push({ kind, raw: blanks + text });
    blanks = '';
  };
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at] ?? '';
    const last = parts.at(-1);
    if (fence && last) {
      last.raw += line;
      if (isEndOf(fence, line)) fence = '';
      continue;
    }
    const end = hasReads ? 0 : findEndOfReads(lines, at);
    if (end) {
      start('reads', lines.slice(at, end).join(''));
      hasReads = true;
      at = end - 1;
    } else if (HEADING.test(line)) {
      start('card', line);
    } else if (BLANK.test(line)) {
      if (last) last.raw += line;
      else blanks += line;
    } else {
      if (last?.kind === 'card') last.raw += line;
      else start('card', line);
      fence = line.match(FENCE)?.[1] ?? '';
    }
  }
  if (blanks) start('card', '');
  return parts;
};

const readBody = (rest: string, hasTitle: boolean, isLast: boolean) => {
  const text = toLf(rest).replace(/^\uFEFF/, '');
  return (hasTitle ? text.replace(FIRST_BLANK, '') : text).replace(
    isLast ? /\n$/ : /\n(?:[ \t]*\n)?$/,
    ''
  );
};

/** The parts of any md file. Their `raw` texts together are the file. */
export const splitSections = (md: string): Part[] =>
  cut(md).map(({ kind, raw }, index, all) => {
    const heading = kind === 'card' ? raw.match(HEADING) : null;
    const rest = raw.slice(heading?.[0].length ?? 0);
    const body = readBody(rest, !!heading, index === all.length - 1);
    return { kind, title: heading?.[3] ?? '', body, raw };
  });

const join = (parts: Part[]) => parts.map(({ raw }) => raw).join('');

type Change = { title?: string; body?: string };

/** What you type comes back from `splitSections` with every space and line. */
const rewrite = (part: Part, body: string, isLast: boolean) => {
  const [heading] = part.raw.match(HEADING) ?? [];
  const end = isLast ? '\n' : '\n\n';
  if (heading === undefined) return body && body + end;
  if (!body) return isLast ? '' : '\n';
  const [gap] = toLf(part.raw.slice(heading.length)).match(FIRST_BLANK) ?? [];
  const needsGap = !part.body || FIRST_BLANK.test(body);
  return (gap ?? (needsGap ? '\n' : '')) + body + end;
};

export const changeSection = (md: string, index: number, change: Change) => {
  const parts = splitSections(md);
  const part = parts[index];
  if (part?.kind !== 'card') return md;
  const title = change.title?.replace(/[\r\n]+/g, ' ') ?? part.title;
  const body = toLf(change.body ?? part.body);
  const isSameTitle = title === part.title;
  const isSameBody = body === part.body;
  if (isSameTitle && isSameBody) return md;
  const eol = findEol(md);
  const isLast = index === parts.length - 1;
  const [heading, blanks = '', marks = '', , end = ''] =
    part.raw.match(HEADING) ?? [];
  const start = heading ?? readBom(part.raw);
  const rest = isSameBody
    ? part.raw.slice(start.length)
    : rewrite(part, body, isLast).replaceAll('\n', eol);
  let head = start;
  if (!isSameTitle) {
    const line = `${marks || '##'}${title && ` ${title}`}`;
    // Text that had no heading gets a blank line below its new one.
    head = heading ? blanks + line + end : start + line + eol + eol;
  }
  if (heading && !end && rest) head += eol;
  parts[index] = { ...part, raw: head + rest };
  return join(parts);
};

/** Changes places with the next card. The blank lines stay where they are. */
export const moveSection = (md: string, index: number, by: -1 | 1) => {
  const parts = splitSections(md);
  let to = index + by;
  while (parts[to]?.kind === 'reads') to += by;
  const one = parts[index];
  const other = parts[to];
  if (one?.kind !== 'card' || other?.kind !== 'card') return md;
  const open = (raw: string) => {
    const [start = ''] = raw.match(/^\uFEFF?(?:[ \t]*\r?\n)*/) ?? [];
    const text = raw.slice(start.length).replace(/[ \t\r\n]+$/, '');
    return { start, text, end: raw.slice(start.length + text.length) };
  };
  const [mine, theirs] = [open(one.raw), open(other.raw)];
  parts[index] = { ...one, raw: mine.start + theirs.text + mine.end };
  parts[to] = { ...other, raw: theirs.start + mine.text + theirs.end };
  const next = join(parts);
  // Text without a heading would become a part of the card above it.
  return splitSections(next).length === parts.length ? next : md;
};

/** After the last card, but before a "Read first" list at the end. */
export const addSection = (md: string) => {
  const bom = readBom(md);
  const parts = splitSections(md.slice(bom.length));
  const eol = findEol(md);
  const reads = parts.at(-1)?.kind === 'reads' ? parts.pop()?.raw : '';
  const card = `## New section${eol}`;
  return bom + addGap(join(parts), eol) + card + (reads ? eol + reads : '');
};

export const removeSection = (md: string, index: number) => {
  const parts = splitSections(md);
  const part = parts[index];
  if (!part || part.kind === 'top') return md;
  return readBom(part.raw) + join(parts.filter((each) => each !== part));
};

/** A text field only knows `\n`. Gives back the line endings and the BOM. */
export const keepEol = (before: string, typed: string) => {
  const text = toLf(typed).replace(/^\uFEFF/, '');
  if (text === toLf(before).replace(/^\uFEFF/, '')) return before;
  return readBom(before) + text.replaceAll('\n', findEol(before));
};
