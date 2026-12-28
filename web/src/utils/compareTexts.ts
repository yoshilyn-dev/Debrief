type Kind = 'same' | 'gone' | 'new';
export type TextPart = { kind: Kind | 'place'; lines: string[] };

const AROUND = 3;
/** Above this, all that is between the first and last change counts as new. */
const MOST_WORK = 4_000_000;

const toLines = (text: string) =>
  text ? text.replace(/\r?\n$/, '').split(/\r?\n/) : [];

const compareMiddle = (old: string[], fresh: string[]) => {
  const as = (kind: Kind, lines: string[]) =>
    lines.map((text) => ({ kind, text }));
  if (old.length * fresh.length > MOST_WORK) {
    return [...as('gone', old), ...as('new', fresh)];
  }
  const width = fresh.length + 1;
  // How many lines the two still share, from each place on.
  const shared = new Uint16Array((old.length + 1) * width);
  const at = (a: number, b: number) => shared[a * width + b] ?? 0;
  for (let a = old.length - 1; a >= 0; a -= 1) {
    for (let b = fresh.length - 1; b >= 0; b -= 1) {
      shared[a * width + b] =
        old[a] === fresh[b]
          ? at(a + 1, b + 1) + 1
          : Math.max(at(a + 1, b), at(a, b + 1));
    }
  }
  const lines: { kind: Kind; text: string }[] = [];
  let a = 0;
  let b = 0;
  while (a < old.length || b < fresh.length) {
    if (a < old.length && b < fresh.length && old[a] === fresh[b]) {
      lines.push({ kind: 'same', text: old[a] ?? '' });
      a += 1;
      b += 1;
    } else if (
      b >= fresh.length ||
      (a < old.length && at(a + 1, b) >= at(a, b + 1))
    ) {
      lines.push({ kind: 'gone', text: old[a] ?? '' });
      a += 1;
    } else {
      lines.push({ kind: 'new', text: fresh[b] ?? '' });
      b += 1;
    }
  }
  return lines;
};

/** Every change on its own, with a few lines around it. Empty without one. */
export const compareTexts = (before: string, after: string): TextPart[] => {
  const old = toLines(before);
  const fresh = toLines(after);
  const shorter = Math.min(old.length, fresh.length);
  let head = 0;
  while (head < shorter && old[head] === fresh[head]) head += 1;
  let tail = 0;
  while (tail < shorter - head && old.at(-1 - tail) === fresh.at(-1 - tail)) {
    tail += 1;
  }
  const same = (text: string) => ({ kind: 'same' as const, text });
  const all = [
    ...fresh.slice(0, head).map(same),
    ...compareMiddle(
      old.slice(head, old.length - tail),
      fresh.slice(head, fresh.length - tail)
    ),
    ...fresh.slice(fresh.length - tail).map(same),
  ];

  const isNear = new Uint8Array(all.length);
  all.forEach(({ kind }, index) => {
    if (kind !== 'same') {
      isNear.fill(1, Math.max(0, index - AROUND), index + AROUND + 1);
    }
  });

  const parts: TextPart[] = [];
  let line = 1;
  all.forEach(({ kind, text }, index) => {
    if (isNear[index]) {
      if (index > 0 && !isNear[index - 1]) {
        parts.push({ kind: 'place', lines: [`Line ${line}`] });
      }
      const last = parts.at(-1);
      if (last?.kind === kind) last.lines.push(text);
      else parts.push({ kind, lines: [text] });
    }
    if (kind !== 'gone') line += 1;
  });
  return parts;
};
