import { describe, expect, it } from 'vitest';

import { checkAgentFile } from './checkAgentFile';

const check = (top: string) => checkAgentFile(`---\n${top}\n---\n\nHi.`, ['b']);

describe('checkAgentFile', () => {
  it('finds nothing wrong with a good file', () => {
    const top = `# ours
name: a
description: >
  Long text.

  More.
"odd key": 1
skills:
- one
  # note
- two`;
    expect(check(top)).toBe('');
    const windows = `\uFEFF---\r\nname: a\r\n--- \r\nHi.`;
    expect(checkAgentFile(windows, [])).toBe('');
  });
  it.each([
    ['', 'start with'],
    ['Hi.', 'start with'],
    ['\n---\nname: a\n---', 'start with'],
    ['---\nname: a\n\nHi.', 'has to end'],
    ['---\nname: a\n---- \n', 'has to end'],
    ['---\nname: a\n\nHi there.\n\n---\n', '"Hi there."'],
    ['---\n  - one\nname: a\n---\n', '"- one"'],
    ['---\n---\n\nname: a\n\n---\n', 'needs a name'],
    ['---\ncolor: red\n---\n', 'needs a name'],
    ['---\nname:\n---\n', 'needs a name'],
    ['---\nname: ../Odd\n---\n', '"../Odd" can\'t be the name'],
    ['---\nname: b\n---\n', 'already an agent called b'],
  ])('says what is wrong with %j', (text, problem) => {
    expect(checkAgentFile(text, ['b'])).toContain(problem);
  });
});
