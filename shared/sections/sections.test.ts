import { describe, expect, it } from 'vitest';

import {
  addSection,
  changeSection,
  keepEol,
  moveSection,
  removeSection,
  splitSections,
} from './sections';

const FILE = `---
# ours
name: reviewer
---

You are the reviewer.

# Look first

Read the ticket.

### A detail

\`\`\`sh
# not a heading
## me neither
\`\`\`

## Rules
<!-- keep -->
- Be kind.


Read first:
- AGENTS.md
- docs/rules.md
`;
const toWindows = (text: string) => text.replaceAll('\n', '\r\n');
const list = (md: string) =>
  splitSections(md).map(({ kind, title }) => [kind, title]);
const joined = (md: string) =>
  splitSections(md)
    .map(({ raw }) => raw)
    .join('');
const bodyOf = (md: string, index: number) => splitSections(md)[index]?.body;

describe('splitSections', () => {
  it.each([
    ...['', '\n', '\n\n  \n', '\uFEFF', '\uFEFF\n\n# A', 'Text', '# A', '##'],
    ...['---\nname: a\n---', '---\n---\n\n# A\n\n---\n', '---\n\n# A\n'],
    ...['# A\n\n```\n# B', '# A\r\nb\n\r\n## C\n\n\n', 'Read first:\n\n- a\nb'],
    ...['<!-- # A\n# B\n-->\n', '\n\n# A\n \n\n# B', '# A\rb\r'],
    ...[FILE, toWindows(FILE), `\uFEFF${FILE}`, `\uFEFF${toWindows(FILE)}`],
  ])('gives back all of %j', (md) => {
    expect(joined(md)).toBe(md);
  });
  it('makes a card of each big heading, and of the text before it', () => {
    const parts = [
      ['top', ''],
      ['card', ''],
      ['card', 'Look first'],
      ['card', 'Rules'],
      ['reads', ''],
    ];
    expect(list(FILE)).toEqual(parts);
    expect(list(`\uFEFF${toWindows(FILE)}`)).toEqual(parts);
    expect(bodyOf(toWindows(FILE), 1)).toBe('You are the reviewer.');
    expect(bodyOf(toWindows(FILE), 2)).toBe(
      'Read the ticket.\n\n### A detail\n\n```sh\n# not a heading\n## me neither\n```'
    );
    expect(list('\uFEFF# A\n#tag\n    # code\n##\n')).toEqual([
      ['card', 'A'],
      ['card', ''],
    ]);
  });
  it.each([
    '~~~\n# no\n```\n# no\n~~~',
    '````md\n```\n# no\n```\n# no\n````',
    '1. ```sh\n   # no\n   ```',
    '- Run:\n\n  ```sh\n  # no\n  ```',
    '> ```\n> # no\n> ```',
    '```\n# never closed',
  ])('finds no heading in %j', (code) => {
    expect(list(`# A\n\n${code}`)).toEqual([['card', 'A']]);
  });
  it('goes on after code', () => {
    const md = '# A\n1. ```sh\n   # no\n   ```\n```a``` b\n# B\n';
    expect(list(md)).toEqual([
      ['card', 'A'],
      ['card', 'B'],
    ]);
  });
  it('finds the "Read first" list anywhere, but not in code', () => {
    const md = '# A\n\nRead first:\n- a.md\n\nMore.\n\n# B\n';
    expect(list(md)).toEqual([
      ['card', 'A'],
      ['reads', ''],
      ['card', ''],
      ['card', 'B'],
    ]);
    expect(list('```\nRead first:\n- a\n```\n')).toEqual([['card', '']]);
    expect(list('Read first: nothing.\n')).toEqual([['card', '']]);
  });
});

