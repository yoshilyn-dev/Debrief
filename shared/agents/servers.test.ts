import { describe, expect, it } from 'vitest';

import { changeAgentFile } from './changeAgentFile';
import { readServers } from './servers';

const FILE = `---
name: reviewer
mcpServers: # outside
  - slack
  - browser:
      type: http
      url: https://example.com?key=abc
      args:
        - run
  # later
  - "old-one" # gone from the settings
  - {files: {command: npx}}
color: orange
---

Look.
`;
const top = (lines: string) => `---\nname: a\n${lines}\n---\n`;

describe('readServers', () => {
  it('tells plain names from servers in the file', () => {
    expect(readServers(FILE)).toEqual({
      servers: ['slack', 'old-one'],
      inline: ['browser', 'files'],
    });
  });
  it.each([
    ['slack, github', ['slack', 'github'], []],
    ['[slack, "my own"] # ours', ['slack', 'my own'], []],
    ['[slack, {web: {url: "http://a,b"}}]', ['slack'], ['web']],
    ['https://key@example.com', [], []],
    ['\n- a\n-\n  web:\n    url: x', ['a'], ['web']],
    ['', [], []],
  ])('reads %j', (value, servers, inline) => {
    const text = top(`mcpServers: ${value}`);
    expect(readServers(text)).toEqual({ servers, inline });
  });
});

describe('changeAgentFile', () => {
  const change = (text: string, servers: string[]) =>
    changeAgentFile(text, { servers });

  it('changes only plain names', () => {
    const windows = `\uFEFF${FILE.replaceAll('\n', '\r\n')}`;
    for (const text of [FILE, windows]) {
      expect(change(text, ['slack', 'old-one'])).toBe(text);
      const eol = text === FILE ? '\n' : '\r\n';
      expect(change(text, ['old-one', 'github'])).toBe(
        text
          .replace(`  - slack${eol}`, '')
          .replace(`npx}}${eol}`, `npx}}${eol}  - github${eol}`)
      );
    }
    const none = change(FILE, []);
    expect(readServers(none).inline).toEqual(['browser', 'files']);
    expect(none).toContain('key=abc\n      args:\n        - run\n  # later\n');
  });
  it('does not add a server that is in the file already', () => {
    expect(change(FILE, ['slack', 'old-one', 'browser'])).toBe(FILE);
  });
  it('adds the list, and takes it away with the last name', () => {
    const text = top('color: orange');
    const next = change(text, ['slack', '12', 'my own']);
    expect(next).toBe(
      top('color: orange\nmcpServers:\n  - slack\n  - "12"\n  - my own')
    );
    expect(change(next, [])).toBe(text);
  });
  it('keeps what is in one line', () => {
    const one = '{web: {url: "http://a,b"}}';
    expect(change(top(`mcpServers: [slack, ${one}] # x`), ['github'])).toBe(
      top(`mcpServers: [${one}, github] # x`)
    );
    expect(change(top('mcpServers: a, b'), ['b', 'c'])).toBe(
      top('mcpServers:\n  - b\n  - c')
    );
    expect(change(top('mcpServers: a, b'), [])).toBe(
      top('').replace('\n\n', '\n')
    );
  });
  it('leaves servers alone that are not in a list', () => {
    const text = top('mcpServers:\n  web:\n    url: x');
    expect(change(text, ['slack'])).toBe(text);
  });
});
