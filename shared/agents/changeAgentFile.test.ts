import { describe, expect, it } from 'vitest';

import { changeAgentFile } from './changeAgentFile';
import { readAgent } from './readAgent';

const FILE = `---
name: reviewer # ours
color: orange
tools: Read, Grep, Glob
hooks:
  Stop: later
---

# Job

Look.

## Rules

- Be kind.

Read first:
- AGENTS.md
`;

describe('changeAgentFile', () => {
  it('leaves the file alone without a change', () => {
    const windows = `\uFEFF${FILE.replaceAll('\n', '\r\n')}`;
    for (const file of [FILE, windows, 'No top part.']) {
      expect(changeAgentFile(file, {})).toBe(file);
      const { job: _, ...same } = readAgent(file);
      expect(changeAgentFile(file, same)).toBe(file);
    }
  });
  it('changes only the fields it gets, and adds no description', () => {
    const next = changeAgentFile(FILE, {
      ...{ name: 'checker', effort: 'high', maxTurns: 5, skills: ['a', 'b'] },
      may: ['read', 'run'],
    });
    const lines = 'effort: high\nskills: a, b\nmaxTurns: 5\n---\n\n#';
    expect(next).toBe(
      FILE.replace('name: reviewer', 'name: checker')
        .replace('Grep, Glob', 'Grep, Glob, Bash')
        .replace('---\n\n#', lines)
    );
    const back = { effort: null, maxTurns: null, skills: [] };
    expect(
      changeAgentFile(next, { ...back, name: 'reviewer', may: ['read'] })
    ).toBe(FILE);
  });
  it('keeps a description on one line', () => {
    const next = changeAgentFile(FILE, { description: 'Looks:\nname: evil' });
    expect(readAgent(next)).toMatchObject({
      name: 'reviewer',
      description: 'Looks: name: evil',
    });
    expect(changeAgentFile(next, { description: '' })).toBe(FILE);
  });
  it('edits only the "Read first" list', () => {
    const windows = FILE.replaceAll('\n', '\r\n');
    const reads = ['a.md', 'b.md'];
    expect(changeAgentFile(windows, { reads })).toBe(
      windows.replace('- AGENTS.md', '- a.md\r\n- b.md')
    );
    const none = changeAgentFile(FILE, { reads: [] });
    expect(none).toBe(FILE.replace('\nRead first:\n- AGENTS.md\n', ''));
    expect(changeAgentFile(none, { reads: ['AGENTS.md'] })).toBe(FILE);
    const middle = 'Hi.\n\nRead first:\n- a\n\n## Rules\n\nBe kind.\n';
    expect(changeAgentFile(middle, { reads: ['b'] })).toBe(
      middle.replace('- a', '- b')
    );
    expect(changeAgentFile(middle, { reads: [] })).toBe(
      'Hi.\n\n## Rules\n\nBe kind.\n'
    );
  });
});