describe('changeSection', () => {
  it('changes one part, with the line ending of the file', () => {
    const next = changeSection(FILE, 2, { title: 'Start', body: 'Look.' });
    const start = FILE.indexOf('# Look first');
    const end = FILE.indexOf('## Rules');
    const text = `${FILE.slice(0, start)}# Start\n\nLook.\n\n${FILE.slice(end)}`;
    expect(next).toBe(text);
    const windows = `\uFEFF${toWindows(FILE)}`;
    const change = { title: 'Start', body: 'Look.' };
    expect(changeSection(windows, 2, change)).toBe(`\uFEFF${toWindows(text)}`);
  });
  it('leaves the file alone without a change', () => {
    for (const md of [FILE, `\uFEFF${toWindows(FILE)}`, '# A\r\nb\nc']) {
      splitSections(md).forEach(({ title, body }, index) => {
        expect(changeSection(md, index, { title, body })).toBe(md);
      });
      expect(changeSection(md, 99, { body: 'x' })).toBe(md);
    }
    expect(changeSection(FILE, 0, { body: 'x' })).toBe(FILE);
    expect(changeSection(FILE, 4, { body: 'x' })).toBe(FILE);
  });
  it.each(['# A\nb\n# B\nc', '# A\n\nb\n\n# B\n\nc\n', '# A\n# B', '##\n\n#'])(
    'gives back what you type in %j',
    (md) => {
      const texts = ['b ', 'b\n', '\nb', 'b\n\n', '\n', '  ', '', 'b\n  ', 'b'];
      for (const at of [0, 1]) {
        let next = md;
        for (const body of texts) {
          next = changeSection(next, at, { body });
          expect(bodyOf(next, at)).toBe(body);
          expect(bodyOf(next, 1 - at)).toBe(bodyOf(md, 1 - at));
        }
        for (const title of ['My ', 'My rules', '']) {
          next = changeSection(next, at, { title });
          expect(splitSections(next)[at]?.title).toBe(title);
          expect(bodyOf(next, at)).toBe('b');
        }
      }
    }
  );
  it('gives text without a heading one', () => {
    expect(changeSection('Hi.\n\n# A\n', 0, { title: 'Hello' })).toBe(
      '## Hello\n\nHi.\n\n# A\n'
    );
  });
});

describe('moveSection', () => {
  it('changes places, and back again', () => {
    const next = moveSection(FILE, 2, 1);
    expect(list(next)[2]).toEqual(['card', 'Rules']);
    expect(list(next)[3]).toEqual(['card', 'Look first']);
    expect(moveSection(next, 3, -1)).toBe(FILE);
    expect(moveSection('\uFEFF# A\na\n\n# B\nb', 0, 1)).toBe(
      '\uFEFF# B\nb\n\n# A\na'
    );
  });
  it('steps over the "Read first" list', () => {
    const md = '# A\n\nRead first:\n- a\n\n# B\n';
    expect(moveSection(md, 0, 1)).toBe('# B\n\nRead first:\n- a\n\n# A\n');
  });
  it('stays when there is no place to go', () => {
    expect(moveSection(FILE, 1, -1)).toBe(FILE);
    expect(moveSection(FILE, 3, 1)).toBe(FILE);
    // It would become a part of the card above it.
    expect(moveSection(FILE, 1, 1)).toBe(FILE);
    const open = '# A\n\n# B\n\n```\nnever closed';
    expect(moveSection(open, 1, -1)).toBe(open);
  });
});

describe('addSection', () => {
  it('adds a card at the end, but before "Read first"', () => {
    const at = FILE.indexOf('Read first:');
    expect(addSection(FILE)).toBe(
      `${FILE.slice(0, at)}## New section\n\n${FILE.slice(at)}`
    );
    expect(addSection('# A\r\nb')).toBe('# A\r\nb\r\n\r\n## New section\r\n');
    expect(addSection('')).toBe('## New section\n');
    expect(addSection('\uFEFFRead first:\n- a')).toBe(
      '\uFEFF## New section\n\nRead first:\n- a'
    );
  });
});

describe('removeSection', () => {
  it('takes out one part', () => {
    const start = FILE.indexOf('# Look first');
    const end = FILE.indexOf('## Rules');
    expect(removeSection(FILE, 2)).toBe(FILE.slice(0, start) + FILE.slice(end));
    expect(removeSection(FILE, 0)).toBe(FILE);
    expect(removeSection('\uFEFF# A\n# B\n', 0)).toBe('\uFEFF# B\n');
  });
});

describe('keepEol', () => {
  it('gives back the line endings and the BOM', () => {
    const before = '\uFEFFa\r\nb\r\n';
    expect(keepEol(before, 'a\nb\n')).toBe(before);
    expect(keepEol(before, '\uFEFFa\nc\n')).toBe('\uFEFFa\r\nc\r\n');
    expect(keepEol('a\r\nb\nc', 'a\nb\nc')).toBe('a\r\nb\nc');
    expect(keepEol('a\nb', 'a\nc')).toBe('a\nc');
  });
});
