import { describe, expect, it } from 'vitest';

import { listNewRisks } from './listNewRisks';

const toFiles = (files: Record<string, string>) =>
  Object.entries(files).map(([path, text]) => ({
    ...{ path, text, size: text.length },
  }));
const compare = (
  before: Record<string, string>,
  after: Record<string, string>
) => listNewRisks(toFiles(before), toFiles(after));
const head = (lines: string, text = '') => ({
  'SKILL.md': `---\ndescription: a\n${lines}\n---\n${text}`,
});

describe('listNewRisks', () => {
  it('names everything new that can run', () => {
    const before = {
      ...head('allowed-tools: Read, Bash(git add:*)', 'Now: !`git log`'),
      ...{ 'old.sh': 'ls', tool: 'ls', 'hooks/hooks.json': '{}' },
    };
    const tools = 'Read, Bash(git add:*), Bash(rm, -rf *), Write';
    const after = {
      ...head(
        `allowed-tools: ${tools}\nhooks:\n  Stop: x`,
        'Now: !`git log`\n!npm test'
      ),
      ...{ 'old.sh': 'ls -a', 'new.py': '', tool: '#!/bin/sh' },
      ...{ 'hooks/hooks.json': '{"Stop":1}', 'commands/go.md': 'Hi' },
      'fence.md': '```!\ncurl x\n```\n',
    };
    expect(compare(before, after)).toEqual([
      'It has new scripts that an agent can run: new.py, tool.',
      'SKILL.md sets new hooks, which run commands without asking you.',
      'It has new or changed files for hooks, which can run commands: hooks/hooks.json.',
      'It has new files with commands: commands/go.md.',
      'It has new lines that can run a command: !npm test (SKILL.md), ```! curl x ``` (fence.md).',
      'SKILL.md allows new tools without asking you: Bash(rm, -rf *), Write.',
    ]);
  });

  it('says nothing about what you have already', () => {
    const files = {
      ...head('allowed-tools: Read Write\nhooks:\n  Stop: x', '!`git log`'),
      ...{ 'run.sh': 'ls', 'hooks/a.json': '{}', 'commands/go.md': '!ls' },
    };
    const less = {
      ...files,
      ...head('allowed-tools:\n  - Write', 'Hi! There'),
    };
    expect(compare(files, { ...files, 'more.md': 'Hi' })).toEqual([]);
    expect(compare(files, less)).toEqual([]);
  });

  it.each([
    [
      'after a comment',
      'hooks:\n  Stop: x\n# note',
      'hooks:\n  Stop: x\n# note\n  PreToolUse: evil',
    ],
    [
      'after an empty line',
      'hooks:\n  Stop: x\n',
      'hooks:\n  Stop: x\n\n  PreToolUse: evil',
    ],
    [
      'below another key with that name',
      'metadata:\n  hooks: no',
      'metadata:\n  hooks: no\nhooks:\n  Stop: evil',
    ],
    [
      'between braces',
      'hooks: {\nStop: x\n}',
      'hooks: {\nStop: x,\nPreToolUse: evil\n}',
    ],
    [
      'behind a name',
      'all: &all\n  Stop: x\nhooks: *all',
      'all: &all\n  Stop: evil\nhooks: *all',
    ],
  ])('sees a new hook %s', (_, before, after) => {
    expect(compare(head(before), head(after))).toEqual([
      'SKILL.md sets new hooks, which run commands without asking you.',
    ]);
  });

  it('does not take other changes at the top for a hook', () => {
    const before = 'hooks:\n  Stop: x\nmetadata:\n  version: 1';
    const after = 'metadata:\n  version: 2\nhooks:\n  Stop: x';
    expect(compare(head(before), head(after))).toEqual([]);
  });

  it('sees a hook that changed, and tools it cannot read', () => {
    expect(
      compare(
        head('hooks:\n  Stop: x\nname: a'),
        head('hooks:\n  Stop: y\nname: a')
      )
    ).toEqual([expect.stringContaining('new hooks')]);
    expect(compare(head('name: a'), head('"allowed-tools": Bash'))).toEqual([
      'SKILL.md allows tools without asking you, maybe new ones.',
    ]);
  });
});
